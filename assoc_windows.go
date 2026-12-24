package main

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

// ทุกค่าอยู่ใต้ HKEY_CURRENT_USER จึงไม่ต้องใช้สิทธิ์ผู้ดูแล และไม่กระทบผู้ใช้อื่น
const (
	progID   = "Laisen.svg"
	classes  = `Software\Classes\`
	appKey   = `Software\Laisen`
	capsKey  = appKey + `\Capabilities`
	regApps  = `Software\RegisteredApplications`
	openWith = `\OpenWithProgids`
)

var svgExts = []string{".svg", ".svgz"}

func selfExe() (string, error) {
	p, err := os.Executable()
	if err != nil {
		return "", err
	}
	if r, err := filepath.EvalSymlinks(p); err == nil {
		p = r
	}
	return p, nil
}

func setKey(path string, vals map[string]string) error {
	k, _, err := registry.CreateKey(registry.CURRENT_USER, path, registry.SET_VALUE)
	if err != nil {
		return err
	}
	defer k.Close()
	for n, v := range vals {
		if err := k.SetStringValue(n, v); err != nil {
			return err
		}
	}
	return nil
}

func getValue(path, name string) string {
	k, err := registry.OpenKey(registry.CURRENT_USER, path, registry.QUERY_VALUE)
	if err != nil {
		return ""
	}
	defer k.Close()
	v, _, _ := k.GetStringValue(name)
	return v
}

func assocAdd() error {
	exe, err := selfExe()
	if err != nil {
		return err
	}
	return assocWrite(exe)
}

func assocWrite(exe string) error {
	if !filepath.IsAbs(exe) || strings.ContainsRune(exe, '"') {
		return errors.New("bad path")
	}
	icon := `"` + exe + `",0`
	for _, s := range []struct {
		path string
		vals map[string]string
	}{
		{classes + progID, map[string]string{"": "SVG image"}},
		{classes + progID + `\Application`, map[string]string{"ApplicationName": "Laisen", "ApplicationIcon": icon, "ApplicationDescription": "SVG editor"}},
		{classes + progID + `\DefaultIcon`, map[string]string{"": icon}},
		{classes + progID + `\shell\open`, map[string]string{"FriendlyAppName": "Laisen"}},
		{classes + progID + `\shell\open\command`, map[string]string{"": `"` + exe + `" "%1"`}},
		{capsKey, map[string]string{"ApplicationName": "Laisen", "ApplicationDescription": "SVG editor", "ApplicationIcon": icon}},
		{capsKey + `\FileAssociations`, map[string]string{".svg": progID, ".svgz": progID}},
		{regApps, map[string]string{"Laisen": capsKey}},
	} {
		if err := setKey(s.path, s.vals); err != nil {
			return err
		}
	}
	for _, e := range svgExts {
		if err := setKey(classes+e+openWith, map[string]string{progID: ""}); err != nil {
			return err
		}
	}
	assocChanged()
	return nil
}

// assocRemove ลบเฉพาะของที่ assocWrite เขียน
func assocRemove() error {
	var first error
	note := func(err error) {
		if err != nil && !errors.Is(err, registry.ErrNotExist) && first == nil {
			first = err
		}
	}
	delValue := func(path, name string) {
		k, err := registry.OpenKey(registry.CURRENT_USER, path, registry.SET_VALUE)
		if err != nil {
			note(err)
			return
		}
		defer k.Close()
		note(k.DeleteValue(name))
	}
	for _, e := range svgExts {
		delValue(classes+e+openWith, progID)
	}
	delValue(regApps, "Laisen")
	p := classes + progID
	for _, k := range []string{p + `\shell\open\command`, p + `\shell\open`, p + `\shell`, p + `\DefaultIcon`, p + `\Application`, p, capsKey + `\FileAssociations`, capsKey, appKey} {
		note(registry.DeleteKey(registry.CURRENT_USER, k))
	}
	assocChanged()
	return first
}

func assocState() AssocState {
	var s AssocState
	cmd := getValue(classes+progID+`\shell\open\command`, "")
	if !strings.HasPrefix(cmd, `"`) {
		return s
	}
	s.Added, s.Path = true, strings.SplitN(cmd[1:], `"`, 2)[0]
	if exe, err := selfExe(); err == nil {
		s.Here = strings.EqualFold(exe, s.Path)
	}
	if _, err := os.Stat(s.Path); errors.Is(err, os.ErrNotExist) {
		s.Missing = true
	}
	s.Default = strings.EqualFold(assocProg(".svg"), progID)
	return s
}

var (
	shlwapi = windows.NewLazySystemDLL("shlwapi.dll")
	shell32 = windows.NewLazySystemDLL("shell32.dll")
)

// assocProg คือ ProgID ที่ Windows ใช้จริงเมื่อดับเบิลคลิก
func assocProg(ext string) string {
	const strProgID = 20
	e, _ := syscall.UTF16PtrFromString(ext)
	buf := make([]uint16, 512)
	n := uint32(len(buf))
	r, _, _ := shlwapi.NewProc("AssocQueryStringW").Call(0, strProgID, uintptr(unsafe.Pointer(e)), 0, uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&n)))
	if r != 0 {
		return ""
	}
	return windows.UTF16ToString(buf)
}

// assocChanged บอก Explorer ให้อ่านใหม่
func assocChanged() {
	const event, flush = 0x08000000, 0x1000
	_, _, _ = shell32.NewProc("SHChangeNotify").Call(event, flush, 0, 0)
}

// assocSettings เปิดหน้าโปรแกรมหลักของ Laisen ในการตั้งค่า Windows (รุ่นเก่าเปิดหน้ารวม)
func assocSettings() error {
	verb, _ := syscall.UTF16PtrFromString("open")
	uri, _ := syscall.UTF16PtrFromString("ms-settings:defaultapps?registeredAppUser=Laisen")
	return windows.ShellExecute(0, verb, uri, nil, nil, windows.SW_SHOWNORMAL)
}
