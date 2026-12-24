// ตัวโปรแกรม: เปิด/บันทึก คำสั่ง คีย์ลัด และเชื่อมส่วนต่าง ๆ เข้าด้วยกัน
import * as G from './geom.js';
import * as E from './edit.js';
import {SvgDoc, SvgError, SVG, SHAPES, graphicChildren, isContainer, getProp, documentColors, setHref, getHref} from './doc.js';
import {Stage} from './stage.js';
import {Tools} from './tools.js';
import {Panel, typeName} from './panel.js';
import {exportDialog, areas} from './exporter.js';
import {faviconDialog} from './favicon.js';
import {h, icon, iconBtn, toast, menu, popover, closePop, dialog, dialogOpen, ask, numField, chips} from './ui.js';
import {traceDialog, traceSvg, loadImage} from './tracer.js';
import {outlineText, OutlineError} from './outline.js';
import {aiDialog, aiSettings} from './ai.js';
import {CodeView} from './code.js';
import {follow, safeMotion, hasMotion} from './motion.js';
import {assocDialog, assocCheck} from './assoc.js';
import {go, rt} from './bridge.js';
import {getDecl, setDecl} from './color.js';
import {t, setLang, getLang} from './i18n.js';

const $ = id => document.getElementById(id);
const DEFAULTS = {theme: 'system', lang: '', recent: [], snap: true, lockRatio: true, scaleStroke: true, fill: '#2563eb', stroke: 'none', lastStroke: '#1c2230', bg: 'white', export: {}};
const TOOLS = [['select', 'mouse-pointer-2', 'เลือก', 'V'], ['node', 'spline', 'แก้จุด', 'N'], ['pen', 'pen-tool', 'ปากกา', 'P'], ['rect', 'square', 'สี่เหลี่ยม', 'R'],
  ['ellipse', 'circle', 'วงรี', 'E'], ['line', 'slash', 'เส้นตรง', 'L'], ['text', 'type', 'ข้อความ', 'T']];

class App {
  constructor() { this.doc = null; this.sel = []; this.scope = null; this.set = {...DEFAULTS}; this.fonts = []; this.file = null; this.busy = false; }

