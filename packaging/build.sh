#!/usr/bin/env bash
# สร้างไฟล์สำหรับแจกใน dist/: build.sh linux | windows
set -euo pipefail
cd "$(dirname "$0")/.."
V=$(sed -n 's/^var version = "\(.*\)"/\1/p' main.go)
mkdir -p dist
case "${1:-}" in
linux)
  go build -trimpath -tags desktop,production,webkit2_41,nodynamic -ldflags "-s -w" -o dist/laisen .
  T=$(mktemp -d); trap 'rm -rf -- "$T"' EXIT; chmod 755 "$T"
  install -Dm755 dist/laisen "$T/usr/bin/laisen"
  install -Dm644 packaging/laisen.desktop "$T/usr/share/applications/laisen.desktop"
  install -Dm644 ui/icon.svg "$T/usr/share/icons/hicolor/scalable/apps/laisen.svg"
  install -Dm644 ui/icon.png "$T/usr/share/icons/hicolor/256x256/apps/laisen.png"
  install -Dm644 LICENSE "$T/usr/share/doc/laisen/copyright"
  cat THIRD_PARTY.md > "$T/usr/share/doc/laisen/THIRD_PARTY.md"
  mkdir -p "$T/DEBIAN"
  cat > "$T/DEBIAN/control" <<C
Package: laisen
Version: $V
Architecture: amd64
Maintainer: goragodwiriya <goragodwiriya@users.noreply.github.com>
Section: graphics
Priority: optional
Installed-Size: $(du -sk "$T/usr" | cut -f1)
Depends: libc6 (>= 2.34), libgtk-3-0 | libgtk-3-0t64, libwebkit2gtk-4.1-0, fontconfig, xdg-utils
Description: Easy SVG editor
 Edit SVG files without damaging the parts it does not know,
 and export PNG or WebP. Thai and English interface.
C
  dpkg-deb --root-owner-group --build "$T" "dist/laisen_${V}_amd64.deb" ;;
windows)
  # ไม่ใช้ CGO จึงสร้างจาก Linux ได้ wails ใส่ไอคอนและข้อมูลรุ่นให้
  sed -i "s/\"productVersion\": \".*\"/\"productVersion\": \"$V\"/" wails.json
  "${WAILS:-wails}" build -clean -platform windows/amd64 -tags nodynamic -skipbindings -s -trimpath -o Laisen.exe
  cp build/bin/Laisen.exe "dist/Laisen-$V-windows-x64.exe" ;;
*) echo "ใช้: $0 linux|windows" >&2; exit 2 ;;
esac
ls -l dist
