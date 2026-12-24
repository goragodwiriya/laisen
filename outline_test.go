package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"strings"
	"testing"
)

// ตัวช่วยของ tests/run_ui.py: ให้หน้าจอทดสอบเรียก Outline ของจริง
func TestServeHelper(t *testing.T) {
	if os.Getenv("LAISEN_HELPER") == "" {
		t.Skip("ใช้เฉพาะตอนทดสอบหน้าจอ")
	}
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	fmt.Println("PORT", l.Addr().(*net.TCPAddr).Port)
	go func() { _, _ = io.Copy(io.Discard, os.Stdin); os.Exit(0) }() // จบเมื่อตัวเรียกจบ
	a := NewApp()
	_ = http.Serve(l, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var runs []TextRun
		_ = json.NewDecoder(r.Body).Decode(&runs)
		out, err := a.Outline(runs)
		res := map[string]any{"out": out}
		if err != nil {
			res = map[string]any{"error": err.Error()}
		}
		_ = json.NewEncoder(w).Encode(res)
	}))
}

func TestOutlineThai(t *testing.T) {
	if len(book.all()) == 0 {
		t.Skip("เครื่องนี้ไม่มีฟอนต์")
	}
	out, err := NewApp().Outline([]TextRun{{Text: "ปั๊มน้ำที่กู้", Families: []string{"sans-serif"}, Weight: 400, Size: 100}})
	if err != nil {
		t.Fatal(err)
	}
	c := out[0].Clusters
	if len(c) < 5 || len(c) > 9 {
		t.Errorf("ควรได้หนึ่งกลุ่มต่อพยัญชนะ+สระ+วรรณยุกต์ ได้ %d", len(c))
	}
	// กลุ่มแรก ป + ั + ๊ ต้องมีเส้นปิดอย่างน้อย 3 เส้น และดัชนีไม่ย้อน
	if strings.Count(c[0].D, "M") < 3 {
		t.Errorf("กลุ่มแรกขาดสระหรือวรรณยุกต์: %s", c[0].D)
	}
	for i := 1; i < len(c); i++ {
		if c[i].Index <= c[i-1].Index {
			t.Error("ดัชนีไม่เรียง", c[i].Index)
		}
	}
	if _, err := NewApp().Outline([]TextRun{{Text: "x", Size: -1}}); err == nil {
		t.Error("ควรปฏิเสธขนาดติดลบ")
	}
}
