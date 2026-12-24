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
- **Favicon**: menu > "Make a favicon" writes the whole set into a folder you pick: `favicon.ico` (16, 32 and 48 px, each drawn from the SVG), `favicon.svg`, icons for iPhone and Android, `site.webmanifest`, and the HTML to paste. You see the icon at real size first.
- **Picture to SVG**: turn a logo, icon or line drawing (PNG, JPEG, WebP, GIF) into editable shapes. It runs on your machine. Photos work too, but break into many small pieces that are hard to edit; the app says so and shows the count first.
- **Text to outlines**: one text or all of them, so Thai looks the same on machines without the font. The words can no longer be edited after that (undo works; the original words stay in `aria-label`).
- **Ask AI** (off until you turn it on): type what to change and compare before and after. Nothing changes until you accept.
- **SVG code**: see and edit the source next to the drawing (Ctrl+Shift+X). Both sides follow each other and share one undo. A half-typed tag never loses the drawing.
- **Motion**: spin, fade, move, bounce or draw the line, with time and number of rounds, and a Play button. The SVG moves when opened in a browser. Exported PNG and WebP are still pictures.
- **Layers**, light and dark theme, Thai and English.

## Your file stays yours

- Parts Laisen does not know (Inkscape data, metadata, comments, animations, scripts) are kept when you save.
- Moving a rectangle changes its `x` and `y`, and every other character of the file stays as it was. Path commands keep their form.
- Motion adds one tag inside the shape. Taking it off leaves the file as before.
- Opened files are treated as untrusted: scripts never run and nothing they link to is loaded.
- A save replaces the file in one step, and warns if another program changed it meanwhile.

## Opening .svg files with a double-click

- **Windows**: menu > "Open .svg files with Laisen" > "Add Laisen". It then appears under "Open with" in File Explorer. Windows lets only you choose the default program, so the app shows the last step. It writes to the registry of your user account only, and "Remove Laisen" takes it out again. If you move the `.exe`, Laisen asks to update the path the next time you open it.
- **Linux**: the `.deb` adds Laisen to "Open with". The same menu item makes it the default.

## AI and your privacy

Laisen does not use the network unless you use the AI feature. It works through [OpenRouter](https://openrouter.ai) with your own key and credit, and you pick the model.

- When you press Send, the drawing (or only the selection), its text and your instruction leave your machine, for OpenRouter and the provider of the model. With models that accept images, a picture of it goes too, so photos placed in the drawing can be seen in that picture. Scripts, comments and other programs' data are left out.
- "Only use providers that do not collect data for training" is on by default.
- The key is kept in your user settings folder: encrypted for your account on Windows, in a file only you can read on Linux. It is never written to an SVG file. "Turn AI off and delete the key" removes it.
- An answer is handled like an untrusted file: only known shapes and colors are used; scripts and links are dropped. One undo takes it all back.

## Install

Get the files from [Releases](https://github.com/goragodwiriya/laisen/releases).

- **Windows 10/11 (x64)**: run `Laisen-windows-x64.exe`, no installation. It uses WebView2, which is part of Windows 11 and updated Windows 10. The file is not code-signed, so SmartScreen may ask first.
- **Linux (amd64; Ubuntu 22.04+, Debian 12+, Mint 21+)**: `sudo apt install ./laisen_amd64.deb`

## Limits

- Text on a path, vertical text and right-to-left text cannot be turned into outlines. Underlines are not converted. If a font is missing on the machine, Laisen says so and shows another one; outlines then use that one too.
- Only Laisen's own motion is played. Other animations are kept in the file but not played. Images linked from outside the file are not shown or exported.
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
