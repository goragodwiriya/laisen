package main

import (
	"context"
	"errors"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync/atomic"
	"time"

	wr "github.com/wailsapp/wails/v2/pkg/runtime"
)

// App คือฟังก์ชันที่หน้าจอเรียกได้
type App struct {
	ctx     context.Context
	initial string
	dirty   atomic.Bool
	dir     atomic.Value // โฟลเดอร์ของไฟล์ล่าสุด ให้กล่องเลือกไฟล์เริ่มตรงนั้น
}

func NewApp() *App { return &App{} }

type Boot struct {
	File     string `json:"file"`
	Settings string `json:"settings"`
	Lang     string `json:"lang"`
	Version  string `json:"version"`
	OS       string `json:"os"`
}

type File struct {
	Path  string `json:"path"`
	Name  string `json:"name"`
	Text  string `json:"text"`
	MTime int64  `json:"mtime"`
}

func (a *App) Startup() Boot {
	b := Boot{Version: version, OS: runtime.GOOS, Lang: systemLang()}
	if a.initial != "" {
		if p, err := filepath.Abs(a.initial); err == nil {
			b.File = p
		}
	}
	if p, err := settingsPath(); err == nil {
		if s, err := os.ReadFile(p); err == nil {
			b.Settings = string(s)
		}
	}
	return b
}

func (a *App) SetDirty(d bool) { a.dirty.Store(d) }

// beforeClose: ถ้ามีงานค้าง ให้หน้าจอถามก่อน
func (a *App) beforeClose(ctx context.Context) bool {
	if a.dirty.Load() {
		wr.EventsEmit(ctx, "close-request")
		return true
	}
	return false
}

func settingsPath() (string, error) {
	d, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(d, "laisen", "settings.json"), nil
}

func webviewData() string {
	if d, err := os.UserCacheDir(); err == nil {
		return filepath.Join(d, "laisen", "webview")
	}
	return ""
}

func (a *App) SaveSettings(s string) error {
	p, err := settingsPath()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return err
	}
	return writeAtomic(p, []byte(s), 0o600)
}

func (a *App) lastDir() string {
	d, _ := a.dir.Load().(string)
	if st, err := os.Stat(d); d == "" || err != nil || !st.IsDir() {
		return ""
	}
	return d
}

func filters(kind string) []wr.FileFilter {
	switch kind {
	case "svg":
		return []wr.FileFilter{{DisplayName: "SVG (*.svg, *.svgz)", Pattern: "*.svg;*.svgz;*.SVG"}}
	case "webp":
		return []wr.FileFilter{{DisplayName: "WebP (*.webp)", Pattern: "*.webp"}}
	case "png":
		return []wr.FileFilter{{DisplayName: "PNG (*.png)", Pattern: "*.png"}}
	}
	return []wr.FileFilter{{DisplayName: "PNG, JPEG, WebP, GIF", Pattern: "*.png;*.jpg;*.jpeg;*.webp;*.gif;*.PNG;*.JPG"}}
}

func (a *App) OpenDialog() (string, error) {
	return wr.OpenFileDialog(a.ctx, wr.OpenDialogOptions{DefaultDirectory: a.lastDir(), Filters: filters("svg")})
}

func (a *App) ImageDialog() (string, error) {
	return wr.OpenFileDialog(a.ctx, wr.OpenDialogOptions{DefaultDirectory: a.lastDir(), Filters: filters("image")})
}

func (a *App) SaveDialog(name string) (string, error) {
	p, err := wr.SaveFileDialog(a.ctx, wr.SaveDialogOptions{DefaultDirectory: a.lastDir(), DefaultFilename: name, Filters: filters("svg")})
	return withExt(p, ".svg", ".svgz"), err
}

func (a *App) ExportDialog(name, format string) (string, error) {
	if format != "webp" {
		format = "png"
	}
	p, err := wr.SaveFileDialog(a.ctx, wr.SaveDialogOptions{DefaultDirectory: a.lastDir(), DefaultFilename: name + "." + format, Filters: filters(format)})
	return withExt(p, "."+format), err
}

