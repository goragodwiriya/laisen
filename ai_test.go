package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

const testKey = "not-a-real-key-0123456789"

func aiSetup(t *testing.T, h http.HandlerFunc) *App {
	t.Helper()
	dir := t.TempDir()
	t.Setenv("XDG_CONFIG_HOME", dir)
	t.Setenv("AppData", dir)
	s := httptest.NewServer(h)
	old := aiBase
	aiBase = s.URL
	t.Cleanup(func() { aiBase = old; s.Close() })
	return NewApp()
}

func TestAIOffByDefault(t *testing.T) {
	a := aiSetup(t, func(w http.ResponseWriter, r *http.Request) {
		t.Error("ต้องไม่ส่งอะไรออกไป")
	})
	if s := a.AIStatus(); s.Enabled || s.HasKey || !s.NoTrain {
		t.Error(s)
	}
	if _, err := a.AIAsk("s", "p", ""); err == nil || err.Error() != "ai-off" {
		t.Error(err)
	}
	for _, k := range []string{"", "short", "has space in the middle of it", "ไทยไทยไทยไทยไทยไทย"} {
		if a.AIEnable(k, AIModel{ID: "x"}, true) == nil {
			t.Error("ควรปฏิเสธคีย์", k)
		}
	}
}

func TestAIAsk(t *testing.T) {
	var body map[string]any
	a := aiSetup(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/chat/completions" || r.Header.Get("Authorization") != "Bearer "+testKey {
			t.Error(r.URL.Path, r.Header)
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		_, _ = io.WriteString(w, `{"model":"m/x","choices":[{"finish_reason":"stop","message":{"content":"{\"ops\":[]}"}}],"usage":{"cost":0.0012}}`)
	})
	if err := a.AIEnable(" "+testKey+"\n", AIModel{ID: "m/x", Vision: true, Effort: "low", MaxOut: 900}, true); err != nil {
		t.Fatal(err)
	}
	r, err := a.AIAsk("sys", "ทำให้เป็นสีแดง", "iVBORw0KGgo=")
	if err != nil || r.Cost != 0.0012 || r.Text != `{"ops":[]}` {
		t.Fatal(r, err)
	}
	b, _ := json.Marshal(body)
	for _, w := range []string{`"max_tokens":900`, `"data_collection":"deny"`, `"effort":"low"`, `"model":"m/x"`, "ทำให้เป็นสีแดง", "data:image/png;base64,iVBORw0KGgo="} {
		if !strings.Contains(string(b), w) {
			t.Errorf("คำขอขาด %s: %s", w, b)
		}
	}
	if strings.Contains(string(b), testKey) {
		t.Error("คีย์อยู่ในเนื้อคำขอ")
	}
	// คีย์ไม่กลับไปที่หน้าจอ และอยู่ในไฟล์ที่เจ้าของอ่านได้คนเดียว
	st, _ := json.Marshal(a.AIStatus())
	if strings.Contains(string(st), testKey) {
		t.Error("คีย์รั่วไปหน้าจอ")
	}
	p, _ := aiPath()
	fi, err := os.Stat(p)
	if err != nil {
		t.Fatal(err)
	}
	if raw, _ := os.ReadFile(p); runtime.GOOS == "windows" {
		if strings.Contains(string(raw), testKey) {
			t.Error("คีย์บน Windows ไม่ได้เข้ารหัส")
		}
	} else if fi.Mode().Perm() != 0o600 {
		t.Error("สิทธิ์ไฟล์", fi.Mode())
	}
	if err := a.AIEnable("", AIModel{ID: "m/y"}, false); err != nil || !a.AIStatus().Enabled {
		t.Error("เปลี่ยนโมเดลโดยใช้คีย์เดิมไม่ได้", err)
	}
	if err := a.AIForget(); err != nil || a.AIStatus().HasKey {
		t.Error("ลบคีย์ไม่ได้", err)
	}
	if l, _ := filepath.Glob(filepath.Join(filepath.Dir(p), "*")); len(l) != 0 {
		t.Error("ไฟล์คีย์ค้าง", l)
	}
}

func TestAIErrors(t *testing.T) {
	var reply func(w http.ResponseWriter)
	a := aiSetup(t, func(w http.ResponseWriter, r *http.Request) { reply(w) })
	if err := a.AIEnable(testKey, AIModel{ID: "m"}, true); err != nil {
		t.Fatal(err)
	}
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Error("คีย์ถูกส่งไปที่อื่น")
	}))
	defer other.Close()
	raw := func(code int, s string) func(http.ResponseWriter) {
		return func(w http.ResponseWriter) { w.WriteHeader(code); _, _ = io.WriteString(w, s) }
	}
	for want, f := range map[string]func(http.ResponseWriter){
		"ai-401 bad key …": raw(401, `{"error":{"code":401,"message":"bad key `+testKey+`"}}`),
		"ai-402":           raw(402, `{}`),
		"ai-502 oops":      raw(200, `{"error":{"code":502,"message":"oops"}}`),
		"ai-length":        raw(200, `{"choices":[{"finish_reason":"length","message":{"content":""}}]}`),
		"ai-empty":         raw(200, `{"choices":[{"finish_reason":"stop","message":{"content":null}}]}`),
		"ai-reply":         raw(200, `<html>`),
		"ai-302":           func(w http.ResponseWriter) { w.Header().Set("Location", other.URL); w.WriteHeader(302) },
	} {
		reply = f
		if _, err := a.AIAsk("", "", ""); err == nil || err.Error() != want {
			t.Errorf("อยากได้ %q ได้ %v", want, err)
		}
	}
	reply = func(w http.ResponseWriter) { time.Sleep(400 * time.Millisecond) }
	go func() { time.Sleep(80 * time.Millisecond); a.AICancel() }()
	if _, err := a.AIAsk("", "", ""); err == nil || err.Error() != "ai-canceled" {
		t.Error(err)
	}
}

func TestParseModels(t *testing.T) {
	m, err := parseModels([]byte(`{"data":[
	 {"id":"b/think","name":"B","pricing":{"prompt":"0.000003","completion":"0.000015"},"architecture":{"input_modalities":["text","image"],"output_modalities":["text"]},"endpoints":["/api/v1/chat/completions"],"reasoning":{"supported_efforts":["high","low","none"],"mandatory":false},"top_provider":{"max_completion_tokens":64000}},
	 {"id":"a/plain","name":"A","pricing":{"prompt":"0","completion":"0"},"architecture":{"input_modalities":["text"]},"reasoning":null,"top_provider":{"max_completion_tokens":null}},
	 {"id":"c/auto","name":"C","pricing":{"prompt":"-1","completion":"-1"}},
	 {"id":"d/batch","name":"D","endpoints":["/api/v1/other"]},{"id":"e/img","name":"E","architecture":{"output_modalities":["image"]}}]}`))
	if err != nil || len(m) != 3 {
		t.Fatal(m, err)
	}
	if m[0].ID != "a/plain" || m[0].In != 0 || m[1].Effort != "low" || !m[1].Vision || m[1].MaxOut != 64000 || m[1].Out < 14.99 || m[1].Out > 15.01 || m[2].In != -1 {
		t.Errorf("%+v", m)
	}
}
