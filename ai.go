package main

// AI ผ่าน OpenRouter ปิดไว้จนกว่าผู้ใช้จะใส่คีย์ของตัวเองและเปิดใช้
// คีย์อยู่ฝั่ง Go เท่านั้น หน้าจอรู้แค่ว่ามีหรือไม่มี และส่งไปที่ aiBase ที่เดียว
// อ้างอิงเอกสาร OpenRouter (อ่าน 2026-12-24): POST /chat/completions, GET /models, reasoning, provider.data_collection

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	wr "github.com/wailsapp/wails/v2/pkg/runtime"
)

var aiBase = "https://openrouter.ai/api/v1"

const (
	aiMaxPrompt = 600 << 10
	aiMaxReply  = 8 << 20
	aiMaxTokens = 24000
)

type aiConfig struct {
	Enabled bool   `json:"enabled"`
	Key     string `json:"key"` // บน Windows เข้ารหัสด้วยบัญชีผู้ใช้ (DPAPI) ระบบอื่นไฟล์สิทธิ์ 600
	Model   string `json:"model"`
	Vision  bool   `json:"vision"`
	Effort  string `json:"effort"`
	MaxOut  int    `json:"maxOut"`
	NoTrain bool   `json:"noTrain"`
}

type AIState struct {
	Enabled bool   `json:"enabled"`
	HasKey  bool   `json:"hasKey"`
	Model   string `json:"model"`
	Vision  bool   `json:"vision"`
	NoTrain bool   `json:"noTrain"`
}

type AIModel struct {
	ID      string  `json:"id"`
	Name    string  `json:"name"`
	In      float64 `json:"in"`  // USD ต่อล้านโทเคน (-1 = ราคาแปรผัน)
	Out     float64 `json:"out"` // USD ต่อล้านโทเคน
	Vision  bool    `json:"vision"`
	Created int64   `json:"created"`
	Effort  string  `json:"effort"`
	MaxOut  int     `json:"maxOut"`
}

type AIReply struct {
	Text  string  `json:"text"`
	Cost  float64 `json:"cost"`
	Model string  `json:"model"`
}

type aiState struct {
	mu     sync.Mutex
	cancel context.CancelFunc
}

var ai aiState

func aiPath() (string, error) {
	p, err := settingsPath()
	return filepath.Join(filepath.Dir(p), "ai.json"), err
}

func aiLoad() aiConfig {
	c := aiConfig{NoTrain: true}
	p, err := aiPath()
	if err != nil {
		return c
	}
	b, err := os.ReadFile(p)
	if err != nil || json.Unmarshal(b, &c) != nil {
		return aiConfig{NoTrain: true}
	}
	if c.Key != "" {
		if raw, err := unprotect(c.Key); err == nil {
			c.Key = raw
		} else {
			c.Key = ""
		}
	}
	return c
}

func aiStore(c aiConfig) error {
	p, err := aiPath()
	if err != nil {
		return err
	}
	if c.Key != "" {
		if c.Key, err = protect(c.Key); err != nil {
			return err
		}
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return err
	}
	b, err := json.Marshal(c)
	if err != nil {
		return err
	}
	if st, err := os.Stat(p); err == nil && st.Mode().Perm()&0o077 != 0 {
		_ = os.Chmod(p, 0o600)
	}
	return writeAtomic(p, b, 0o600) // ไฟล์ชั่วคราวของ CreateTemp เป็น 600 ตั้งแต่สร้าง
}

func (a *App) AIStatus() AIState {
	c := aiLoad()
	return AIState{Enabled: c.Enabled && c.Key != "" && c.Model != "", HasKey: c.Key != "", Model: c.Model, Vision: c.Vision, NoTrain: c.NoTrain}
}

// AIEnable บันทึกการตั้งค่าและเปิดใช้ key ว่าง = ใช้คีย์เดิม
func (a *App) AIEnable(key string, m AIModel, noTrain bool) error {
	c := aiLoad()
	if key = strings.TrimSpace(key); key != "" {
		if len(key) < 16 || len(key) > 400 || strings.IndexFunc(key, func(r rune) bool { return r <= ' ' || r > '~' }) >= 0 {
			return errors.New("ai-key")
		}
		c.Key = key
	}
	if c.Key == "" {
		return errors.New("ai-key")
	}
	if m.ID == "" {
		return errors.New("ai-model")
	}
	c.Enabled, c.Model, c.Vision, c.Effort, c.MaxOut, c.NoTrain = true, m.ID, m.Vision, m.Effort, m.MaxOut, noTrain
	return aiStore(c)
}