func withExt(p string, exts ...string) string {
	if p == "" {
		return ""
	}
	for _, e := range exts {
		if strings.EqualFold(filepath.Ext(p), e) {
			return p
		}
	}
	return p + exts[0]
}

func plain(err error) error {
	switch {
	case errors.Is(err, fs.ErrNotExist):
		return errors.New("not-found")
	case errors.Is(err, fs.ErrPermission):
		return errors.New("no-permission")
	}
	return err
}

func (a *App) Read(path string) (*File, error) {
	st, err := os.Stat(path)
	if err != nil {
		return nil, plain(err)
	}
	text, err := readSVG(path)
	if err != nil {
		return nil, plain(err)
	}
	a.dir.Store(filepath.Dir(path))
	return &File{Path: path, Name: filepath.Base(path), Text: text, MTime: st.ModTime().UnixMilli()}, nil
}

// Save เขียนไฟล์ mtime = เวลาที่รู้ตอนเปิด (0 = เขียนทับได้เลย) คืน "changed" ถ้าไฟล์ถูกแก้จากที่อื่น
func (a *App) Save(path, text string, mtime int64) (*File, error) {
	if mtime != 0 {
		if st, err := os.Stat(path); err == nil && st.ModTime().UnixMilli() != mtime {
			return nil, errors.New("changed")
		}
	}
	if err := writeSVG(path, text); err != nil {
		return nil, plain(err)
	}
	st, err := os.Stat(path)
	if err != nil {
		return nil, plain(err)
	}
	a.dir.Store(filepath.Dir(path))
	return &File{Path: path, Name: filepath.Base(path), MTime: st.ModTime().UnixMilli()}, nil
}

// Export เขียนภาพ (รับ PNG แบบ base64 จาก canvas) คืนขนาดไฟล์
func (a *App) Export(path, format, png64 string, quality int, lossless bool) (int, error) {
	b, err := encodeImage(format, png64, quality, lossless)
	if err != nil {
		return 0, err
	}
	return len(b), plain(writeAtomic(path, b, 0o644))
}

func (a *App) Estimate(format, png64 string, quality int, lossless bool) (int, error) {
	b, err := encodeImage(format, png64, quality, lossless)
	return len(b), err
}

func (a *App) ReadImage(path string) (string, error) {
	s, err := imageDataURI(path)
	return s, plain(err)
}

func systemLang() string {
	for _, k := range []string{"LC_ALL", "LC_MESSAGES", "LANG", "LANGUAGE"} {
		if v := os.Getenv(k); v != "" {
			if strings.HasPrefix(strings.ToLower(v), "th") {
				return "th"
			}
			return "en"
		}
	}
	return platformLang()
}

// Fonts คือชื่อฟอนต์ที่ติดตั้งในเครื่อง
func (a *App) Fonts() []string {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	var cmd *exec.Cmd
	if runtime.GOOS == "windows" {
		cmd = exec.CommandContext(ctx, "powershell", "-NoProfile", "-NonInteractive", "-Command",
			"[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Drawing; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }")
	} else {
		cmd = exec.CommandContext(ctx, "fc-list", ":", "family")
	}
	hideWindow(cmd)
	out, err := cmd.Output()
	if err != nil {
		return []string{}
	}
	return fontNames(string(out))
}

func fontNames(out string) []string {
	seen, list := map[string]bool{}, []string{}
	for _, l := range strings.Split(out, "\n") {
		n := strings.TrimSpace(strings.Split(strings.ReplaceAll(l, `\-`, "-"), ",")[0])
		if n != "" && !strings.HasPrefix(n, ".") && !seen[n] {
			seen[n] = true
			list = append(list, n)
		}
	}
	sort.Slice(list, func(i, j int) bool { return strings.ToLower(list[i]) < strings.ToLower(list[j]) })
	return list
}
