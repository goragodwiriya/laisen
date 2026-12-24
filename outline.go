package main

// แปลงข้อความเป็นเส้น: หาไฟล์ฟอนต์ที่หน้าจอใช้จริง จัดเรียงอักษร (HarfBuzz) แล้วคืนเส้นขอบของแต่ละกลุ่มอักษร
// ตำแหน่งบนภาพใช้ของเบราว์เซอร์ จึงตรงกับที่เห็น

import (
	"context"
	"errors"
	"io"
	"log"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/go-text/typesetting/di"
	"github.com/go-text/typesetting/font"
	ot "github.com/go-text/typesetting/font/opentype"
	"github.com/go-text/typesetting/fontscan"
	"github.com/go-text/typesetting/language"
	"github.com/go-text/typesetting/shaping"
	"golang.org/x/image/math/fixed"
)

type TextRun struct {
	Text     string    `json:"text"`
	Families []string  `json:"families"`
	Weight   int       `json:"weight"`
	Italic   bool      `json:"italic"`
	Size     float64   `json:"size"`
	Width    float64   `json:"width"`  // ความกว้างที่เบราว์เซอร์วัดได้ ใช้ยืนยันว่าเป็นฟอนต์เดียวกัน (0 = ไม่รู้)
	Starts   []float64 `json:"starts"` // ระยะจากต้นท่อนถึงอักษรแต่ละตัว นับแบบ UTF-16
}

// off คือระยะที่ตำแหน่งอักษรต่างจากในเบราว์เซอร์มากที่สุด เทียบทีละกลุ่มอักษร จึงแยกฟอนต์ที่บังเอิญกว้างเท่ากันได้
func (r TextRun) off(s *shaped, text []rune) float64 {
	if r.Width <= 0 {
		return 0
	}
	d := math.Abs(s.width - r.Width)
	if len(r.Starts) == 0 {
		return d
	}
	unit16 := make([]int, len(text)+1)
	for i, c := range text {
		unit16[i+1] = unit16[i] + 1
		if c > 0xffff {
			unit16[i+1]++
		}
	}
	pen, cur := 0.0, -1
	for _, g := range s.out.Glyphs {
		if ti := g.TextIndex(); ti != cur {
			cur = ti
			if k := unit16[ti]; k < len(r.Starts) {
				d = math.Max(d, math.Abs(pen-r.Starts[k]))
			}
		}
		pen += fx(g.Advance) * r.Size / em
	}
	return d
}

func (r TextRun) fits(off float64) bool {
	return r.Width > 0 && off <= math.Max(0.012*r.Width, 0.035*r.Size)
}

type Cluster struct {
	Index int    `json:"i"` // ตำแหน่งตัวอักษรแบบ UTF-16 ในท่อน
	D     string `json:"d"`
}

type RunOutline struct {
	Clusters []Cluster `json:"clusters"`
	Font     string    `json:"font"`
	Exact    bool      `json:"exact"`  // ความกว้างตรงกับที่เห็น
	Bold     bool      `json:"bold"`   // ฟอนต์ไม่มีตัวหนา เบราว์เซอร์หนาให้เอง
	Italic   bool      `json:"italic"` // ฟอนต์ไม่มีตัวเอียง เบราว์เซอร์เอียงให้เอง
}

var (
	errNoFont = errors.New("no-font")
	errGlyph  = errors.New("no-outline")
)

type fontBook struct {
	once  sync.Once
	fonts []fontscan.Footprint
	mu    sync.Mutex
	faces map[font.FontID]*font.Face
}

var book = fontBook{faces: map[font.FontID]*font.Face{}}

func (b *fontBook) all() []fontscan.Footprint {
	b.once.Do(func() {
		dir := ""
		if d, err := os.UserCacheDir(); err == nil {
			dir = filepath.Join(d, "laisen")
			_ = os.MkdirAll(dir, 0o700)
		}
		b.fonts, _ = fontscan.SystemFonts(log.New(io.Discard, "", 0), dir)
	})
	return b.fonts
}

func (b *fontBook) face(id font.FontID) (*font.Face, error) {
	if f := b.faces[id]; f != nil {
		return f, nil
	}
	file, err := os.Open(id.File)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	faces, err := font.ParseTTC(file)
	if err != nil {
		return nil, err
	}
	if int(id.Index) >= len(faces) {
		return nil, errNoFont
	}
	if len(b.faces) > 40 { // กันกินหน่วยความจำตอนไล่ลองหลายฟอนต์
		b.faces = map[font.FontID]*font.Face{}
	}
	b.faces[id] = faces[id.Index]
	return faces[id.Index], nil
}

// Outline แปลงทีละท่อน (ท่อนหนึ่งใช้ฟอนต์เดียว)
func (a *App) Outline(runs []TextRun) ([]RunOutline, error) {
	book.mu.Lock()
	defer book.mu.Unlock()
	out := make([]RunOutline, 0, len(runs))
	for _, r := range runs {
		o, err := outlineRun(r)
		if err != nil {
			return nil, err
		}
		out = append(out, *o)
	}
	return out, nil
}

