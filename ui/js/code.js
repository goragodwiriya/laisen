// หน้าโค้ด: ดูและแก้ข้อความ SVG ข้างรูป แก้ฝั่งไหนอีกฝั่งตาม ใช้ประวัติย้อนกลับชุดเดียวกัน
import {h, icon, iconBtn, toast} from './ui.js';
import {SvgError, isGraphic} from './doc.js';
import {bytes} from './exporter.js';
import {t} from './i18n.js';

const base = new URL('../vendor/codemirror/', import.meta.url).href;
let loading = null;
const load = () => loading ||= ['codemirror.js', 'dialog.js', 'searchcursor.js', 'search.js', 'xml.js'].reduce((p, f) => p.then(() => new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = base + f; s.onload = ok; s.onerror = () => no(new Error(f)); document.head.append(s);
})), Promise.resolve()).catch(e => { loading = null; throw e; });

export class CodeView {
  constructor(app, host) { this.app = app; this.host = host; this.on = false; this.bad = false; this.text = ''; this.spans = new Map(); this.quiet = false; }
  get doc() { return this.app.doc; }

  async open() {
    if (this.on || !this.doc) return;
    try { await load(); } catch { toast(t('เปิดหน้าโค้ดไม่ได้'), 'error'); return; }
    if (!this.doc) return;
    this.on = true; this.layout(); this.refresh(true); this.reveal(); this.cm.focus();
  }
  close() { if (!this.on) return; this.on = false; this.bad = false; clearTimeout(this.timer); this.host.hidden = true; this.cm = null; this.host.replaceChildren(); this.lock(); }
  /** สร้างหน้าใหม่ (เปิดครั้งแรกหรือเปลี่ยนภาษา) */
  layout() {
    const pane = h('div', {class: 'code-body'}), split = h('div', {class: 'code-split', role: 'separator', 'aria-label': t('ปรับความกว้าง')});
    this.host.hidden = false; this.host.style.width = (this.app.set.codeWidth || 440) + 'px';
    this.info = h('p', {class: 'code-err', hidden: true});
    this.host.replaceChildren(split, h('div', {class: 'code-head'}, h('h3', {class: 'grow'}, t('โค้ด SVG')), iconBtn('search', t('ค้นหาในโค้ด') + ' (Ctrl+F)', () => { this.cm.focus(); this.cm.execCommand('findPersistent' in CodeMirror.commands ? 'findPersistent' : 'find'); }), iconBtn('x', t('ปิดหน้าโค้ด'), () => this.app.run('code'))), pane, this.info);
    split.addEventListener('pointerdown', e => {
      const x = e.clientX, w = this.host.offsetWidth; split.setPointerCapture(e.pointerId);
      const move = m => { const n = Math.round(Math.min(Math.max(260, w + x - m.clientX), Math.max(260, innerWidth - 620))); this.host.style.width = n + 'px'; this.app.set.codeWidth = n; };
      const up = () => { split.removeEventListener('pointermove', move); this.cm && this.cm.refresh(); this.app.saveSettings(); };
      split.addEventListener('pointermove', move); split.addEventListener('pointerup', up, {once: true}); split.addEventListener('pointercancel', up, {once: true});
    });
    const undo = () => { if (this.bad || this.timer) this.cm.undo(); else this.app.run('undo'); }, redo = () => { if (this.bad || this.timer) this.cm.redo(); else this.app.run('redo'); };
    this.cm = CodeMirror(pane, {mode: 'xml', lineNumbers: true, lineWrapping: true, indentUnit: 2, tabSize: 2, undoDepth: 400, dragDrop: false, inputStyle: 'textarea',
      phrases: {'Search:': t('ค้นหา'), '(Use /re/ syntax for regexp search)': '', 'With:': t('แทนด้วย'), 'Replace?': t('แทนที่ไหม'), 'Yes': t('ใช่'), 'No': t('ข้าม'), 'All': t('ทั้งหมด'), 'Stop': t('หยุด'), 'Replace all:': t('แทนที่ทั้งหมด'), 'Replace:': t('แทนที่'), 'Replace with:': t('แทนด้วย')},
      extraKeys: {'Ctrl-Z': undo, 'Shift-Ctrl-Z': redo, 'Ctrl-Y': redo, 'Ctrl-U': false, 'Ctrl-D': false, 'Alt-U': false, Esc: () => { this.cm.getInputField().blur(); }, 'Ctrl-F': 'findPersistent', 'Ctrl-G': 'findNext', 'Ctrl-H': 'replace', Tab: cm => cm.execCommand('insertSoftTab')}});
    this.cm.getInputField().setAttribute('aria-label', t('โค้ด SVG'));
    this.cm.on('change', (_, c) => { if (this.quiet || c.origin === 'sync') return; if (c.text.some(l => l.length > 300)) this.cm.operation(() => this.fold()); clearTimeout(this.timer); this.timer = setTimeout(() => this.apply(), Math.min(1500, 350 + this.text.length / 4000)); });
    this.cm.on('cursorActivity', () => { if (this.quiet || !this.cm.hasFocus()) return; clearTimeout(this.pickT); this.pickT = setTimeout(() => this.pick(), 150); });
  }

