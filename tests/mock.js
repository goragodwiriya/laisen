// จำลองฝั่ง Go สำหรับทดสอบหน้าจอในเบราว์เซอร์ล้วน
window.LAISEN_TEST = true;
window.mock = {files: {}, saved: {}, exported: null, clip: '', next: null, dirty: false, quit: false, events: {}};
const later = v => Promise.resolve(v);
window.go = {main: {App: {
  Startup: () => later({file: '', settings: new URLSearchParams(location.search).get('set') || '{"lang":"th","theme":"light"}', lang: 'th', version: 'test'}),
  Read: async p => { if (!(p in mock.files)) throw 'not-found'; return {path: p, name: p.split('/').pop(), text: mock.files[p], mtime: mock.mtime || 1}; },
  Save: async (p, text, m) => { if (m && mock.mtime && m !== mock.mtime) throw 'changed'; mock.saved[p] = text; mock.mtime = (mock.mtime || 1) + 1; return {path: p, name: p.split('/').pop(), mtime: mock.mtime}; },
  OpenDialog: () => later(mock.next), SaveDialog: () => later(mock.next), ImageDialog: () => later(mock.next), ExportDialog: () => later(mock.next),
  ReadImage: () => later(mock.image), Export: async (p, f, b) => { mock.exported = {p, f, b}; return atob(b).length; }, Estimate: async (f, b) => atob(b).length,
  SaveSettings: s => { mock.settings = s; return later(); }, SetDirty: d => { mock.dirty = d; return later(); }, Fonts: () => later(['Loma', 'Sarabun', 'Unifont']),
}}};
window.runtime = {WindowSetTitle: s => { document.title = s; }, EventsOn: (n, f) => { mock.events[n] = f; }, OnFileDrop: f => { mock.drop = f; }, Quit: () => { mock.quit = true; },
  ClipboardGetText: () => later(mock.clip), ClipboardSetText: s => { mock.clip = s; return later(true); }};
window.onerror = (m, f, l, c, e) => { (window.errors = window.errors || []).push(`${m} ${f}:${l} ${e && e.stack || ''}`); };
window.onunhandledrejection = e => { (window.errors = window.errors || []).push('promise ' + (e.reason && e.reason.stack || e.reason)); };
