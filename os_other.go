//go:build !windows

package main

import "os/exec"

func hideWindow(*exec.Cmd) {}
func platformLang() string { return "en" }

// บนระบบอื่น ไฟล์ตั้งค่า AI อ่านได้เฉพาะเจ้าของ (600)
func protect(s string) (string, error)   { return s, nil }
func unprotect(s string) (string, error) { return s, nil }