  // ---------------------------------------------------------- โค้ด -> รูป
  /** ใช้สิ่งที่พิมพ์ คืน true ถ้ารูปตรงกับโค้ดแล้ว */
  apply() {
    clearTimeout(this.timer); this.timer = 0;
    if (!this.on || !this.cm) return true;
    const text = this.cm.getValue(), {app, doc} = this;
    if (text === this.text) { this.good(); return true; }
    if (app.tools.drag) app.tools.cancel();
    app.tools.pen = null; if (app.tools.name === 'node') app.tools.set('select');
    try { this.typed = text; doc.setSource(this.crlf ? text.replace(/\n/g, '\r\n') : text); } catch (e) { this.typed = null; this.fail(e); return false; }
    this.typed = null; this.good(); this.refresh();
    return true;
  }
  /** ถ้ามีที่พิมพ์ค้าง ใช้ก่อน */
  settle() { return !this.on || (this.timer ? this.apply() : !this.bad); }
  fail(e) {
    const m = e instanceof SvgError ? e.message : '', n = m.startsWith('xml:') ? parseInt(m.slice(4), 10) : 0;
    if (!m) console.warn(e);
    const why = n ? t('บรรทัด {n} ยังไม่ถูกต้อง', {n}) : m === 'xml:?' ? t('โค้ดยังไม่ถูกต้อง') : {notsvg: t('แท็กแรกต้องเป็น <svg>'), root: t('เปลี่ยนชื่อแท็กแรกไม่ได้'), 'nested-entities': t('โค้ดนี้มีโครงสร้างที่ไม่ปลอดภัย จึงไม่ใช้')}[m] || t('ใช้โค้ดนี้ไม่ได้');
    this.mark(n); this.bad = true;
    this.info.hidden = false; this.info.replaceChildren(icon('triangle-alert', 16), h('span', {class: 'grow'}, why + ' · ' + t('รูปที่เห็นคือแบบล่าสุดที่ถูกต้อง')),
      n ? h('button', {type: 'button', class: 'btn small', onclick: () => { this.cm.focus(); this.cm.setCursor(Math.min(n, this.cm.lineCount()) - 1, 0); }}, t('ไปที่บรรทัดนั้น')) : '',
      h('button', {type: 'button', class: 'btn small', onclick: () => this.discard()}, t('กลับไปแบบล่าสุด')));
    this.lock(); this.app.refresh();
  }
  good() { const was = this.bad; this.bad = false; this.mark(0); if (this.info) this.info.hidden = true; this.lock(); if (was) this.app.refresh(); }
  mark(n) { if (this.line) { this.cm.removeLineClass(this.line, 'background', 'code-badline'); this.line = null; } if (n && n <= this.cm.lineCount()) this.line = this.cm.addLineClass(n - 1, 'background', 'code-badline'); }
  /** โค้ดยังพิมพ์ไม่จบ: พักการแก้ในรูป ไม่ให้ของที่พิมพ์หาย */
  lock() { for (const id of ['panel', 'tools']) document.getElementById(id).inert = this.bad; }
  /** ทิ้งที่พิมพ์ค้าง */
  discard() { clearTimeout(this.timer); this.timer = 0; this.good(); this.refresh(true); this.app.refresh(); }

