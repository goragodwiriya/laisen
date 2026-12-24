package main

import (
	"os"
	"strings"
	"testing"

	"golang.org/x/sys/windows/registry"
)

// ทดสอบกับ registry จริงของเครื่อง CI เท่านั้น (tests/windows_assoc.ps1 ตั้งตัวแปรให้)
func assocEnv(t *testing.T) string {
	exe := os.Getenv("LAISEN_ASSOC_EXE")
	if exe == "" {
		t.Skip("ไม่ได้ตั้ง LAISEN_ASSOC_EXE")
	}
	return exe
}

func TestAssocAdd(t *testing.T) {
	exe := assocEnv(t)
	if err := assocWrite(exe); err != nil {
		t.Fatal(err)
	}
	if got := getValue(classes+progID+`\shell\open\command`, ""); got != `"`+exe+`" "%1"` {
		t.Fatal(got)
	}
	s := assocState()
	if !s.Added || s.Here || s.Missing || !strings.EqualFold(s.Path, exe) {
		t.Fatalf("%+v", s)
	}
	t.Logf("ตัวเปิดหลักตอนนี้: %q", assocProg(".svg"))
}

func TestAssocMoved(t *testing.T) {
	assocEnv(t)
	if s := assocState(); !s.Added || !s.Missing {
		t.Fatalf("%+v", s)
	}
}

func TestAssocRemove(t *testing.T) {
	assocEnv(t)
	if err := assocRemove(); err != nil {
		t.Fatal(err)
	}
	if s := assocState(); s.Added {
		t.Fatalf("%+v", s)
	}
	for _, p := range []string{classes + progID, appKey} {
		if k, err := registry.OpenKey(registry.CURRENT_USER, p, registry.QUERY_VALUE); err == nil {
			k.Close()
			t.Error("ยังเหลือ " + p)
		}
	}
	for _, p := range []string{classes + ".svg" + openWith, regApps} {
		if k, err := registry.OpenKey(registry.CURRENT_USER, p, registry.QUERY_VALUE); err == nil {
			names, _ := k.ReadValueNames(-1)
			k.Close()
			for _, n := range names {
				if strings.HasPrefix(n, "Laisen") {
					t.Error("ยังเหลือ " + p + " " + n)
				}
			}
		}
	}
	if err := assocRemove(); err != nil {
		t.Error("เอาออกซ้ำ: ", err)
	}
}
