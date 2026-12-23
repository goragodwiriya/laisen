package main

import (
	"bytes"
	"compress/gzip"
	"encoding/base64"
	"errors"
	"image/png"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/gen2brain/webp"
	"golang.org/x/text/encoding/htmlindex"
	"golang.org/x/text/encoding/unicode"
)

const maxFile = 50 << 20

var (
	errTooBig = errors.New("too-big")
	errNested = errors.New("nested-entities")
	encDecl   = regexp.MustCompile(`(?i)^\s*<\?xml[^>]*?encoding\s*=\s*["']([A-Za-z0-9._-]+)["']`)
	entity    = regexp.MustCompile(`(?is)<!ENTITY\s+(%\s*)?[^\s"'>]+\s+("[^"]*"|'[^']*'|[^>]*)`)
	entityRef = regexp.MustCompile(`&[^#\s;]+;|%[A-Za-z_:][^\s;]*;`)
)

func readLimited(path string) ([]byte, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return limited(f)
}

func limited(r io.Reader) ([]byte, error) {
	b, err := io.ReadAll(io.LimitReader(r, maxFile+1))
	if err == nil && len(b) > maxFile {
		return nil, errTooBig
	}
	return b, err
}

// readSVG อ่าน .svg หรือ .svgz เป็น UTF-8 เสมอ
func readSVG(path string) (string, error) {
	b, err := readLimited(path)
	if err != nil {
		return "", err
	}
	if bytes.HasPrefix(b, []byte{0x1f, 0x8b}) {
		z, err := gzip.NewReader(bytes.NewReader(b))
		if err != nil {
			return "", err
		}
		if b, err = limited(z); err != nil {
			return "", err
		}
	}
	s, err := toUTF8(b)
	if err != nil {
		return "", err
	}
	return s, checkEntities(s)
}

func toUTF8(b []byte) (string, error) {
	if bytes.HasPrefix(b, []byte{0xff, 0xfe}) || bytes.HasPrefix(b, []byte{0xfe, 0xff}) {
		out, err := unicode.UTF16(unicode.LittleEndian, unicode.UseBOM).NewDecoder().Bytes(b)
		return string(out), err
	}
	b = bytes.TrimPrefix(b, []byte{0xef, 0xbb, 0xbf})
	head := b[:min(len(b), 300)]
	if m := encDecl.FindSubmatch(head); m != nil && !strings.EqualFold(string(m[1]), "utf-8") {
		// ไฟล์ที่ประกาศ TIS-620 / windows-874 ฯลฯ (บางไฟล์ประกาศผิดแต่เป็น UTF-8 อยู่แล้ว)
		if e, err := htmlindex.Get(string(m[1])); err == nil && !(utf8.Valid(b) && !isASCII(b)) {
			if out, err := e.NewDecoder().Bytes(b); err == nil {
				return string(out), nil
			}
		}
	}
	return strings.ToValidUTF8(string(b), "\uFFFD"), nil
}

func isASCII(b []byte) bool {
	for _, c := range b {
		if c >= 0x80 {
			return false
		}
	}
	return true
}

// checkEntities กัน "billion laughs": entity ที่อ้าง entity อื่น ส่วนแบบธรรมดา (Illustrator ใช้เก็บ URL) ผ่านได้
func checkEntities(s string) error {
	all := entity.FindAllStringSubmatch(s, -1)
	for _, m := range all {
		if m[1] != "" || entityRef.MatchString(m[2]) || len(m[2]) > 4096 {
			return errNested
		}
	}
	return nil
}

func writeSVG(path, text string) error {
	if strings.EqualFold(filepath.Ext(path), ".svgz") {
		var z bytes.Buffer
		w := gzip.NewWriter(&z)
		if _, err := io.WriteString(w, text); err != nil {
			return err
		}
		if err := w.Close(); err != nil {
			return err
		}
		return writeAtomic(path, z.Bytes(), 0o644)
	}
	return writeAtomic(path, []byte(text), 0o644)
}

// writeAtomic เขียนไฟล์ชั่วคราวแล้วเปลี่ยนชื่อทับ ไฟล์เดิมไม่เสียถ้าดิสก์เต็มหรือไฟดับ
func writeAtomic(path string, b []byte, perm os.FileMode) error {
	if p, err := filepath.EvalSymlinks(path); err == nil {
		path = p
	}
	if st, err := os.Stat(path); err == nil {
		perm = st.Mode().Perm()
		if perm&0o200 == 0 {
			return os.ErrPermission
		}
	}
	f, err := os.CreateTemp(filepath.Dir(path), ".laisen-*")
	if err != nil {
		return err
	}
	tmp := f.Name()
	defer os.Remove(tmp)
	_, err = f.Write(b)
	if err == nil {
		err = f.Sync()
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		return err
	}
	if err := os.Chmod(tmp, perm); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

// encodeImage รับ PNG จาก canvas คืนไฟล์ภาพตามชนิดที่ขอ
func encodeImage(format, png64 string, quality int, lossless bool) ([]byte, error) {
	b, err := base64.StdEncoding.DecodeString(png64)
	if err != nil {
		return nil, err
	}
	cfg, err := png.DecodeConfig(bytes.NewReader(b))
	if err != nil {
		return nil, err
	}
	if format != "webp" {
		return b, nil
	}
	if cfg.Width > 16383 || cfg.Height > 16383 {
		return nil, errors.New("WebP: max 16383 px")
	}
	img, err := png.Decode(bytes.NewReader(b))
	if err != nil {
		return nil, err
	}
	var out bytes.Buffer
	err = webp.Encode(&out, img, webp.Options{Quality: max(1, min(100, quality)), Lossless: lossless, Method: 4})
	return out.Bytes(), err
}

func imageDataURI(path string) (string, error) {
	b, err := readLimited(path)
	if err != nil {
		return "", err
	}
	t := http.DetectContentType(b)
	switch t {
	case "image/png", "image/jpeg", "image/webp", "image/gif":
		return "data:" + t + ";base64," + base64.StdEncoding.EncodeToString(b), nil
	}
	return "", errors.New("not an image")
}