type shaped struct {
	face  *font.Face
	out   shaping.Output
	fp    fontscan.Footprint
	width float64
}

const em = 1000 // จัดเรียงที่ 1000 หน่วย แล้วย่อเอง ไม่ให้ปัดเศษ

func outlineRun(r TextRun) (*RunOutline, error) {
	if r.Size <= 0 || r.Size > 1e6 || len(r.Text) > 20000 {
		return nil, errors.New("bad-text")
	}
	text := []rune(r.Text)
	var first, best *shaped
	low := math.Inf(1)
	try := func(fp fontscan.Footprint) bool {
		for _, c := range text {
			if c != ' ' && c != '\u00a0' && c != '\u200b' && !fp.Runes.Contains(c) {
				return false
			}
		}
		s := shape(fp, text, r)
		if s == nil {
			return false
		}
		if first == nil {
			first = s
		}
		off := r.off(s, text)
		// ความกว้างของตัวหนากับตัวบางอาจเท่ากัน จึงให้น้ำหนักที่ตรงมาก่อน
		if v := off + 0.0001*r.Size*math.Abs(float64(fp.Aspect.Weight)-float64(r.Weight)); r.fits(off) && v < low {
			low, best = v, s
		}
		return r.Width <= 0 || off <= 0.004*r.Size
	}
	if findFont(r, try, func() bool { return best != nil }); first == nil {
		return nil, errNoFont
	}
	if best == nil {
		best = first
	}
	res := &RunOutline{Font: best.fp.Family, Exact: !math.IsInf(low, 1)}
	variable := len(best.face.Coords()) > 0
	res.Bold = r.Weight >= 600 && best.fp.Aspect.Weight < 600 && !variable
	res.Italic = r.Italic && best.fp.Aspect.Style != font.StyleItalic
	utf16 := make([]int, len(text)+1)
	for i, c := range text {
		utf16[i+1] = utf16[i] + 1
		if c > 0xffff {
			utf16[i+1]++
		}
	}
	k := r.Size / em
	unit := r.Size / float64(best.face.Upem())
	var sb strings.Builder
	pen, cur := 0.0, -1
	flush := func() {
		if cur >= 0 && sb.Len() > 0 {
			res.Clusters = append(res.Clusters, Cluster{Index: utf16[cur], D: sb.String()})
		}
		sb.Reset()
	}
	for _, g := range best.out.Glyphs {
		if ti := g.TextIndex(); ti != cur {
			flush()
			cur, pen = ti, 0
		}
		dx, dy := pen+fx(g.XOffset)*k, -fx(g.YOffset)*k
		pen += fx(g.Advance) * k
		switch d := best.face.GlyphData(g.GlyphID).(type) {
		case font.GlyphOutline:
			writeOutline(&sb, d.Segments, unit, dx, dy)
		case nil:
			if !blank(text[cur]) {
				return nil, errGlyph
			}
		default: // อีโมจิสีหรือฟอนต์บิตแมป ไม่มีเส้น
			return nil, errGlyph
		}
	}
	flush()
	return res, nil
}

func fx(v fixed.Int26_6) float64 { return float64(v) / 64 }

func blank(r rune) bool { return r == ' ' || r == '\u00a0' || r == '\t' || r == '\u200b' }

func shape(fp fontscan.Footprint, text []rune, r TextRun) *shaped {
	face, err := book.face(fp.Location)
	if err != nil {
		return nil
	}
	if r.Weight > 0 {
		face.SetVariations([]font.Variation{{Tag: ot.MustNewTag("wght"), Value: float32(r.Weight)}})
	}
	script := language.Latin
	for _, c := range text {
		if s := language.LookupScript(c); s != language.Common && s != language.Inherited {
			script = s
			break
		}
	}
	var hb shaping.HarfbuzzShaper
	o := hb.Shape(shaping.Input{Text: text, RunEnd: len(text), Direction: di.DirectionLTR, Face: face, Size: fixed.I(em), Script: script, Language: language.NewLanguage("th")})
	return &shaped{face: face, out: o, fp: fp, width: fx(o.Advance) * r.Size / em}
}

func writeOutline(sb *strings.Builder, segs []ot.Segment, unit, dx, dy float64) {
	pt := func(p ot.SegmentPoint) {
		sb.WriteString(num(float64(p.X)*unit + dx))
		sb.WriteByte(' ')
		sb.WriteString(num(-float64(p.Y)*unit + dy))
	}
	open := false
	for _, s := range segs {
		switch s.Op {
		case ot.SegmentOpMoveTo:
			if open {
				sb.WriteByte('Z')
			}
			sb.WriteByte('M')
			open = true
			pt(s.Args[0])
		case ot.SegmentOpLineTo:
			sb.WriteByte('L')
			pt(s.Args[0])
		case ot.SegmentOpQuadTo:
			sb.WriteByte('Q')
			pt(s.Args[0])
			sb.WriteByte(' ')
			pt(s.Args[1])
		case ot.SegmentOpCubeTo:
			sb.WriteByte('C')
			pt(s.Args[0])
			sb.WriteByte(' ')
			pt(s.Args[1])
			sb.WriteByte(' ')
			pt(s.Args[2])
		}
	}
	if open {
		sb.WriteByte('Z')
	}
}