  async start() {
    const s = await go.Startup();
    try { this.set = {...DEFAULTS, ...JSON.parse(s.settings || '{}')}; } catch { /* ใช้ค่าเริ่มต้น */ }
    this.version = s.version;
    setLang(this.set.lang || s.lang);
    this.theme();
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => this.theme());
    this.stage = new Stage($('stage')); this.tools = new Tools(this); this.panel = new Panel(this, $('panel')); this.code = new CodeView(this, $('code'));
    this.layout();
    // กดนอกหน้าโค้ด: ใช้โค้ดที่พิมพ์ค้างก่อน ถ้ายังไม่ถูกต้อง พักการแก้ในรูปไว้ และหยุดเล่นการเคลื่อนไหวก่อนแก้
    addEventListener('pointerdown', e => {
      const at = id => $(id).contains(e.target); if (at('stage') && !e.target.closest('.playbtn')) this.stopPlay();
      if (dialogOpen() || at('code') || !(at('stage') || at('panel') || at('tools'))) return;
      if (!this.code.settle() && e.button === 0) { e.preventDefault(); e.stopPropagation(); this.code.info.animate([{opacity: 0.3}, {opacity: 1}], 300); }
    }, true);
    addEventListener('keydown', e => this.key(e));
    addEventListener('keyup', e => { if (e.code === 'Space') { this.tools.space = false; this.stage.pad.classList.remove('grab'); } });
    addEventListener('blur', () => { this.tools.space = false; this.stage.pad.classList.remove('grab'); });
    addEventListener('paste', e => this.pasteImage(e));
    addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => e.preventDefault());
    rt.EventsOn('close-request', () => this.quit());
    rt.OnFileDrop((x, y, paths) => this.dropped(paths), false);
    go.Fonts().then(f => { this.fonts = f || []; if (this.sel.length) this.panel.refresh(); });
    this.os = s.os;
    if (s.file) await this.openPath(s.file);
    if (!this.doc) this.welcome();
    assocCheck(this);
    document.body.classList.add('ready');
  }
  theme() {
    const dark = this.set.theme === 'dark' || (this.set.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }
  saveSettings() { clearTimeout(this.setT); this.setT = setTimeout(() => go.SaveSettings(JSON.stringify(this.set)), 200); }

  // ---------------------------------------------------------- โครงหน้าจอ
  layout() {
    const bar = (id, ic, label, key) => { const b = iconBtn(ic, t(label) + (key ? ` (${key})` : ''), () => this.run(id)); b.dataset.cmd = id; return b; };
    const sep = () => h('span', {class: 'sep'});
    $('header').replaceChildren(
      h('img', {src: 'icon.svg', alt: '', class: 'logo'}), h('div', {class: 'file'}, h('b', {id: 'fname'}), h('small', {id: 'fpath'})),
      h('div', {class: 'actions'}, bar('undo', 'undo-2', 'ย้อน', 'Ctrl+Z'), bar('redo', 'redo-2', 'ทำซ้ำ', 'Ctrl+Shift+Z'), sep(),
        bar('duplicate', 'copy', 'ทำสำเนา', 'Ctrl+D'), bar('delete', 'trash-2', 'ลบ', 'Delete'), bar('group', 'group', 'รวมกลุ่ม', 'Ctrl+G'), bar('ungroup', 'ungroup', 'แยกกลุ่ม', 'Ctrl+Shift+G'), sep(),
        bar('flipx', 'flip-horizontal-2', 'กลับซ้ายขวา'), bar('flipy', 'flip-vertical-2', 'กลับบนล่าง'), bar('rot', 'rotate-cw', 'หมุน 90°'), sep(),
        bar('unite', 'squares-unite', 'รวมรูปทรง', 'Ctrl+U'), bar('subtract', 'squares-subtract', 'เจาะรูปล่างด้วยรูปบน', 'Ctrl+J'), bar('intersect', 'squares-intersect', 'เก็บเฉพาะส่วนที่ซ้อนกัน', 'Ctrl+K')),
      h('div', {class: 'main-btns'}, h('button', {type: 'button', class: 'btn', title: t('เปิด') + ' (Ctrl+O)', onclick: () => this.run('open')}, icon('folder-open', 18), t('เปิด')),
        h('button', {type: 'button', class: 'btn', 'data-cmd': 'ai', title: t('ให้ AI ช่วยแก้รูป'), onclick: () => this.run('ai')}, icon('sparkles', 18), 'AI'),
        h('button', {type: 'button', class: 'btn', 'data-cmd': 'code', title: t('ดูและแก้โค้ด SVG') + ' (Ctrl+Shift+X)', onclick: () => this.run('code')}, icon('code-xml', 18), t('โค้ด')),
        h('button', {type: 'button', class: 'btn', 'data-cmd': 'save', title: t('บันทึก') + ' (Ctrl+S)', onclick: () => this.run('save')}, icon('save', 18), t('บันทึก')),
        h('button', {type: 'button', class: 'btn primary', 'data-cmd': 'export', onclick: () => this.run('export')}, icon('image-down', 18), t('ส่งออก')),
        iconBtn('ellipsis', t('เมนู'), e => this.mainMenu(e.currentTarget))));
    $('tools').replaceChildren(...TOOLS.map(([id, ic, label, key]) => { const b = iconBtn(ic, `${t(label)} (${key})`, () => { if (this.doc) this.tools.set(id); }); b.dataset.tool = id; return b; }),
      h('span', {class: 'hsep'}), iconBtn('image-plus', t('แทรกรูปภาพ'), () => this.run('image')));
    $('status').replaceChildren(h('span', {id: 'sinfo'}), h('span', {class: 'grow'}),
      h('button', {type: 'button', class: 'link', id: 'bgbtn', title: t('พื้นหลังของจอ ไม่เกี่ยวกับไฟล์'), onclick: () => { const o = ['white', 'checker', 'dark']; this.set.bg = o[(o.indexOf(this.set.bg) + 1) % 3]; this.saveSettings(); this.onview(); }}),
      h('button', {type: 'button', class: 'link', id: 'snapbtn', onclick: () => { this.set.snap = !this.set.snap; this.saveSettings(); this.onview(); }}),
      iconBtn('zoom-out', t('ซูมออก') + ' (Ctrl+-)', () => this.run('zoomout')), h('button', {type: 'button', class: 'link zoom', id: 'zoom', title: t('ขนาดจริง') + ' (Ctrl+1)', onclick: () => this.run('zoom1')}),
      iconBtn('zoom-in', t('ซูมเข้า') + ' (Ctrl+=)', () => this.run('zoomin')), iconBtn('maximize', t('พอดีจอ') + ' (Ctrl+0)', () => this.run('fit')));
    if (this.playBtn) this.playBtn.remove();
    this.playBtn = h('button', {type: 'button', class: 'btn playbtn', hidden: true, onclick: () => this.stopPlay() || this.play()}); $('stage').append(this.playBtn);
    if (this.code && this.code.on) { this.code.settle(); if (!this.code.bad) { this.code.layout(); this.code.refresh(true); } }
    this.refresh(); this.onview();
  }
  // ---------------------------------------------------------- เล่นการเคลื่อนไหว
  play() { if (!this.doc || !hasMotion(this.doc)) { this.stopPlay(); return; } this.stage.play(safeMotion); this.playState(); }
  stopPlay() { const was = this.stage.stop(); if (was) this.playState(); return was; }
  playState() {
    const on = !!this.stage.player; this.playBtn.hidden = !(on || (this.doc && hasMotion(this.doc))); this.playBtn.replaceChildren(icon(on ? 'circle-stop' : 'play', 18), on ? t('หยุด') : t('เล่น'));
  }
  mainMenu(a) {
    const th = this.set.theme, setTheme = v => { this.set.theme = v; this.theme(); this.saveSettings(); };
    menu(a, [{icon: 'file-plus-2', label: t('ไฟล์ใหม่'), key: 'Ctrl+N', run: () => this.run('new')}, {icon: 'save', label: t('บันทึกเป็น…'), key: 'Ctrl+Shift+S', disabled: !this.doc, run: () => this.run('saveas')},
      {icon: 'image-plus', label: t('แทรกรูปภาพ…'), disabled: !this.doc, run: () => this.run('image')},
      {icon: 'image-up', label: t('แปลงรูปเป็น SVG…'), run: () => this.run('trace')}, {icon: 'type-outline', label: t('แปลงข้อความทั้งหมดเป็นเส้น'), disabled: !this.texts().length, run: () => this.run('outlineall')},
      {icon: 'app-window', label: t('สร้าง favicon สำหรับเว็บ…'), disabled: !this.doc, run: () => this.run('favicon')},
      {icon: 'code-xml', label: t('ดูและแก้โค้ด SVG'), key: 'Ctrl+Shift+X', disabled: !this.doc, on: this.code.on, run: () => this.run('code')},
      {icon: 'sparkles', label: t('ตั้งค่า AI…'), run: () => aiSettings(this)}, {icon: 'file-input', label: t('เปิดไฟล์ .svg ด้วย Laisen…'), run: () => assocDialog(this)}, '-',
      {icon: 'sun', label: t('ธีมสว่าง'), on: th === 'light', run: () => setTheme('light')}, {icon: 'moon', label: t('ธีมมืด'), on: th === 'dark', run: () => setTheme('dark')}, {icon: 'monitor', label: t('ธีมตามระบบ'), on: th === 'system', run: () => setTheme('system')}, '-',
      {icon: 'languages', label: getLang() === 'th' ? 'English' : 'ภาษาไทย', run: () => { this.set.lang = getLang() === 'th' ? 'en' : 'th'; setLang(this.set.lang); this.saveSettings(); this.layout(); if (!this.doc) this.welcome(); }},
      {icon: 'keyboard', label: t('คีย์ลัด'), key: 'F1', run: () => this.run('help')}, {icon: 'info', label: t('เกี่ยวกับ'), run: () => this.about()}]);
  }
  contextMenu(x, y) {
    const a = h('span'); a.getBoundingClientRect = () => ({left: x, right: x, top: y, bottom: y - 6, width: 0, height: 0});
    const one = this.sel.length === 1 ? this.sel[0] : null, I = (id, ic, label, key, disabled) => ({icon: ic, label: t(label), key, disabled, run: () => this.run(id)});
    menu(a, [I('cut', 'scissors', 'ตัด', 'Ctrl+X'), I('copy', 'copy', 'คัดลอก', 'Ctrl+C'), I('paste', 'file-plus-2', 'วาง', 'Ctrl+V'), I('duplicate', 'copy', 'ทำสำเนา', 'Ctrl+D'), '-',
      I('front', 'bring-to-front', 'หน้าสุด', 'Ctrl+Shift+]'), I('back', 'send-to-back', 'หลังสุด', 'Ctrl+Shift+['), '-',
      I('group', 'group', 'รวมกลุ่ม', 'Ctrl+G'), I('ungroup', 'ungroup', 'แยกกลุ่ม', 'Ctrl+Shift+G', !this.sel.some(E.canUngroup)),
      ...(one && SHAPES.has(one.localName) ? [I('nodes', 'spline', 'แก้จุด', 'N')] : []),
      ...(this.texts(this.sel).length ? [I('outline', 'type-outline', 'แปลงเป็นเส้น')] : []), ...(one && one.localName === 'image' ? [I('traceimage', 'image-up', 'แปลงรูปนี้เป็นเส้น…')] : []), '-', I('export', 'image-down', 'ส่งออก…', 'Ctrl+E'), I('delete', 'trash-2', 'ลบ', 'Delete')]);
  }
  refresh() {
    const on = !!this.doc, n = this.sel.length, shapes = this.sel.length > 1 && this.sel.every(e => SHAPES.has(e.localName));
    const can = {undo: on && (this.doc.undoStack.length > 0), redo: on && this.doc.redoStack.length > 0, duplicate: n, delete: n, group: n > 0, ungroup: this.sel.some(E.canUngroup),
      flipx: n, flipy: n, rot: n, unite: shapes, subtract: shapes, intersect: shapes, save: on, export: on, ai: on, code: on};
    for (const [k, v] of Object.entries(can)) for (const b of document.querySelectorAll(`#header [data-cmd="${k}"]`)) b.disabled = !v;
    document.body.classList.toggle('empty', !on);
    const name = this.file ? this.file.name : t('ยังไม่ได้ตั้งชื่อ'), dirty = on && (this.doc.dirty || this.code.bad);
    $('fname').textContent = on ? (dirty ? '● ' : '') + name : 'Laisen'; $('fpath').textContent = on ? (this.file ? this.file.path : t('ยังไม่ได้บันทึก')) : t('โปรแกรมแก้ไข SVG');
    $('fpath').title = this.file ? this.file.path : '';
    rt.WindowSetTitle(on ? `${dirty ? '● ' : ''}${name} - Laisen` : 'Laisen');
    if (this.wasDirty !== dirty) { this.wasDirty = dirty; go.SetDirty(dirty); }
    if (on) this.panel.refresh();
    this.playState();
    for (const b of $('tools').querySelectorAll('[data-tool]')) b.classList.toggle('on', on && b.dataset.tool === this.tools.name);
  }
  onview() {
    if (!$('zoom')) return;
    $('zoom').textContent = this.doc ? Math.round(this.stage.z * 100) + '%' : '';
    $('bgbtn').textContent = {white: t('พื้นขาว'), checker: t('พื้นโปร่งใส'), dark: t('พื้นมืด')}[this.set.bg];
    $('snapbtn').textContent = this.set.snap ? t('จับแนว: เปิด') : t('จับแนว: ปิด');
    this.stage.page.className = 'page ' + this.set.bg;
    if (this.doc) { const {w, h: hh} = this.doc.size; $('sinfo').textContent = `${G.fmt(w, 2)} × ${G.fmt(hh, 2)} px` + (this.sel.length ? ' · ' + t('เลือก {n} ชิ้น', {n: this.sel.length}) : ''); }
  }
  onlive() { this.panel.onlive(); }
  ontool() { this.refresh(); }
  onnodes() { this.panel.refresh(); }

  // ---------------------------------------------------------- การเลือก
  homeScope() {
    let s = this.doc.root;
    for (let k = 0; k < 20; k++) { const c = graphicChildren(s); if (c.length === 1 && c[0].localName === 'g' && graphicChildren(c[0]).length > 1) s = c[0]; else break; }
    return s;
  }
  clean() {
    this.sel = this.sel.filter(e => this.doc.root.contains(e));
    if (!this.scope || !this.doc.root.contains(this.scope)) this.scope = this.homeScope();
  }
  select(els, quiet = false) {
    this.sel = [...els]; this.clean();
    if (this.tools.name === 'node') { const e = this.sel.length === 1 ? this.sel[0] : null; if (!this.tools.edit || this.tools.edit.el !== e) this.tools.edit = null; }
    if (quiet) return;
    this.refresh(); this.tools.draw(); this.onview(); this.code.reveal();
  }
  angle() {
    if (this.sel.length !== 1) return 0;
    const m = E.toRoot(this.doc, this.sel[0]); if (!m) return 0;
    const a = Math.atan2(m[1], m[0]) * 180 / Math.PI;
    return Math.round(a * 100) / 100 || 0;
  }
  visible(el) { return getProp(this.doc, el, 'display') !== 'none'; }
  toggleVisible(el) {
    const vis = this.visible(el), st = el.getAttribute('style');
    if (vis) { if (st && getDecl(st, 'display') !== null) el.setAttribute('style', setDecl(st, 'display', 'none')); else el.setAttribute('display', 'none'); this.sel = this.sel.filter(e => e !== el); }
    else {
      if (st && getDecl(st, 'display') !== null) { const n = setDecl(st, 'display', null); if (n) el.setAttribute('style', n); else el.removeAttribute('style'); }
      el.removeAttribute('display'); this.doc.flush();
      if (!this.visible(el)) el.setAttribute('style', setDecl(el.getAttribute('style'), 'display', 'inline'));
    }
    this.doc.commit();
  }
  label(el) {
    const own = [...el.attributes].find(a => a.localName === 'label'), id = el.getAttribute('id');
    if (own && own.value) return own.value;
    if (el.localName === 'text') return el.textContent.replace(/\s+/g, ' ').trim().slice(0, 40) || typeName(el);
    return id || typeName(el);
  }
  areas() { return areas(this); }
  colors() { return documentColors(this.doc).map(c => c.hex).filter(c => c[0] === '#'); }
  // ค่าเริ่มต้นของชิ้นใหม่
  strokeSize() { const m = Math.max(this.doc.size.box.width, this.doc.size.box.height); return m <= 64 ? m / 12 : Math.max(1, Math.round(m / 128)); }
  textSize() { const m = Math.min(this.doc.size.box.width, this.doc.size.box.height); return m <= 64 ? +(m / 4).toFixed(1) : Math.max(8, Math.round(m / 12)); }
  shapePaint() { return this.set.fill === 'none' && this.set.stroke === 'none' ? {fill: '#2563eb'} : {fill: this.set.fill, ...(this.set.stroke !== 'none' ? {stroke: this.set.stroke, 'stroke-width': this.strokeSize()} : {})}; }
  linePaint() { return {fill: 'none', stroke: this.set.lastStroke, 'stroke-width': this.strokeSize(), 'stroke-linecap': 'round', 'stroke-linejoin': 'round'}; }
  nudge() { const m = Math.max(this.doc.size.box.width, this.doc.size.box.height); return m > 128 ? 1 : m > 32 ? 0.5 : 0.25; }
  base() { return (this.file ? this.file.name : this.suggest || t('ภาพ')).replace(/\.svgz?$/i, ''); }
  focusText() { this.panel.tab = 'style'; this.panel.refresh(); const a = $('panel').querySelector('[data-k="text"]'); if (a) { a.focus(); a.select(); } }

  // ---------------------------------------------------------- ไฟล์
  welcome() {
    const w = $('welcome');
    w.replaceChildren(h('img', {src: 'icon.svg', alt: ''}), h('h1', {}, 'Laisen'), h('p', {class: 'muted'}, t('แก้ไขไฟล์ SVG ง่าย ๆ แล้วส่งออกเป็น PNG หรือ WebP')),
      h('div', {class: 'row center'}, h('button', {type: 'button', class: 'btn primary', onclick: () => this.run('open')}, icon('folder-open', 18), t('เปิดไฟล์ SVG')),
        h('button', {type: 'button', class: 'btn', onclick: () => this.run('new')}, icon('file-plus-2', 18), t('เริ่มวาดใหม่')),
        h('button', {type: 'button', class: 'btn', onclick: () => this.run('trace')}, icon('image-up', 18), t('แปลงรูปเป็น SVG'))),
      h('p', {class: 'muted'}, t('หรือลากไฟล์มาวางในหน้าต่างนี้')), h('button', {type: 'button', class: 'link', onclick: () => assocDialog(this)}, t('ให้เปิดไฟล์ .svg ด้วย Laisen')),
      this.set.recent.length ? h('div', {class: 'recent'}, h('h3', {}, t('ไฟล์ล่าสุด')), this.set.recent.slice(0, 6).map(p => h('button', {type: 'button', class: 'item', title: p, onclick: () => this.openPath(p)}, icon('image', 18), h('span', {class: 'grow'}, p.split(/[\\/]/).pop()), h('small', {}, p.replace(/[\\/][^\\/]*$/, ''))))) : '');
  }
  load(text, file) {
    let doc;
    try { doc = new SvgDoc(text); } catch (e) {
      const m = e instanceof SvgError ? e.message : '';
      toast(m === 'notsvg' ? t('ไฟล์นี้ไม่ใช่ SVG') : m.startsWith('xml:') ? t('ไฟล์เสีย อ่านไม่ได้ (บรรทัด {n})', {n: m.slice(4)}) : t('เปิดไฟล์ไม่ได้'), 'error');
      return false;
    }
    if (this.doc) this.doc.observer.disconnect();
    this.stopPlay(); if (this.code.on) { this.code.discard(); }
    this.doc = doc; this.file = file; this.suggest = ''; this.sel = []; this.panel.seenHome = false; this.panel.open = new WeakSet();
    document.body.classList.remove('empty');
    doc.onseal = quiet => follow(doc, quiet);
    doc.addEventListener('change', () => { this.stopPlay(); this.clean(); this.tools.refreshEdit(); this.refresh(); this.tools.draw(); this.onview(); this.code.refresh(); this.code.reveal(); });
    try { this.stage.load(doc); } catch (e) { this.doc = null; this.file = null; this.refresh(); this.welcome(); toast(t('ไฟล์นี้ซับซ้อนเกินไป เปิดไม่ได้'), 'error'); return false; }
    follow(doc, true); this.code.refresh(true);
    this.scope = this.homeScope(); this.tools.pen = null; this.tools.set('select'); this.wasDirty = null; this.refresh(); this.onview();
    return true;
  }
  async guard() {
    if (!this.doc) return true;
    this.tools.cancel(); this.tools.finishPen(); this.code.settle();
    if (!this.doc.dirty && !this.code.bad) return true;
    const r = await ask(t('บันทึกงานก่อนไหม'), t('{name} มีการแก้ไขที่ยังไม่ได้บันทึก', {name: this.file ? this.file.name : t('ภาพนี้')}),
      [{id: 'cancel', label: t('ยกเลิก'), cls: 'ghost'}, {id: 'discard', label: t('ไม่บันทึก'), cls: 'danger'}, {id: 'save', label: t('บันทึก'), cls: 'primary'}]);
    return r === 'discard' || (r === 'save' && await this.save());
  }
  async openPath(path) {
    if (!await this.guard()) return;
    let f;
    try { f = await go.Read(path); } catch (e) {
      toast(this.err(e, t('เปิดไฟล์ไม่ได้')), 'error');
      this.set.recent = this.set.recent.filter(p => p !== path); this.saveSettings(); if (!this.doc) this.welcome();
      return;
    }
    if (!this.load(f.text, {path: f.path, name: f.name, mtime: f.mtime})) return;
    this.remember(f.path);
  }
  remember(p) { this.set.recent = [p, ...this.set.recent.filter(x => x !== p)].slice(0, 10); this.saveSettings(); }
  err(e, base) {
    const m = String(e && e.message || e);
    const known = {'too-big': t('ไฟล์ใหญ่เกิน 50 MB'), 'nested-entities': t('ไฟล์นี้มีโครงสร้างที่ไม่ปลอดภัย จึงไม่เปิด'), 'not-found': t('ไม่พบไฟล์นี้แล้ว'), 'no-permission': t('ไม่มีสิทธิ์อ่านหรือเขียนไฟล์นี้')};
    return known[m] || `${base}: ${m}`;
  }
  async save(as = false) {
    if (!this.doc) return false;
    this.tools.cancel(); this.tools.finishPen(); this.doc.commit();
    if (!this.code.settle()) {        // ไม่เขียนโค้ดที่ยังเสียลงไฟล์
      const a = await ask(t('โค้ดยังไม่ถูกต้อง'), t('ที่พิมพ์ค้างในหน้าโค้ดยังใช้ไม่ได้ จึงบันทึกไม่ได้ จะบันทึกรูปแบบล่าสุดที่ถูกต้องและทิ้งที่พิมพ์ค้างไหม'), [{id: 'no', label: t('กลับไปแก้โค้ด'), cls: 'primary'}, {id: 'yes', label: t('บันทึกแบบล่าสุด'), cls: 'danger'}]);
      if (a !== 'yes') { this.code.cm.focus(); return false; }
      this.code.discard();
    }
    let path = this.file && !as ? this.file.path : null;
    const chosen = !path;
    if (!path) { path = await go.SaveDialog(this.file ? this.file.name : this.base() + '.svg'); if (!path) return false; }
    const text = this.doc.saveText(), top = this.doc.undoStack[this.doc.undoStack.length - 1] || null;
    try {
      let r;
      try { r = await go.Save(path, text, chosen ? 0 : this.file.mtime); } catch (e) {
        if (String(e.message || e) !== 'changed') throw e;
        const a = await ask(t('ไฟล์ถูกแก้จากที่อื่น'), t('{name} เปลี่ยนไปหลังจากเปิดในโปรแกรมนี้ ถ้าบันทึกทับ ของที่แก้จากที่อื่นจะหาย', {name: this.file.name}),
          [{id: 'no', label: t('ยกเลิก'), cls: 'primary'}, {id: 'yes', label: t('บันทึกทับ'), cls: 'danger'}]);
        if (a !== 'yes') return false;
        r = await go.Save(path, text, 0);
      }
      this.file = {path: r.path, name: r.name, mtime: r.mtime}; this.doc.savedTop = top; this.remember(r.path); this.refresh();
      toast(t('บันทึกแล้ว'), 'ok');
      return true;
    } catch (e) { toast(this.err(e, t('บันทึกไม่สำเร็จ')), 'error'); return false; }
  }
  async newFile() {
    if (!await this.guard()) return;
    let w = 512, hh = 512;
    const r = await dialog(t('ไฟล์ใหม่'), close => {
      const box = h('div', {class: 'row'});
      const fill = () => box.replaceChildren(numField(t('กว้าง'), w, v => { w = v; }, {min: 1, max: 20000}), h('span', {class: 'muted'}, '×'), numField(t('สูง'), hh, v => { hh = v; }, {min: 1, max: 20000}));
      const pick = h('div');
      const draw = () => { pick.replaceChildren(chips([['24x24', t('ไอคอน 24')], ['64x64', t('ไอคอน 64')], ['512x512', '512 × 512'], ['1080x1080', t('โพสต์ 1080')], ['1200x630', t('รูปแชร์ 1200 × 630')], ['1920x1080', '1920 × 1080']], `${w}x${hh}`, v => { [w, hh] = v.split('x').map(Number); fill(); draw(); })); };
      fill(); draw();
      return [pick, box, h('div', {class: 'row end'}, h('button', {type: 'button', class: 'btn ghost', onclick: () => close(null)}, t('ยกเลิก')), h('button', {type: 'button', class: 'btn primary', onclick: () => close(true)}, t('สร้าง')))];
    });
    if (!r) return;
    this.load(`<svg xmlns="${SVG}" width="${G.fmt(w)}" height="${G.fmt(hh)}" viewBox="0 0 ${G.fmt(w)} ${G.fmt(hh)}">\n</svg>\n`, null);
  }
  async quit() { if (this.busy) return; this.busy = true; try { if (await this.guard()) { await go.SaveSettings(JSON.stringify(this.set)); await go.SetDirty(false); rt.Quit(); } } finally { this.busy = false; } }
  async dropped(paths) {
    if (dialogOpen()) return;
    const svg = paths.find(p => /\.svgz?$/i.test(p)), img = paths.filter(p => /\.(png|jpe?g|webp|gif)$/i.test(p));
    if (svg) await this.openPath(svg);
    else if (img.length) { if (!this.doc) { try { await this.traceNew(await go.ReadImage(img[0]), img[0]); } catch (e) { toast(this.err(e, t('แทรกรูปไม่ได้')), 'error'); } return; } for (const p of img) await this.addImage(p); }
    else toast(t('วางได้เฉพาะไฟล์ SVG หรือรูปภาพ'), 'error');
  }
  async addImage(path) { if (!this.code.settle()) return; try { await this.insertImage(await go.ReadImage(path)); } catch (e) { toast(this.err(e, t('แทรกรูปไม่ได้')), 'error'); } }
  async insertImage(uri) {
    const im = await loadImage(uri), b = this.fitBox(im.naturalWidth, im.naturalHeight);
    const el = this.doc.create('image', b); setHref(el, uri);
    this.tools.place(el); this.doc.commit(); this.tools.set('select'); this.select([el]);
  }
  /** กรอบกลางหน้าสำหรับรูปใหม่ ไม่เกิน 80% ของหน้า */
  fitBox(w, hh) {
    const b = this.doc.size.box, k = Math.min(1, b.width * 0.8 / w, b.height * 0.8 / hh);
    return {x: b.x + (b.width - w * k) / 2, y: b.y + (b.height - hh * k) / 2, width: w * k, height: hh * k};
  }

  // ---------------------------------------------------------- แปลงรูปเป็นเส้น
  async traceFile() {
    const p = await go.ImageDialog(); if (!p) return;
    try { const uri = await go.ReadImage(p); if (this.doc && (this.file || this.doc.undoStack.length || graphicChildren(this.doc.root).length)) await this.traceInto(uri); else await this.traceNew(uri, p); } catch (e) { toast(this.err(e, t('แปลงรูปนี้ไม่ได้')), 'error'); }
  }
  async traceNew(uri, path) {
    const r = await traceDialog(uri, 'open'); if (!r || !await this.guard()) return;
    if (this.load(traceSvg(r), null)) { this.suggest = path.split(/[\\/]/).pop().replace(/\.\w+$/, ''); this.doc.savedTop = undefined; this.wasDirty = null; this.refresh(); }
  }
  async traceInto(uri) { const doc = this.doc, r = await traceDialog(uri, 'insert'); if (r && doc === this.doc) this.putTrace(r, this.fitBox(r.w, r.h), null); }
  async traceImage() {
    const el = this.sel[0], uri = getHref(el);
    if (!/^data:image\/(png|jpe?g|webp|gif|bmp)/i.test(uri)) { toast(t('แปลงได้เฉพาะรูปที่ฝังอยู่ในไฟล์')); return; }
    let r; try { r = await traceDialog(uri, 'replace'); } catch (e) { toast(this.err(e, t('แปลงรูปนี้ไม่ได้')), 'error'); return; }
    if (!r || !this.doc.root.contains(el)) return;
    const v = this.doc.v(el), b = {x: v.x.baseVal.value, y: v.y.baseVal.value, width: v.width.baseVal.value || r.w, height: v.height.baseVal.value || r.h};
    // รูปใน <image> คงสัดส่วนและอยู่กลางกรอบ เว้นแต่ไฟล์สั่งเป็นอย่างอื่น
    if (!/^none/.test(el.getAttribute('preserveAspectRatio') || '')) { const k = Math.min(b.width / r.w, b.height / r.h); b.x += (b.width - r.w * k) / 2; b.y += (b.height - r.h * k) / 2; b.width = r.w * k; b.height = r.h * k; }
    this.putTrace(r, b, el);
  }
  putTrace(r, b, old) {
    const doc = this.doc, M = [b.width / r.w, 0, 0, b.height / r.h, b.x, b.y], g = doc.create('g'), dec = Math.max(2, doc.dec);
    for (const p of r.paths) g.appendChild(doc.create('path', {fill: p.fill, d: G.segsToD(G.mapSegs(G.toSegs(G.parseRaw(p.d)), M), dec)}));
    if (old) { for (const a of ['id', 'transform', 'opacity', 'clip-path', 'mask', 'class']) if (old.hasAttribute(a)) g.setAttribute(a, old.getAttribute(a)); old.replaceWith(g); doc.flush(); } else this.tools.place(g);
    doc.commit(); this.tools.set('select'); this.select([g]);
  }

  // ---------------------------------------------------------- แปลงข้อความเป็นเส้น
  texts(els = this.doc ? [this.doc.root] : []) {
    const out = []; for (const e of els) for (const n of [e, ...e.getElementsByTagName('*')]) if (n.localName === 'text' && n.namespaceURI === SVG && !n.closest('defs,symbol,pattern,mask,clipPath,marker')) out.push(n);
    return [...new Set(out)];
  }
  async outline(list) {
    if (!list.length || this.busyOutline) return;
    const doc = this.doc, sel = [...this.sel]; doc.commit(); this.busyOutline = true;
    const bad = {}; let done = 0, loose = false, deco = false; toast(t('กำลังแปลงข้อความ…'));
    try {
      for (const el of list) {
        try { const r = await outlineText(doc, el); done++; loose = loose || !r.exact; deco = deco || r.decoration; const i = sel.indexOf(el); if (i >= 0) sel[i] = r.el; } catch (e) {
          const m = e instanceof OutlineError ? e.message : String(e && e.message || e); bad[m] = (bad[m] || 0) + 1; if (!(e instanceof OutlineError) && !/^no-/.test(m)) console.warn(e);
        }
        if (this.doc !== doc) return;
      }
      doc.commit(); this.select(sel);
    } finally { this.busyOutline = false; }
    const why = {'no-font': t('หาไฟล์ฟอนต์ไม่พบ'), 'no-outline': t('มีอีโมจิหรืออักษรที่ไม่มีเส้น'), path: t('ข้อความตามเส้นหรือแนวตั้งยังแปลงไม่ได้'), rtl: t('อักษรที่เขียนจากขวาไปซ้ายยังแปลงไม่ได้'), hidden: t('ข้อความว่างหรือซ่อนอยู่')};
    const n = Object.values(bad).reduce((a, b) => a + b, 0), msg = [];
    if (done) msg.push(t('แปลงเป็นเส้นแล้ว {n} ข้อความ', {n: done}));
    if (n) msg.push(t('ไม่ได้แปลง {n} ข้อความ: {why}', {n, why: Object.keys(bad).map(k => why[k] || t('จัดเรียงแบบพิเศษ')).filter((x, i, a) => a.indexOf(x) === i).join(', ')}));
    if (loose) msg.push(t('บางข้อความอาจใช้ฟอนต์ไม่ตรงกับเดิม ตรวจดูก่อนบันทึก'));
    if (deco) msg.push(t('เส้นใต้ข้อความหายไป'));
    toast(msg.join(' · '), n || loose || deco ? 'error' : 'ok');
  }
  pasteImage(e) {
    if (!this.doc || this.code.bad || dialogOpen() || /^(INPUT|TEXTAREA)$/.test(e.target.tagName || '')) return;
    const f = [...(e.clipboardData ? e.clipboardData.files : [])].find(x => /^image\/(png|jpeg|webp|gif)$/.test(x.type)); if (!f) return;
    e.preventDefault(); const r = new FileReader(); r.onload = () => this.insertImage(r.result).catch(x => toast(this.err(x, t('แทรกรูปไม่ได้')), 'error')); r.readAsDataURL(f);
  }
  async paste() {
    const s = (await rt.ClipboardGetText() || '').trim(); if (!s) return;
    let text = s;
    if (/^[Mm][\s\d.+-]/.test(s) && G.parseRaw(s).length > 1) text = `<svg xmlns="${SVG}"><path d="${s.replace(/[<>&"]/g, '')}"/></svg>`;
    else if (!/^(<\?xml|<!--|<!doctype svg|<svg|<\w+:svg)/i.test(s)) {
      if (/^<(g|path|rect|circle|ellipse|line|poly|text|image|use)\b/.test(s)) text = `<svg xmlns="${SVG}" xmlns:xlink="http://www.w3.org/1999/xlink">${s}</svg>`; else { toast(t('ในคลิปบอร์ดไม่มีรูป SVG')); return; }
    }
    if (/<!ENTITY/i.test(text)) { toast(this.err('nested-entities'), 'error'); return; }
    let src; try { src = new SvgDoc(text); } catch { toast(t('SVG ในคลิปบอร์ดเสีย'), 'error'); return; }
    src.observer.disconnect(); this.doc.commit();
    const mine = this.clip === s, added = E.pasteDoc(this.doc, src, this.doc.root); if (!added.length) { this.doc.rollback(); toast(t('ในคลิปบอร์ดไม่มีรูป SVG')); return; }
    const u = 10 / this.stage.unit, b = E.rootBoxAll(this.doc, added), page = this.doc.size.box;
    if (b) {
      let D = null;
      if (mine) { this.pasteN = (this.pasteN || 0) + 1; D = G.translate(u * this.pasteN, u * this.pasteN); }
      else {        // จากที่อื่น: ย่อให้พอดีหน้าถ้าใหญ่เกิน แล้ววางกลาง
        const k = Math.min(1, page.width / (b.width || 1), page.height / (b.height || 1)), c = G.center(b), p = G.center(page);
        D = [k, 0, 0, k, p.x - k * c.x, p.y - k * c.y];
      }
      added.forEach(e => E.transformBy(this.doc, e, D));
    }
    this.doc.commit(); this.scope = this.doc.root; this.tools.set('select'); this.select(added);
  }

  // ---------------------------------------------------------- คำสั่ง
  run(id) {
    const doc = this.doc, sel = this.sel, need = ['copy', 'cut', 'duplicate', 'delete', 'group', 'ungroup', 'flipx', 'flipy', 'rot', 'unite', 'subtract', 'intersect', 'front', 'back', 'up', 'down', 'nodes', 'outline', 'traceimage'];
    if (!doc && !['open', 'new', 'help', 'trace'].includes(id)) return;
    if (need.includes(id) && !sel.length) return;
    if (this.tools && this.tools.drag) return;
    if (id === 'code') { this.toggleCode(); return; }
    if (doc && !/^(zoom|fit|help|open|new|save|trace$)/.test(id)) { this.stopPlay(); if (!this.code.settle()) { toast(t('แก้โค้ดให้ถูกต้องก่อน หรือกดกลับไปแบบล่าสุด'), 'error'); return; } }
    if (doc && id !== 'undo' && id !== 'redo') { doc.commit(); }
    const box = () => E.rootBoxAll(doc, sel), all = D => { sel.forEach(e => E.transformBy(doc, e, D)); doc.commit(); };
    switch (id) {
      case 'open': go.OpenDialog().then(p => p && this.openPath(p)); break;
      case 'new': this.newFile(); break;
      case 'save': this.save(); break;
      case 'saveas': this.save(true); break;
      case 'export': this.tools.finishPen(); if (this.tools.name === 'node') this.tools.set('select'); exportDialog(this); break;
      case 'favicon': this.tools.finishPen(); if (this.tools.name === 'node') this.tools.set('select'); faviconDialog(this); break;
      case 'image': go.ImageDialog().then(p => p && this.addImage(p)); break;
      case 'trace': this.traceFile(); break;
      case 'traceimage': this.traceImage(); break;
      case 'outline': this.outline(this.texts(sel)); break;
      case 'outlineall': this.outline(this.texts()); break;
      case 'ai': this.tools.finishPen(); if (this.tools.name === 'node') this.tools.set('select'); aiDialog(this); break;
      case 'undo': if (this.tools.pen) { this.tools.pen.nodes.pop(); if (!this.tools.pen.nodes.length) this.tools.pen = null; this.tools.draw(); } else doc.undo(); break;
      case 'redo': doc.redo(); break;
      case 'cut': case 'copy': this.clip = E.copyText(doc, sel); this.pasteN = 0; rt.ClipboardSetText(this.clip); if (id === 'cut') this.run('delete'); break;
      case 'paste': this.paste(); break;
      case 'duplicate': {
        const u = 10 / this.stage.unit, out = E.inOrder(doc, sel).map(e => { const c = e.cloneNode(true); for (const n of [c, ...c.querySelectorAll('[id]')]) if (n.hasAttribute('id')) n.removeAttribute('id'); e.parentNode.insertBefore(c, e.nextSibling); return c; });
        doc.flush(); out.forEach(e => E.transformBy(doc, e, G.translate(u, u))); doc.commit(); this.select(out); break;
      }
      case 'delete': if (this.tools.name === 'node' && this.tools.edit && this.tools.edit.sel.size) { this.tools.deleteNodes(); break; } sel.forEach(e => e.remove()); this.sel = []; this.tools.edit = null; doc.commit(); if (this.tools.name === 'node') this.tools.set('select'); break;
      case 'group': { const g = E.group(doc, sel); doc.commit(); this.select([g]); break; }
      case 'ungroup': {
        const gs = sel.filter(E.canUngroup);
        if (!gs.length) { if (sel.some(isContainer)) toast(t('กลุ่มนี้มีหน้ากากหรือเอฟเฟกต์ แยกแล้วรูปจะเปลี่ยน จึงไม่แยกให้')); break; }
        const kids = gs.flatMap(g => E.ungroup(doc, g)); doc.commit(); this.scope = kids.length ? kids[0].parentNode : null; this.select([...sel.filter(e => !gs.includes(e)), ...kids]); break;
      }
      case 'flipx': all(G.scaleAt(-1, 1, G.center(box()))); break;
      case 'flipy': all(G.scaleAt(1, -1, G.center(box()))); break;
      case 'rot': all(G.rotateAt(90, G.center(box()))); break;
      case 'unite': case 'subtract': case 'intersect': {
        if (sel.length < 2 || !sel.every(e => SHAPES.has(e.localName))) { toast(t('เลือกรูปทรงอย่างน้อยสองชิ้นก่อน (ข้อความ รูปภาพ และกลุ่มใช้ไม่ได้)')); break; }
        try { const r = E.booleanOp(doc, sel, id); if (!r) { doc.rollback(); toast(t('ผลลัพธ์ว่าง รูปไม่ได้ซ้อนกัน')); break; } doc.commit(); this.select([r]); } catch (e) { doc.rollback(); toast(t('รวมรูปนี้ไม่ได้'), 'error'); } break;
      }
      case 'front': case 'back': case 'up': case 'down': { const same = sel.filter(e => e.parentNode === sel[0].parentNode); E.reorder(doc, same, id); doc.commit(); break; }
      case 'nodes': this.tools.set('node'); break;
      case 'all': this.tools.name === 'node' && this.tools.edit ? (this.tools.edit.subs.forEach((s, i) => s.nodes.forEach((_, j) => this.tools.edit.sel.add(i + ':' + j))), this.tools.draw(), this.onnodes()) : this.select(graphicChildren(this.scope).filter(e => this.visible(e) && !this.stage.isLocked(e))); break;
      case 'zoomin': this.stage.zoomAt(1.25); break;
      case 'zoomout': this.stage.zoomAt(0.8); break;
      case 'zoom1': this.stage.zoomAt(1 / this.stage.z); break;
      case 'fit': this.stage.fit(); break;
      case 'zoomsel': { const b = box(); if (b) this.stage.fit(b); break; }
      case 'help': this.help(); break;
    }
  }
  async toggleCode() {
    if (!this.code.on) { this.tools.finishPen(); await this.code.open(); return; }
    if (!this.code.settle()) {
      const a = await ask(t('ปิดหน้าโค้ด'), t('ที่พิมพ์ค้างยังไม่ถูกต้องและจะหายไป'), [{id: 'no', label: t('กลับไปแก้โค้ด'), cls: 'primary'}, {id: 'yes', label: t('ทิ้งแล้วปิด'), cls: 'danger'}]);
      if (a !== 'yes') return; this.code.discard();
    }
    this.code.close();
  }
  key(e) {
    if (dialogOpen()) return;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || ''), ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), code = e.code;
    const global = ctrl ? {s: e.shiftKey ? 'saveas' : 'save', o: 'open', n: 'new', e: 'export'}[k] || {KeyS: e.shiftKey ? 'saveas' : 'save', KeyO: 'open', KeyN: 'new', KeyE: 'export'}[code] : e.key === 'F1' ? 'help' : null;
    if (global) { e.preventDefault(); if (typing) e.target.blur(); closePop(); this.run(global); return; }
    if (ctrl && e.shiftKey && code === 'KeyX' && this.doc) { e.preventDefault(); this.run('code'); return; }
    if (e.key === 'Escape' && (closePop() || this.stopPlay())) return;
    if (typing) { if (e.key === 'Escape') e.target.blur(); return; }
    if (e.code === 'Space') { if (e.target.tagName === 'BUTTON') e.target.blur(); this.tools.space = true; this.stage.pad.classList.add('grab'); e.preventDefault(); return; }
    if (!this.doc) return;
    // ใช้ตำแหน่งปุ่ม (code) ด้วย เพราะแป้นไทยส่งตัวอักษรไทยมา
    const L = /^Key[A-Z]$/.test(code) ? code[3].toLowerCase() : k, S = e.shiftKey;
    if (ctrl) {
      const id = {z: S ? 'redo' : 'undo', y: 'redo', c: 'copy', x: 'cut', v: 'paste', d: 'duplicate', g: S ? 'ungroup' : 'group', a: 'all', u: 'unite', j: 'subtract', k: 'intersect'}[L] ||
        {BracketRight: S ? 'front' : 'up', BracketLeft: S ? 'back' : 'down', Equal: 'zoomin', NumpadAdd: 'zoomin', Minus: 'zoomout', NumpadSubtract: 'zoomout', Digit0: 'fit', Numpad0: 'fit', Digit1: 'zoom1', Digit2: 'zoomsel'}[code];
      if (id) { if (id !== 'paste') e.preventDefault(); this.run(id); }
      return;
    }
    if (e.altKey) return;
    if (this.code.bad) return;
    this.stopPlay();
    if (this.tools.key(e)) { e.preventDefault(); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); this.run('delete'); return; }
    if (e.key.startsWith('Arrow') && this.sel.length && this.tools.name === 'select') {
      e.preventDefault(); const s = this.nudge() * (S ? 10 : 1), d = {ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s]}[e.key];
      this.sel.forEach(x => E.transformBy(this.doc, x, G.translate(...d))); this.doc.commit(); return;
    }
    const tool = TOOLS.find(x => x[3].toLowerCase() === L);
    if (tool && !S) { e.preventDefault(); this.tools.set(tool[0]); }
  }
  help() {
    const rows = [['V N P R E L T', t('เลือก แก้จุด ปากกา สี่เหลี่ยม วงรี เส้นตรง ข้อความ')], ['Ctrl+O / S / Shift+S / N', t('เปิด บันทึก บันทึกเป็น ไฟล์ใหม่')], ['Ctrl+E', t('ส่งออก PNG หรือ WebP')], ['Ctrl+Shift+X', t('ดูและแก้โค้ด SVG')], ['Ctrl+Z / Shift+Z', t('ย้อน ทำซ้ำ')],
      ['Ctrl+C / X / V / D', t('คัดลอก ตัด วาง ทำสำเนา (วางโค้ด SVG หรือเส้น path ได้)')], ['Ctrl+G / Shift+G', t('รวมกลุ่ม แยกกลุ่ม')], ['Ctrl+] / [', t('ขึ้นหรือลงหนึ่งชั้น เพิ่ม Shift ไปหน้าสุดหรือหลังสุด')], ['Ctrl+U / J / K', t('รวม เจาะ เก็บส่วนที่ซ้อน')],
      [t('ลูกศร'), t('ขยับทีละนิด เพิ่ม Shift ขยับสิบเท่า')], [t('Shift ระหว่างลาก'), t('ย้ายแนวเดียว วาดสี่เหลี่ยมจัตุรัสหรือวงกลม หมุนทีละ 15°')], [t('Alt ระหว่างลาก'), t('ไม่จับแนว ย่อขยายจากจุดกลาง')], ['Ctrl+0 / 1 / 2', t('พอดีจอ ขนาดจริง พอดีชิ้นที่เลือก')], ['Esc / Enter', t('จบเส้นปากกา ออกจากกลุ่ม ยกเลิกการเลือก')]];
    dialog(t('คีย์ลัด'), close => [h('div', {class: 'keys'}, rows.map(([a, b]) => [h('kbd', {}, a), h('span', {}, b)])), h('div', {class: 'row end'}, h('button', {type: 'button', class: 'btn primary', onclick: () => close()}, t('ปิด')))], {wide: true});
  }
  about() {
    dialog('Laisen ' + this.version, close => [h('p', {}, t('ลายเส้น โปรแกรมแก้ไข SVG ที่ใช้ง่าย สำหรับ Windows และ Linux')),
      h('p', {class: 'muted'}, t('ใช้ฟอนต์ Sarabun และ Kanit (OFL 1.1) ไอคอน Lucide (ISC) Paper.js CodeMirror Wails (MIT) go-text (BSD) และ libwebp (BSD)')),
      h('div', {class: 'row end'}, h('button', {type: 'button', class: 'btn primary', onclick: () => close()}, t('ปิด')))]);
  }
}
const app = new App();
if (window.LAISEN_TEST) window.app = app;
app.start();
