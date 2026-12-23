# เปิดโปรแกรมที่สร้างแล้วบน Windows จริง รอให้หน้าต่างแสดงไฟล์ แล้วถ่ายภาพหน้าจอ
$ErrorActionPreference = 'Stop'
$exe = (Get-ChildItem dist/*.exe | Select-Object -First 1).FullName
$svg = Join-Path $env:TEMP 'smoke.svg'; Copy-Item tests/fixtures/complex.svg $svg
$p = Start-Process $exe -ArgumentList "`"$svg`"" -PassThru
$ok = $false
foreach ($i in 1..40) { Start-Sleep 1; $p.Refresh(); if ($p.HasExited) { throw "ปิดตัวเอง รหัส $($p.ExitCode)" }; if ($p.MainWindowTitle -like 'smoke.svg*') { $ok = $true; break } }
Start-Sleep 3
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [Windows.Forms.SystemInformation]::VirtualScreen
$bmp = New-Object Drawing.Bitmap $b.Width, $b.Height
[Drawing.Graphics]::FromImage($bmp).CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size)
$bmp.Save((Join-Path (Resolve-Path dist) 'windows-screen.png'))
$title = $p.MainWindowTitle
Stop-Process $p
if (-not $ok) { throw "หน้าต่างไม่แสดงไฟล์: '$title'" }
"หน้าต่าง: $title"
