#!/usr/bin/env python3
"""ทดสอบหน้าจอ: run_ui.py webkit|chromium|edge  (webkit ใช้ python3-gi + WebKit2 4.1, chromium ใช้ PySide6 QtWebEngine)"""
import base64, http.server, json, os, subprocess, sys, tempfile, threading, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.stdout.reconfigure(encoding='utf-8')
engine, done, seen, box = sys.argv[1], threading.Event(), threading.Event(), {}


def helper():
    """Outline ของจริงจากฝั่ง Go ผ่านตัวทดสอบ TestServeHelper"""
    exe = str(Path(tempfile.mkdtemp()) / 'helper.exe')
    subprocess.run(['go', 'test', '-c', '-tags', 'webkit2_41,nodynamic', '-o', exe, '.'], cwd=ROOT, check=True)
    p = subprocess.Popen([exe, '-test.run', 'TestServeHelper', '-test.v', '-test.timeout', '600s'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, env={**os.environ, 'LAISEN_HELPER': '1'}, cwd=ROOT)
    for l in p.stdout:
        if b'PORT' in l: return p, int(l.split()[-1])
    raise SystemExit('ตัวช่วยไม่ทำงาน')


proc, port = helper()


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=str(ROOT / 'ui'), **k)
    def log_message(self, *a): pass
    def translate_path(self, p): return str(ROOT / p.split('?')[0].lstrip('/')) if p.startswith('/tests/') else super().translate_path(p)
    def end_headers(self): self.send_header('Cache-Control', 'no-store'); super().end_headers()
    def do_GET(self):
        seen.set()
        if self.path.split('?')[0] in ('/', '/index.html'):
            t = (ROOT / 'ui/index.html').read_text('utf-8').replace('<script src="vendor', '<script src="/tests/mock.js"></script>\n<script src="vendor', 1)
            if 'manual' not in self.path: t = t.replace('</head>', '<script type="module" src="/tests/ui_test.js"></script></head>')
            b = t.encode(); self.send_response(200); self.send_header('Content-Type', 'text/html; charset=utf-8'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
        else: super().do_GET()
    def do_POST(self):
        body = self.rfile.read(int(self.headers['Content-Length']))
        if self.path == '/outline':
            r = urllib.request.build_opener(urllib.request.ProxyHandler({})).open(f'http://127.0.0.1:{port}/', body).read()
            self.send_response(200); self.send_header('Content-Length', str(len(r))); self.end_headers(); self.wfile.write(r); return
        box['r'] = json.loads(body); self.send_response(204); self.end_headers(); done.set()


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H)
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f'http://127.0.0.1:{srv.server_port}/'
if engine == 'webkit':
    import gi
    gi.require_version('Gtk', '3.0'); gi.require_version('WebKit2', '4.1')
    from gi.repository import GLib, Gtk, WebKit2
    w = Gtk.Window(default_width=1320, default_height=840); v = WebKit2.WebView(); v.get_settings().set_enable_write_console_messages_to_stdout(True)
    w.add(v); w.show_all(); v.load_uri(url)
    GLib.timeout_add(100, lambda: (Gtk.main_quit() if done.is_set() else True)); GLib.timeout_add_seconds(180, Gtk.main_quit); Gtk.main()
elif engine == 'edge':
    exe = next(p for p in (Path(os.environ[k]) / 'Microsoft/Edge/Application/msedge.exe' for k in ('ProgramFiles(x86)', 'ProgramFiles')) if p.exists())
    # Edge บนเครื่อง CI ที่เพิ่งเปิดบางครั้งช้าหรือค้างก่อนโหลดหน้า ถ้ายังไม่ขอหน้าใน 45 วินาที เปิดใหม่ด้วยโปรไฟล์ใหม่
    for n in range(3):
        p = subprocess.Popen([str(exe), '--headless=new', '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-extensions', '--window-size=1320,840', f'--user-data-dir={tempfile.mkdtemp()}', url])
        if seen.wait(45): done.wait(180); p.terminate(); break
        print('Edge ยังไม่ขอหน้าเว็บ รอบ', n + 1); p.terminate()
else:
    os.environ.setdefault('QTWEBENGINE_CHROMIUM_FLAGS', '--no-sandbox --disable-gpu')
    from PySide6.QtCore import QTimer, QUrl
    from PySide6.QtWebEngineWidgets import QWebEngineView
    from PySide6.QtWidgets import QApplication
    app = QApplication(sys.argv[:1]); v = QWebEngineView(); v.resize(1320, 840); v.show(); v.load(QUrl(url))
    t = QTimer(); t.timeout.connect(lambda: done.is_set() and app.quit()); t.start(100); QTimer.singleShot(180000, app.quit); app.exec()
r = box.get('r'); proc.kill()
if not r: print(engine, 'ไม่ได้ผลภายในเวลา', '(โหลดหน้าแล้ว)' if seen.is_set() else '(เบราว์เซอร์ไม่ได้ขอหน้า)', flush=True); os._exit(2)
if r['png'] and len(sys.argv) > 2: Path(sys.argv[2]).write_bytes(base64.b64decode(r['png'].split(',')[1]))
bad = [x for x in r['out'] if not x[0]]
for x in bad: print('ไม่ผ่าน:', x[1], '|', x[2])
for x in r['out']:
    if x[1].startswith(('เวลา', 'ข้อมูล')): print(x[1])
print(f"{engine}: ผ่าน {len(r['out']) - len(bad)} จาก {len(r['out'])}")
sys.stdout.flush(); os._exit(1 if bad else 0)
