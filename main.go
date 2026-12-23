// Laisen: โปรแกรมแก้ไข SVG สำหรับ Windows และ Linux
package main

import (
	"context"
	"embed"
	"fmt"
	"io/fs"
	"os"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/linux"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
)

var version = "0.1.0"

//go:embed all:ui
var embedded embed.FS

//go:embed ui/icon.png
var iconPNG []byte

func main() {
	if len(os.Args) > 1 && (os.Args[1] == "--version" || os.Args[1] == "-v") {
		fmt.Println("laisen", version)
		return
	}
	ui, err := fs.Sub(embedded, "ui")
	if err != nil {
		panic(err)
	}
	app := NewApp()
	if len(os.Args) > 1 {
		app.initial = os.Args[1]
	}
	err = wails.Run(&options.App{
		Title: "Laisen", Width: 1320, Height: 840, MinWidth: 960, MinHeight: 600,
		AssetServer:      &assetserver.Options{Assets: ui},
		BackgroundColour: &options.RGBA{R: 243, G: 244, B: 247, A: 255},
		OnStartup:        func(ctx context.Context) { app.ctx = ctx },
		OnBeforeClose:    app.beforeClose,
		// ไฟล์ที่วางลงหน้าต่างส่งมาเป็นชื่อไฟล์ ไม่ให้ webview เปิดเอง
		DragAndDrop: &options.DragAndDrop{EnableFileDrop: true, DisableWebViewDrop: true},
		Bind:        []interface{}{app},
		Linux:       &linux.Options{Icon: iconPNG, ProgramName: "laisen"},
		Windows:     &windows.Options{WebviewUserDataPath: webviewData()},
	})
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