// AIForget ปิดใช้และลบคีย์ออกจากเครื่อง
func (a *App) AIForget() error {
	p, err := aiPath()
	if err != nil {
		return err
	}
	if err := os.Remove(p); err != nil && !errors.Is(err, os.ErrNotExist) {
		return plain(err)
	}
	return nil
}

func (a *App) AIKeyPage() { wr.BrowserOpenURL(a.ctx, "https://openrouter.ai/keys") }

func (a *App) AICancel() {
	ai.mu.Lock()
	defer ai.mu.Unlock()
	if ai.cancel != nil {
		ai.cancel()
	}
}

var aiClient = &http.Client{
	// ไม่ตามไปที่อยู่อื่น คีย์จึงไปถึงแค่ aiBase
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

func aiCall(ctx context.Context, method, path, key string, body any) ([]byte, error) {
	var rd io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, aiBase+path, rd)
	if err != nil {
		return nil, err
	}
	req.Header.Set("X-OpenRouter-Title", "Laisen")
	if key != "" {
		req.Header.Set("Authorization", "Bearer "+key)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := aiClient.Do(req)
	if err != nil {
		if errors.Is(ctx.Err(), context.Canceled) {
			return nil, errors.New("ai-canceled")
		}
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			return nil, errors.New("ai-408")
		}
		return nil, errors.New("ai-offline")
	}
	defer res.Body.Close()
	b, err := io.ReadAll(io.LimitReader(res.Body, aiMaxReply+1))
	if errors.Is(ctx.Err(), context.Canceled) {
		return nil, errors.New("ai-canceled")
	}
	if err != nil || len(b) > aiMaxReply {
		return nil, errors.New("ai-reply")
	}
	// ข้อผิดพลาดระหว่างสร้างคำตอบมากับ HTTP 200 ได้
	var e struct {
		Error *struct {
			Code    json.RawMessage `json:"code"`
			Message string          `json:"message"`
		} `json:"error"`
	}
	_ = json.Unmarshal(b, &e)
	if res.StatusCode != http.StatusOK || e.Error != nil {
		code, msg := strconv.Itoa(res.StatusCode), ""
		if e.Error != nil {
			if c := strings.Trim(string(e.Error.Code), `"`); res.StatusCode == http.StatusOK && c != "" {
				code = c
			}
			msg = strings.Join(strings.Fields(e.Error.Message), " ")
			if key != "" {
				msg = strings.ReplaceAll(msg, key, "…")
			}
			if r := []rune(msg); len(r) > 240 {
				msg = string(r[:240]) + "…"
			}
		}
		return nil, errors.New(strings.TrimSpace("ai-" + code + " " + msg))
	}
	return b, nil
}

// AIModels รายชื่อโมเดลที่สนทนาด้วยข้อความได้ (ไม่ส่งคีย์)
func (a *App) AIModels() ([]AIModel, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	b, err := aiCall(ctx, http.MethodGet, "/models", "", nil)
	if err != nil {
		return nil, err
	}
	return parseModels(b)
}

