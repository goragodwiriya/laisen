# favicon.ico ที่สร้างต้องเปิดได้ด้วยตัวอ่านของ Windows ครบทุกขนาด
$ErrorActionPreference = 'Stop'
$ico = Join-Path $env:TEMP 'laisen-favicon.ico'; $env:LAISEN_ICO_OUT = $ico
go test -count=1 -tags nodynamic -run '^TestFavicon$' .; if ($LASTEXITCODE) { throw 'TestFavicon ไม่ผ่าน' }
Add-Type -AssemblyName System.Drawing
foreach ($n in 16, 32, 48) {
  $i = [System.Drawing.Icon]::new($ico, $n, $n); $b = $i.ToBitmap(); $p = $b.GetPixel(0, $n - 1)
  if ($i.Width -ne $n -or $p.R -ne 200 -or $p.G -ne 100 -or $p.B -ne 50 -or $b.GetPixel(5, 5).A -ne 0) { throw "ขนาด $n ผิด: $($i.Width) $p" }
  "ico $n ถูกต้อง"
}
