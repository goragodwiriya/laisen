# เปิดไฟล์ .svg จาก File Explorer บน Windows จริง: เมนู "เปิดด้วย" เห็น Laisen และเปิดไฟล์ชื่อไทยที่มีช่องว่างได้
$ErrorActionPreference = 'Stop'
function Test($name) { go test -count=1 -v -tags nodynamic -run "^$name$" . ; if ($LASTEXITCODE) { throw "$name ไม่ผ่าน" } }
$dir = Join-Path $env:TEMP 'โปรแกรม ทดสอบ'; New-Item -ItemType Directory -Force $dir | Out-Null
$exe = Join-Path $dir 'Laisen.exe'; Copy-Item (Get-ChildItem dist/*.exe | Select-Object -First 1).FullName $exe
$svg = Join-Path $dir 'รูป ของฉัน.svg'; Copy-Item tests/fixtures/complex.svg $svg
$env:LAISEN_ASSOC_EXE = $exe
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
[ComImport, Guid("F04061AC-1659-4a3f-A954-775AA57FC083"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IAssocHandler { void GetName([MarshalAs(UnmanagedType.LPWStr)] out string n); void GetUIName([MarshalAs(UnmanagedType.LPWStr)] out string n); }
[ComImport, Guid("973810ae-9599-4b88-9e4d-6ee98c9552da"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IEnumAssocHandlers { [PreserveSig] int Next(uint c, [MarshalAs(UnmanagedType.Interface)] out IAssocHandler h, out uint got); }
public static class Shell {
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void SHAssocEnumHandlers(string ext, int filter, out IEnumAssocHandlers e);
  public static string[] OpenWith(string ext) { IEnumAssocHandlers e; SHAssocEnumHandlers(ext, 0, out e); var l = new List<string>(); IAssocHandler h; uint n; while (e.Next(1, out h, out n) == 0 && n == 1) { string a, b; h.GetUIName(out a); h.GetName(out b); l.Add(a + " | " + b); } return l.ToArray(); }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct INFO { public int cb; public uint mask; public IntPtr hwnd; public string verb, file, args, dir; public int show; public IntPtr inst, idl; public string cls; public IntPtr key; public uint hot; public IntPtr icon, proc; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool ShellExecuteExW(ref INFO i);
  [DllImport("kernel32.dll")] static extern int GetProcessId(IntPtr h);
  public static int Open(string file, string cls) { var i = new INFO { mask = 0x40u | (cls == null ? 0u : 1u), file = file, cls = cls, show = 1 }; i.cb = Marshal.SizeOf(typeof(INFO)); if (!ShellExecuteExW(ref i)) throw new System.ComponentModel.Win32Exception(); return i.proc == IntPtr.Zero ? 0 : GetProcessId(i.proc); }
}
'@
function Opens($cls) {
  [void][Shell]::Open($svg, $cls)
  foreach ($i in 1..40) { Start-Sleep 1; $p = Get-Process Laisen -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like 'รูป ของฉัน.svg*' }; if ($p) { "เปิดแล้ว: $($p.MainWindowTitle)"; Stop-Process $p; Start-Sleep 2; return } }
  throw 'หน้าต่างไม่แสดงไฟล์'
}
if ([Shell]::OpenWith('.svg') -match 'Laisen') { throw 'มี Laisen อยู่ก่อนเพิ่ม' }
Test TestAssocAdd
$list = [Shell]::OpenWith('.svg'); $list; if (-not ($list -match 'Laisen')) { throw 'เมนู "เปิดด้วย" ไม่มี Laisen' }
Opens 'Laisen.svg'
$ext = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\FileExts\.svg\UserChoice' -ErrorAction SilentlyContinue).ProgId; "ตัวเลือกของผู้ใช้: '$ext'"
Move-Item $exe (Join-Path $dir 'ย้ายแล้ว.exe'); Test TestAssocMoved
Test TestAssocRemove
if ([Shell]::OpenWith('.svg') -match 'Laisen') { throw 'เอาออกแล้วยังอยู่ในเมนู' }
