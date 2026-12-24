package main

import (
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"unicode/utf8"

	wr "github.com/wailsapp/wails/v2/pkg/runtime"
)

// ชื่อและขนาดที่ favicon ชุดหนึ่งมีได้ หน้าจอส่งชื่ออื่นมาไม่ได้
var (
	icoSizes = []int{16, 32, 48}
	iconFile = map[string]int{"apple-touch-icon.png": 180, "icon-192.png": 192, "icon-512.png": 512, "icon-maskable-512.png": 512}
	iconAll  = []string{"favicon.ico", "favicon.svg", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "site.webmanifest"}
	errIcon  = errors.New("bad-icon")
)

// IconSet คือภาพที่หน้าจอวาดแล้ว (PNG แบบ base64) กับข้อความของไฟล์ svg และ manifest
type IconSet struct {
	Ico      []string          `json:"ico"`
	PNG      map[string]string `json:"png"`
	SVG      string            `json:"svg"`
	Manifest string            `json:"manifest"`
}

func (a *App) FaviconDialog(title string) (string, error) {
	return wr.OpenDirectoryDialog(a.ctx, wr.OpenDialogOptions{Title: title, DefaultDirectory: a.lastDir(), CanCreateDirectories: true})
}

// FaviconExisting คือไฟล์ในโฟลเดอร์ที่จะถูกเขียนทับ
func (a *App) FaviconExisting(dir string) []string {
	out := []string{}
	for _, n := range iconAll {
		if _, err := os.Lstat(filepath.Join(dir, n)); err == nil {
			out = append(out, n)
		}
	}
	return out
}

// Favicon ตรวจและแปลงทุกไฟล์ให้เสร็จก่อน แล้วจึงเริ่มเขียน
func (a *App) Favicon(dir string, s IconSet) ([]string, error) {
	if st, err := os.Stat(dir); err != nil {
		return nil, plain(err)
	} else if !st.IsDir() {
		return nil, errors.New("not-found")
	}
	files, err := iconFiles(s)
	if err != nil {
		return nil, err
	}
	for _, n := range iconAll {
		if err := writeAtomic(filepath.Join(dir, n), files[n], 0o644); err != nil {
			return nil, plain(err)
		}
	}
	return iconAll, nil
}

func iconFiles(s IconSet) (map[string][]byte, error) {
	if len(s.Ico) != len(icoSizes) || len(s.PNG) != len(iconFile) || s.SVG == "" || s.Manifest == "" || !utf8.ValidString(s.SVG+s.Manifest) {
		return nil, errIcon
	}
	out := map[string][]byte{"favicon.svg": []byte(s.SVG), "site.webmanifest": []byte(s.Manifest)}
	imgs := make([]image.Image, len(icoSizes))
	for i, size := range icoSizes {
		m, err := iconImage(s.Ico[i], size)
		if err != nil {
			return nil, err
		}
		imgs[i] = m
	}
	out["favicon.ico"] = encodeICO(imgs)
	for name, size := range iconFile {
		m, err := iconImage(s.PNG[name], size)
		if err != nil {
			return nil, err
		}
		var b bytes.Buffer
		if err := (&png.Encoder{CompressionLevel: png.BestCompression}).Encode(&b, m); err != nil {
			return nil, err
		}
		out[name] = b.Bytes()
	}
	return out, nil
}

func iconImage(b64 string, size int) (image.Image, error) {
	b, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		return nil, errIcon
	}
	c, err := png.DecodeConfig(bytes.NewReader(b))
	if err != nil || c.Width != size || c.Height != size {
		return nil, errIcon
	}
	return png.Decode(bytes.NewReader(b))
}

// encodeICO เก็บเป็น BMP 32 บิตพร้อม mask 1 บิต ซึ่งโปรแกรมเก่าอ่านได้มากกว่า PNG ใน .ico
func encodeICO(imgs []image.Image) []byte {
	var head, body bytes.Buffer
	put := func(b *bytes.Buffer, v ...any) {
		for _, x := range v {
			_ = binary.Write(b, binary.LittleEndian, x)
		}
	}
	put(&head, uint16(0), uint16(1), uint16(len(imgs)))
	for _, m := range imgs {
		r := m.Bounds()
		n, row := r.Dx(), (r.Dx()+31)/32*4
		size := 40 + n*n*4 + row*n
		put(&head, uint8(n), uint8(n), uint8(0), uint8(0), uint16(1), uint16(32), uint32(size), uint32(6+16*len(imgs)+body.Len()))
		put(&body, uint32(40), int32(n), int32(2*n), uint16(1), uint16(32), uint32(0), uint32(n*n*4+row*n), [4]uint32{})
		mask := make([]byte, row*n)
		for y := range n { // แถวล่างสุดมาก่อน
			for x := range n {
				c := nrgba(m, r.Min.X+x, r.Max.Y-1-y)
				body.Write([]byte{c.B, c.G, c.R, c.A})
				if c.A == 0 {
					mask[y*row+x/8] |= 0x80 >> (x % 8)
				}
			}
		}
		body.Write(mask)
	}
	return append(head.Bytes(), body.Bytes()...)
}

func nrgba(m image.Image, x, y int) color.NRGBA {
	return color.NRGBAModel.Convert(m.At(x, y)).(color.NRGBA)
}
