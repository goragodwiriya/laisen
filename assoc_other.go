//go:build !windows

package main

import (
	"context"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

const desktopFile = "laisen.desktop"

var svgTypes = []string{"image/svg+xml", "image/svg+xml-compressed"}

func xdgMime(args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
	defer cancel()
	b, err := exec.CommandContext(ctx, "xdg-mime", args...).Output()
	return strings.TrimSpace(string(b)), err
}

// installed: มีไฟล์ .desktop (มากับ .deb) ที่ตัวจัดการไฟล์อ่าน
func installed() string {
	dirs := os.Getenv("XDG_DATA_DIRS")
	if dirs == "" {
		dirs = "/usr/local/share:/usr/share"
	}
	home := os.Getenv("XDG_DATA_HOME")
	if h, err := os.UserHomeDir(); home == "" && err == nil {
		home = filepath.Join(h, ".local", "share")
	}
	for _, d := range append([]string{home}, filepath.SplitList(dirs)...) {
		p := filepath.Join(d, "applications", desktopFile)
		if _, err := os.Stat(p); d != "" && err == nil {
			return p
		}
	}
	return ""
}

func assocState() AssocState {
	p := installed()
	if p == "" {
		return AssocState{}
	}
	d, _ := xdgMime("query", "default", svgTypes[0])
	return AssocState{Added: true, Here: true, Path: p, Default: d == desktopFile}
}

func assocAdd() error {
	if installed() == "" {
		return errors.New("not-installed")
	}
	_, err := xdgMime(append([]string{"default", desktopFile}, svgTypes...)...)
	return err
}

func assocRemove() error   { return errors.New("not-supported") }
func assocSettings() error { return errors.New("not-supported") }