func parseModels(b []byte) ([]AIModel, error) {
	var d struct {
		Data []struct {
			ID           string   `json:"id"`
			Name         string   `json:"name"`
			Created      float64  `json:"created"`
			Endpoints    []string `json:"endpoints"`
			Architecture struct {
				In  []string `json:"input_modalities"`
				Out []string `json:"output_modalities"`
			} `json:"architecture"`
			Pricing struct {
				Prompt     string `json:"prompt"`
				Completion string `json:"completion"`
			} `json:"pricing"`
			Top struct {
				Max float64 `json:"max_completion_tokens"`
			} `json:"top_provider"`
			Reasoning *struct {
				Efforts   []string `json:"supported_efforts"`
				Mandatory bool     `json:"mandatory"`
			} `json:"reasoning"`
		} `json:"data"`
	}
	if json.Unmarshal(b, &d) != nil {
		return nil, errors.New("ai-reply")
	}
	has := func(l []string, s string) bool {
		for _, x := range l {
			if x == s {
				return true
			}
		}
		return false
	}
	price := func(s string) float64 {
		v, err := strconv.ParseFloat(s, 64)
		if err != nil || v < 0 {
			return -1
		}
		return v * 1e6
	}
	out := []AIModel{}
	for _, m := range d.Data {
		if m.ID == "" || (len(m.Endpoints) > 0 && !has(m.Endpoints, "/api/v1/chat/completions")) || (len(m.Architecture.Out) > 0 && !has(m.Architecture.Out, "text")) {
			continue
		}
		x := AIModel{ID: m.ID, Name: m.Name, In: price(m.Pricing.Prompt), Out: price(m.Pricing.Completion), Vision: has(m.Architecture.In, "image"), Created: int64(m.Created), MaxOut: int(m.Top.Max)}
		if x.Name == "" {
			x.Name = x.ID
		}
		if r := m.Reasoning; r != nil {
			// คิดก่อนตอบน้อยไว้ก่อน: โทเคนที่ใช้คิดนับรวมในคำตอบและคิดเงินด้วย
			for _, e := range []string{"low", "minimal", "medium"} {
				if has(r.Efforts, e) || (e == "low" && len(r.Efforts) == 0 && r.Mandatory) {
					x.Effort = e
					break
				}
			}
			if x.Effort == "" && !r.Mandatory && has(r.Efforts, "none") {
				x.Effort = "none"
			}
		}
		out = append(out, x)
	}
	sort.SliceStable(out, func(i, j int) bool { return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name) })
	return out, nil
}

// AIAsk ส่งคำสั่งหนึ่งครั้ง png64 ว่างได้
func (a *App) AIAsk(system, prompt, png64 string) (*AIReply, error) {
	c := aiLoad()
	if !c.Enabled || c.Key == "" || c.Model == "" {
		return nil, errors.New("ai-off")
	}
	if len(system)+len(prompt) > aiMaxPrompt {
		return nil, errors.New("ai-413")
	}
	content := []map[string]any{{"type": "text", "text": prompt}}
	if png64 != "" && c.Vision {
		if _, err := base64.StdEncoding.DecodeString(png64); err != nil {
			return nil, errors.New("ai-400")
		}
		content = append(content, map[string]any{"type": "image_url", "image_url": map[string]string{"url": "data:image/png;base64," + png64}})
	}
	limit := aiMaxTokens
	if c.MaxOut > 0 && c.MaxOut < limit {
		limit = c.MaxOut
	}
	body := map[string]any{"model": c.Model, "max_tokens": limit, "messages": []map[string]any{{"role": "system", "content": system}, {"role": "user", "content": content}}}
	if c.Effort != "" {
		body["reasoning"] = map[string]string{"effort": c.Effort}
	}
	if c.NoTrain {
		body["provider"] = map[string]string{"data_collection": "deny"}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	ai.mu.Lock()
	if ai.cancel != nil {
		ai.mu.Unlock()
		return nil, errors.New("ai-busy")
	}
	ai.cancel = cancel
	ai.mu.Unlock()
	defer func() { ai.mu.Lock(); ai.cancel = nil; ai.mu.Unlock() }()
	b, err := aiCall(ctx, http.MethodPost, "/chat/completions", c.Key, body)
	if err != nil {
		return nil, err
	}
	var r struct {
		Model   string `json:"model"`
		Choices []struct {
			Finish  string `json:"finish_reason"`
			Message struct {
				Content json.RawMessage `json:"content"`
			} `json:"message"`
			Error *struct {
				Message string `json:"message"`
			} `json:"error"`
		} `json:"choices"`
		Usage struct {
			Cost float64 `json:"cost"`
		} `json:"usage"`
	}
	if json.Unmarshal(b, &r) != nil || len(r.Choices) == 0 {
		return nil, errors.New("ai-reply")
	}
	ch := r.Choices[0]
	var text string
	if json.Unmarshal(ch.Message.Content, &text) != nil {
		var parts []struct {
			Text string `json:"text"`
		}
		_ = json.Unmarshal(ch.Message.Content, &parts)
		for _, p := range parts {
			text += p.Text
		}
	}
	switch {
	case ch.Finish == "length":
		return nil, errors.New("ai-length")
	case ch.Finish == "content_filter":
		return nil, errors.New("ai-403")
	case ch.Error != nil || ch.Finish == "error":
		return nil, errors.New("ai-502")
	case strings.TrimSpace(text) == "":
		return nil, errors.New("ai-empty")
	}
	return &AIReply{Text: text, Cost: r.Usage.Cost, Model: r.Model}, nil
}
