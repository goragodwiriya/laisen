package main

import (
	"bytes"
	"encoding/base64"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/gen2brain/webp"
	"golang.org/x/text/encoding/charmap"
)

func TestReadSVGEncodings(t *testing.T) {
	dir := t.TempDir()
	put := func(name string, b []byte) string {
		p := filepath.Join(dir, name)
		if err := os.WriteFile(p, b, 0o644); err != nil {
			t.Fatal(err)
		}
		return p
	}
	body := `<svg xmlns="http://www.w3.org/2000/svg"><text>ภาษาไทย</text></svg>`
	thai, err := charmap.Windows874.NewEncoder().String(`<?xml version="1.0" encoding="windows-874"?>` + body)
	if err != nil {
		t.Fatal(err)
	}
	u16 := []byte{0xff, 0xfe}
	for _, r := range body {
		u16 = append(u16, byte(r), byte(r>>8))
	}
	for name, b := range map[string][]byte{
		"utf8.svg": []byte(body), "bom.svg": append([]byte{0xef, 0xbb, 0xbf}, body...), "thai.svg": []byte(thai), "u16.svg": u16,
		"lying.svg": []byte(`<?xml version="1.0" encoding="TIS-620"?>` + body),
	} {
		s, err := readSVG(put(name, b))
		if err != nil || !strings.HasSuffix(s, body) {
			t.Errorf("%s: %v %q", name, err, s)
		}
	}
	z := filepath.Join(dir, "a.svgz")
	if err := writeSVG(z, body); err != nil {
		t.Fatal(err)
	}
	if s, err := readSVG(z); err != nil || s != body {
		t.Errorf("svgz: %v %q", err, s)
	}
}

func TestEntities(t *testing.T) {
	ok := `<!DOCTYPE svg [<!ENTITY ns_svg "http://www.w3.org/2000/svg"> <!ENTITY a "&#38;">]>`
	bad := []string{`<!DOCTYPE svg [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;">]>`, `<!ENTITY % p "x">`, `<!ENTITY b '&a;'>`}
	if err := checkEntities(ok); err != nil {
		t.Error(err)
	}
	for _, s := range bad {
		if checkEntities(s) == nil {
			t.Error("ควรปฏิเสธ", s)
		}
	}
}

func TestSaveKeepsFile(t *testing.T) {
	a, p := NewApp(), filepath.Join(t.TempDir(), "ไฟล์ ก.svg")
	f, err := a.Save(p, "<svg/>", 0)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := a.Save(p, "<svg>2</svg>", f.MTime); err != nil {
		t.Fatal(err)
	}
	if _, err := a.Save(p, "x", f.MTime-5); err == nil || err.Error() != "changed" {
		t.Errorf("ควรเตือนว่าไฟล์เปลี่ยน: %v", err)
	}
	if runtime.GOOS != "windows" {
		link := filepath.Join(filepath.Dir(p), "link.svg")
		_ = os.Chmod(p, 0o640)
		if err := os.Symlink(p, link); err != nil {
			t.Fatal(err)
		}
		if err := writeSVG(link, "<svg>3</svg>"); err != nil {
			t.Fatal(err)
		}
		if st, _ := os.Lstat(link); st.Mode()&os.ModeSymlink == 0 {
			t.Error("ลิงก์ถูกแทนที่")
		}
		if st, _ := os.Stat(p); st.Mode().Perm() != 0o640 {
			t.Error("สิทธิ์ไฟล์เปลี่ยน", st.Mode())
		}
	}
	if left, _ := filepath.Glob(filepath.Join(filepath.Dir(p), ".laisen-*")); len(left) > 0 {
		t.Error("ไฟล์ชั่วคราวค้าง", left)
	}
	if _, err := a.Read(filepath.Join(t.TempDir(), "no.svg")); err == nil || err.Error() != "not-found" {
		t.Error(err)
	}
}

func TestEncode(t *testing.T) {
	img := image.NewNRGBA(image.Rect(0, 0, 64, 32))
	for y := 0; y < 32; y++ {
		for x := 0; x < 64; x++ {
			img.SetNRGBA(x, y, color.NRGBA{uint8(x * 4), uint8(y * 8), 90, uint8(x * 4)})
		}
	}
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	s := base64.StdEncoding.EncodeToString(b.Bytes())
	out, err := encodeImage("png", s, 0, true)
	if err != nil || !bytes.Equal(out, b.Bytes()) {
		t.Fatal("png", err)
	}
	for _, lossless := range []bool{true, false} {
		out, err := encodeImage("webp", s, 85, lossless)
		if err != nil {
			t.Fatal(err)
		}
		got, err := webp.Decode(bytes.NewReader(out))
		if err != nil || got.Bounds().Dx() != 64 || got.Bounds().Dy() != 32 {
			t.Fatal(err)
		}
		for _, x := range []int{0, 20, 63} {
			c := color.NRGBAModel.Convert(got.At(x, 16)).(color.NRGBA)
			if d := int(c.A) - x*4; d < -2 || d > 2 {
				t.Errorf("lossless=%v ความโปร่งใสที่ x=%d: %d", lossless, x, c.A)
			}
		}
		// ตัวถอดของไลบรารีให้สีแบบ 4:2:0 จึงดูชนิดข้อมูลในไฟล์แทน (VP8L = ไม่เสียรายละเอียด)
		if bytes.Contains(out[:64], []byte("VP8L")) != lossless {
			t.Errorf("lossless=%v แต่ได้ข้อมูลอีกแบบ", lossless)
		}
	}
	if _, err := encodeImage("png", base64.StdEncoding.EncodeToString([]byte("no")), 0, true); err == nil {
		t.Error("ควรปฏิเสธข้อมูลที่ไม่ใช่ PNG")
	}
}

func TestFontNames(t *testing.T) {
	got := fontNames("Loma\nTH Sarabun New,ไทยสารบรรณ\r\nloma2\nLoma\n.Hidden\nA\\-B\n")
	if strings.Join(got, "|") != "A-B|Loma|loma2|TH Sarabun New" {
		t.Error(got)
	}
}
