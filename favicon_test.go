package main

import (
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"testing"
)

func iconPNG64(t *testing.T, n int) string {
	t.Helper()
	m := image.NewNRGBA(image.Rect(0, 0, n, n))
	m.SetNRGBA(1, 0, color.NRGBA{10, 20, 30, 128}) // ที่เหลือโปร่งใส
	m.SetNRGBA(0, n-1, color.NRGBA{200, 100, 50, 255})
	var b bytes.Buffer
	if err := png.Encode(&b, m); err != nil {
		t.Fatal(err)
	}
	return base64.StdEncoding.EncodeToString(b.Bytes())
}

func iconSet(t *testing.T) IconSet {
	s := IconSet{PNG: map[string]string{}, SVG: "<svg/>", Manifest: "{}"}
	for _, n := range icoSizes {
		s.Ico = append(s.Ico, iconPNG64(t, n))
	}
	for k, n := range iconFile {
		s.PNG[k] = iconPNG64(t, n)
	}
	return s
}

func TestFavicon(t *testing.T) {
	a, dir := &App{}, filepath.Join(t.TempDir(), "เว็บ ของฉัน")
	if _, err := a.Favicon(dir, iconSet(t)); err == nil || err.Error() != "not-found" {
		t.Fatal("โฟลเดอร์ไม่มี:", err)
	}
	if err := os.Mkdir(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	bad := iconSet(t)
	bad.Ico[1] = bad.Ico[0]
	if _, err := a.Favicon(dir, bad); err != errIcon || len(a.FaviconExisting(dir)) != 0 {
		t.Fatal("ขนาดผิดต้องไม่เขียนอะไรเลย:", err)
	}
	bad = iconSet(t)
	delete(bad.PNG, "icon-192.png")
	bad.PNG["../x.png"] = iconPNG64(t, 192)
	if _, err := a.Favicon(dir, bad); err != errIcon {
		t.Fatal("ชื่อไฟล์นอกรายการ:", err)
	}
	if _, err := a.Favicon(dir, iconSet(t)); err != nil {
		t.Fatal(err)
	}
	if got := a.FaviconExisting(dir); len(got) != len(iconAll) {
		t.Fatal("ไฟล์ไม่ครบ:", got)
	}
	b, _ := os.ReadFile(filepath.Join(dir, "favicon.ico"))
	if p := os.Getenv("LAISEN_ICO_OUT"); p != "" { // ให้ CI เปิดด้วยตัวอ่านของ Windows
		if err := os.WriteFile(p, b, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	le := binary.LittleEndian
	if le.Uint16(b[2:]) != 1 || le.Uint16(b[4:]) != 3 {
		t.Fatal("หัวไฟล์ ico")
	}
	end := 0
	for i, n := range icoSizes {
		e := b[6+16*i:]
		size, off := int(le.Uint32(e[8:])), int(le.Uint32(e[12:]))
		if int(e[0]) != n || int(e[1]) != n || le.Uint32(b[off:]) != 40 || int(le.Uint32(b[off+8:])) != 2*n {
			t.Fatal("ขนาดในไฟล์ ico", n)
		}
		px := b[off+40:]
		if !bytes.Equal(px[:4], []byte{50, 100, 200, 255}) || !bytes.Equal(px[(n-1)*n*4+4:][:4], []byte{30, 20, 10, 128}) {
			t.Fatal("สีหรือแนวของภาพผิด", n)
		}
		if m := px[n*n*4]; m != 0x7f {
			t.Fatalf("mask %x", m)
		}
		end = off + size
	}
	if end != len(b) {
		t.Fatal("ความยาวไฟล์ ico", end, len(b))
	}
}