  // ---------------------------------------------------------- รูป -> โค้ด
  refresh(force = false) {
    if (!this.on || !this.cm || !this.doc || this.typed !== null && this.typed !== undefined || (!force && (this.bad || this.timer))) return;
    this.spans = new Map(); const raw = this.doc.serialize(this.spans); this.crlf = /\r\n/.test(raw); let text = raw;
    if (/\r/.test(raw)) {        // ในหน้าโค้ดใช้ \n อย่างเดียว ตำแหน่งจึงต้องเลื่อนตาม
      text = raw.replace(/\r\n?/g, '\n'); const cut = []; for (let i = raw.indexOf('\r\n'); i >= 0; i = raw.indexOf('\r\n', i + 2)) cut.push(i);
      const at = p => { let a = 0, b = cut.length; while (a < b) { const m = (a + b) >> 1; if (cut[m] < p) a = m + 1; else b = m; } return p - a; };
      for (const s of this.spans.values()) { s[0] = at(s[0]); s[1] = at(s[1]); }
    }
    const old = this.cm.getValue(); this.text = text;
    if (old !== text) {
      let a = 0, x = old.length, y = text.length; while (a < x && a < y && old[a] === text[a]) a++; while (x > a && y > a && old[x - 1] === text[y - 1]) { x--; y--; }
      this.quiet = true; const top = this.cm.getScrollInfo().top;
      this.cm.operation(() => { this.cm.replaceRange(text.slice(a, y), this.cm.posFromIndex(a), this.cm.posFromIndex(x), 'sync'); this.fold(); }); this.cm.scrollTo(null, top); this.quiet = false;
    }
    this.cm.clearHistory();
  }
  /** ข้อมูลยาวมาก (รูปที่ฝัง ฟอนต์ เส้นยาว) ย่อเป็นป้าย ไม่อย่างนั้นหน้าโค้ดช้า */
  fold() {
    const text = this.cm.getValue(); if (text.length < 300) return;
    for (const m of text.matchAll(/data:[^"')\s]{200,}|(?<==")[^"<]{4000,}(?=")|(?<=')[^'<]{4000,}(?=')/g)) {
      const from = this.cm.posFromIndex(m.index), to = this.cm.posFromIndex(m.index + m[0].length); if (this.cm.findMarks(from, to).some(x => x.collapsed)) continue;
      const data = m[0].startsWith('data:'); if (!data && this.loose === this.doc) continue; const chip = h('span', {class: 'code-chip', title: data ? t('ข้อมูลที่ฝังไว้ ย่อเพื่อให้อ่านง่าย') : t('คลิกเพื่อกางออก')}, `${m[0].slice(0, 22)}… ${bytes(m[0].length)}`);
      const mark = this.cm.markText(from, to, {replacedWith: chip, atomic: true}); if (!data) chip.onclick = () => { this.loose = this.doc; mark.clear(); };
    }
  }

  // ---------------------------------------------------------- ชิ้นที่เลือก <-> ตำแหน่งในโค้ด
  reveal() {
    if (!this.on || !this.cm || this.bad || this.timer || this.picking) return;
    if (this.sel) { this.sel.clear(); this.sel = null; }
    const el = this.app.sel[0], s = el && this.spans.get(el); if (!s) return;
    const a = this.cm.posFromIndex(s[0]), end = this.text.indexOf('>', s[0]), b = this.cm.posFromIndex(Math.min(s[1], s[0] + 6000, end < 0 ? s[1] : Math.max(end + 1, s[1] - s[0] < 6000 ? s[1] : 0)));
    this.sel = this.cm.markText(a, b, {className: 'code-sel'}); if (!this.cm.hasFocus()) this.cm.scrollIntoView({from: a, to: {line: a.line + 3, ch: 0}}, 60);
  }
  pick() {
    if (!this.on || !this.cm || this.bad || this.timer || this.cm.getValue() !== this.text) return;
    const i = this.cm.indexFromPos(this.cm.getCursor()); let best = null, size = Infinity;
    for (const [el, [a, b]] of this.spans) if (a <= i && i <= b && b - a < size && isGraphic(el) && el !== this.doc.root && el.localName !== 'svg') { best = el; size = b - a; }
    if (!best || best.closest('defs,symbol,clipPath,mask,pattern,marker') || (this.app.sel.length === 1 && this.app.sel[0] === best)) return;
    if (this.app.tools.name !== 'select') this.app.tools.set('select');
    this.app.scope = best.parentNode; this.app.select([best]);
  }
}
