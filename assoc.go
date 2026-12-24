package main

// ให้ระบบเปิดไฟล์ .svg ด้วย Laisen (assoc_windows.go: registry ของผู้ใช้, assoc_other.go: xdg-mime)

import "runtime"

type AssocState struct {
	OS      string `json:"os"`
	Added   bool   `json:"added"`   // อยู่ในเมนู "เปิดด้วย" แล้ว
	Here    bool   `json:"here"`    // ชี้มาที่ไฟล์โปรแกรมตัวนี้
	Missing bool   `json:"missing"` // ไฟล์โปรแกรมที่ชี้ไว้ไม่อยู่แล้ว
	Default bool   `json:"default"` // ดับเบิลคลิกแล้วเปิดด้วย Laisen
	Path    string `json:"path"`
}

func (a *App) Assoc() AssocState {
	s := assocState()
	s.OS = runtime.GOOS
	return s
}
func (a *App) AssocAdd() error      { return assocAdd() }
func (a *App) AssocRemove() error   { return assocRemove() }
func (a *App) AssocSettings() error { return assocSettings() }
