# Laisen

An easy SVG editor for Windows and Linux. Open a file, change it, save it, or export it as PNG or WebP.
The name is Thai (ลายเส้น) for line art. It shares its look with [Kanok](https://github.com/goragodwiriya/kanok). · [ภาษาไทย](README.th.md)

[Website and downloads](https://goragodwiriya.github.io/laisen/)

![Laisen](docs/site/main-en.webp)

## What it does

- **Edit**: select, move, resize, rotate, group, align, change order, copy and paste (also from other programs), undo.
- **Draw**: rectangle, ellipse, line, pen, text, images. Double-click a shape to edit its nodes.
- **Combine shapes**: union, subtract, intersect.
- **Color**: solid colors and gradients. "Colors in this file" changes one color everywhere at once.
- **Export**: PNG and WebP (lossless or lossy), whole page, drawing only or selection, any size, transparent or colored background.
- **Layers**, light and dark theme, Thai and English.

## Your file stays yours

- Parts Laisen does not know (Inkscape data, metadata, comments, animations, scripts) are kept when you save.
- Moving a rectangle changes its `x` and `y`. Path commands keep their form. No clutter is added.
- Opened files are treated as untrusted: scripts never run and nothing is loaded from the network.
- A save replaces the file in one step, and warns if another program changed it meanwhile.

## Install

Get the files from [Releases](https://github.com/goragodwiriya/laisen/releases).

- **Windows 10/11 (x64)**: run `Laisen-windows-x64.exe`, no installation. It uses WebView2, which is part of Windows 11 and updated Windows 10. The file is not code-signed, so SmartScreen may ask first.
- **Linux (amd64; Ubuntu 22.04+, Debian 12+, Mint 21+)**: `sudo apt install ./laisen_amd64.deb`

## Limits

- Text cannot be turned into outlines yet. If a font is missing on the machine, Laisen says so and shows another one.
- Animations are kept in the file but not played. Images linked from outside the file are not shown or exported.
- Exported images: up to 16,000 px per side and 80 megapixels.

## Build

Go (see `go.mod`), and on Linux `libgtk-3-dev libwebkit2gtk-4.1-dev`. There is no JavaScript build step.

```bash
./packaging/build.sh linux      # dist/laisen and the .deb
./packaging/build.sh windows    # dist/Laisen-<version>-windows-x64.exe, needs the Wails CLI 2.17.4
```

Tests: `go test -tags webkit2_41,nodynamic ./...`, `node --test tests/*.test.mjs`, `xvfb-run python3 tests/run_ui.py webkit`.
Release: change `version` in `main.go`, merge, then push the tag `v<version>`. CI builds and publishes the files.

## License

MIT, see [LICENSE](LICENSE). Fonts, icons and libraries: [THIRD_PARTY.md](THIRD_PARTY.md).