func num(v float64) string {
	return strconv.FormatFloat(math.Round(v*1e5)/1e5, 'f', -1, 64)
}

var generic = map[string]string{"sans-serif": "sans", "serif": "serif", "monospace": "monospace", "system-ui": "sans", "cursive": "cursive", "fantasy": "fantasy"}

// findFont ลองฟอนต์ตามลำดับที่เบราว์เซอร์น่าจะเลือก จนกว่า try จะคืน true
func findFont(r TextRun, try func(fontscan.Footprint) bool, good func() bool) bool {
	fonts := book.all()
	if runtime.GOOS != "windows" {
		if fp, ok := fcMatch(r, fonts); ok && try(fp) {
			return true
		}
	}
	names := append([]string{}, r.Families...)
	if runtime.GOOS == "windows" {
		for _, f := range r.Families {
			switch strings.ToLower(f) {
			case "sans-serif", "system-ui":
				names = append(names, "Arial", "Segoe UI")
			case "serif":
				names = append(names, "Times New Roman")
			case "monospace":
				names = append(names, "Consolas", "Courier New")
			}
		}
		names = append(names, "Leelawadee UI", "Leelawadee", "Tahoma", "Microsoft Sans Serif", "Times New Roman")
	}
	done := map[string]bool{}
	for _, n := range names {
		n = font.NormalizeFamily(n)
		if done[n] {
			continue
		}
		done[n] = true
		for _, fp := range closest(fonts, n, r) {
			if try(fp) {
				return true
			}
		}
	}
	if r.Width <= 0 || good() {
		return good()
	}
	// ฟอนต์สำรองที่เบราว์เซอร์เลือกเอง: หาจากความกว้างที่ตรงกัน
	stop := time.Now().Add(4 * time.Second)
	for _, fp := range fonts {
		if !done[fp.Family] && (fp.Aspect.Weight >= 600) == (r.Weight >= 600) && time.Now().Before(stop) && try(fp) {
			return true
		}
	}
	return false
}

// closest เรียงแบบในตระกูลเดียวกัน: เอียงตรงกันก่อน แล้วน้ำหนักใกล้สุด
func closest(fonts []fontscan.Footprint, family string, r TextRun) []fontscan.Footprint {
	var l []fontscan.Footprint
	for _, f := range fonts {
		if f.Family == family {
			l = append(l, f)
		}
	}
	score := func(f fontscan.Footprint) float64 {
		s := math.Abs(float64(f.Aspect.Weight)-float64(r.Weight)) + 200*math.Abs(float64(f.Aspect.Stretch)-1)
		if (f.Aspect.Style == font.StyleItalic) != r.Italic {
			s += 2000
		}
		return s
	}
	sort.SliceStable(l, func(i, j int) bool { return score(l[i]) < score(l[j]) })
	if len(l) > 4 {
		l = l[:4]
	}
	return l
}

// fcMatch ถาม fontconfig แบบเดียวกับที่ WebKitGTK ใช้
func fcMatch(r TextRun, fonts []fontscan.Footprint) (fontscan.Footprint, bool) {
	var set []string
	seen := map[rune]bool{}
	for _, c := range r.Text {
		if !seen[c] && !blank(c) && len(set) < 40 {
			seen[c] = true
			set = append(set, strconv.FormatInt(int64(c), 16))
		}
	}
	var fam []string
	for _, f := range r.Families {
		if g, ok := generic[strings.ToLower(f)]; ok {
			f = g
		}
		if f = strings.Map(func(c rune) rune {
			if strings.ContainsRune(`:,-\=`, c) {
				return ' '
			}
			return c
		}, f); strings.TrimSpace(f) != "" {
			fam = append(fam, strings.TrimSpace(f))
		}
	}
	w, slant := 80, 0
	if r.Weight >= 600 {
		w = 200
	}
	if r.Italic {
		slant = 100
	}
	pat := strings.Join(fam, ",") + ":weight=" + strconv.Itoa(w) + ":slant=" + strconv.Itoa(slant)
	if len(set) > 0 {
		pat += ":charset=" + strings.Join(set, " ")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	b, err := exec.CommandContext(ctx, "fc-match", "-f", "%{file}\n%{index}", "--", pat).Output()
	if err != nil {
		return fontscan.Footprint{}, false
	}
	p := strings.SplitN(string(b), "\n", 2)
	if len(p) < 2 {
		return fontscan.Footprint{}, false
	}
	idx, _ := strconv.Atoi(strings.TrimSpace(p[1]))
	real, _ := filepath.EvalSymlinks(p[0])
	for _, f := range fonts {
		if (f.Location.File == p[0] || f.Location.File == real) && int(f.Location.Index) == idx&0xffff {
			return f, true
		}
	}
	return fontscan.Footprint{}, false
}
