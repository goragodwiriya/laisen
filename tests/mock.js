// จำลองฝั่ง Go สำหรับทดสอบหน้าจอในเบราว์เซอร์ล้วน
window.LAISEN_TEST = true;
window.mock = {assoc: {os: 'windows', added: false, here: false, missing: false, default: false, path: ''}, ai: {enabled: false, hasKey: false, model: '', vision: false, noTrain: true}, models: [{id: 'a/one', name: 'One', in: 1, out: 2, vision: true, created: 5, effort: '', maxOut: 0}, {id: 'b/two', name: 'Two', in: 0, out: 0, vision: false, created: 9, effort: '', maxOut: 0}], files: {}, saved: {}, exported: null, clip: '', next: null, dirty: false, quit: false, events: {}};
const later = v => Promise.resolve(v);
window.go = {main: {App: {
  Startup: () => later({file: '', settings: new URLSearchParams(location.search).get('set') || '{"lang":"th","theme":"light"}', lang: 'th', version: 'test'}),
  Read: async p => { if (!(p in mock.files)) throw 'not-found'; return {path: p, name: p.split('/').pop(), text: mock.files[p], mtime: mock.mtime || 1}; },
  Save: async (p, text, m) => { if (m && mock.mtime && m !== mock.mtime) throw 'changed'; mock.saved[p] = text; mock.mtime = (mock.mtime || 1) + 1; return {path: p, name: p.split('/').pop(), mtime: mock.mtime}; },
  OpenDialog: () => later(mock.next), SaveDialog: () => later(mock.next), ImageDialog: () => later(mock.next), ExportDialog: () => later(mock.next),
  ReadImage: () => later(mock.image), Export: async (p, f, b) => { mock.exported = {p, f, b}; return atob(b).length; }, Estimate: async (f, b) => atob(b).length,
  Outline: async runs => { const r = await fetch('/outline', {method: 'POST', body: JSON.stringify(runs)}); const j = await r.json(); if (j.error) throw j.error; return j.out; },
  AIStatus: () => later({...mock.ai}), AIModels: async () => mock.models, AIEnable: async (key, m, no) => { if (!key && !mock.ai.hasKey) throw 'ai-key'; mock.ai = {enabled: true, hasKey: true, model: m.id, vision: m.vision, noTrain: no}; },
  AIForget: async () => { mock.ai = {enabled: false, hasKey: false, model: '', vision: false, noTrain: true}; }, AICancel: () => { mock.cancel && mock.cancel('ai-canceled'); return later(); }, AIKeyPage: () => later(),
  AIAsk: (sys, prompt, png) => { mock.asked = {sys, prompt, png}; return new Promise((ok, no) => { mock.cancel = no; const r = mock.reply; if (r === 'wait') return; setTimeout(() => typeof r === 'string' ? no(r) : ok({text: JSON.stringify(r), cost: 0.0042, model: 'x'}), 20); }); },
  FaviconDialog: () => later(mock.next), FaviconExisting: () => later(mock.icons ? ['favicon.ico'] : []), Favicon: async (dir, s) => { mock.icons = {dir, ...s}; return ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'site.webmanifest']; },
  Assoc: () => later({...mock.assoc}), AssocAdd: async () => { Object.assign(mock.assoc, {added: true, here: true, missing: false}); }, AssocRemove: async () => { Object.assign(mock.assoc, {added: false, here: false}); }, AssocSettings: async () => { mock.settingsOpened = true; },
  SaveSettings: s => { mock.settings = s; return later(); }, SetDirty: d => { mock.dirty = d; return later(); }, Fonts: () => later(['Loma', 'Sarabun', 'Unifont']),
}}};
window.runtime = {WindowSetTitle: s => { document.title = s; }, EventsOn: (n, f) => { mock.events[n] = f; }, OnFileDrop: f => { mock.drop = f; }, Quit: () => { mock.quit = true; },
  ClipboardGetText: () => later(mock.clip), ClipboardSetText: s => { mock.clip = s; return later(true); }};
window.onerror = (m, f, l, c, e) => { (window.errors = window.errors || []).push(`${m} ${f}:${l} ${e && e.stack || ''}`); };
window.onunhandledrejection = e => { (window.errors = window.errors || []).push('promise ' + (e.reason && e.reason.stack || e.reason)); };
