// เอกสาร SVG: ต้นฉบับ (XML DOM) คือความจริงหนึ่งเดียว ส่วนที่โปรแกรมไม่รู้จักไม่ถูกแตะ
// ภาพบนจอเป็นสำเนาที่กรองแล้ว (ไม่มีสคริปต์ ไม่โหลดของจากภายนอก) อยู่ใน iframe แยก
import * as G from './geom.js';
import {RAW, learn, write, morph} from './source.js';
import {parseColor, parseStyle, styleText, getDecl, setDecl} from './color.js';

export const SVG = 'http://www.w3.org/2000/svg';
export const XLINK = 'http://www.w3.org/1999/xlink';
const XHTML = 'http://www.w3.org/1999/xhtml', XMLNS = 'http://www.w3.org/2000/xmlns/';

export const SHAPES = new Set(['path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon']);
const GRAPHICS = new Set([...SHAPES, 'g', 'svg', 'a', 'switch', 'text', 'image', 'use', 'foreignObject']);
export const CONTAINERS = new Set(['g', 'svg', 'a', 'switch']);
export const isGraphic = n => n && n.nodeType === 1 && n.namespaceURI === SVG && GRAPHICS.has(n.localName);
export const isContainer = n => isGraphic(n) && CONTAINERS.has(n.localName);
export const graphicChildren = n => [...n.children].filter(isGraphic);
export const getHref = el => el.getAttribute('href') ?? el.getAttributeNS(XLINK, 'href') ?? '';
export const setHref = (el, v) => {
  if (el.hasAttribute('href') || !el.hasAttributeNS(XLINK, 'href')) el.setAttribute('href', v);
  else el.setAttributeNS(XLINK, 'xlink:href', v);
};

// ------------------------------------------------------------ กรองสิ่งไม่ปลอดภัยออกจากสำเนาที่แสดงผล
const DROP = new Set(['script', 'handler', 'listener', 'animate', 'animateTransform', 'animateMotion', 'animateColor',
  'set', 'discard', 'audio', 'video', 'iframe', 'canvas']);
const HTML_OK = new Set(['div', 'span', 'p', 'b', 'i', 'u', 's', 'em', 'strong', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'small', 'sub', 'sup', 'code', 'pre', 'img', 'font', 'center']);
const DATA_IMG = /^\s*data:image\/(png|jpe?g|gif|webp|avif|bmp|svg\+xml)[;,]/i;
const DATA_FONT = /^\s*data:(font\/|application\/(x-)?font|application\/vnd\.ms-fontobject|application\/octet-stream)/i;

export function cleanCss(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/@import[^;]*(;|$)/gi, '')
    .replace(/url\(\s*("[^"]*"|'[^']*'|[^)]*)\s*\)/gi, (all, u) => {
      const v = u.replace(/^['"]|['"]$/g, '');
      return /^\s*#/.test(v) || DATA_IMG.test(v) || DATA_FONT.test(v) ? all : 'none';
    });
}
/** ค่าที่แสดงได้ หรือ null ถ้าต้องตัดทิ้ง */
export function safeAttr(el, name, value) {
  const local = name.replace(/^.*:/, '').toLowerCase();
  if (local.startsWith('on') || local === 'srcset' || local === 'base' || local === 'ping' || local === 'action') return null;
  if (local === 'href' || local === 'src') {
    if (/^\s*#/.test(value)) return el.localName === 'a' ? null : value;
    return DATA_IMG.test(value) && /^(image|feImage|img)$/.test(el.localName) ? value : null;
  }
  if (/url\s*\(|@import|\\/i.test(value) && local !== 'd') return cleanCss(value);
  return value;
}
const allowed = n => n.namespaceURI === SVG ? !DROP.has(n.localName) : n.namespaceURI === XHTML && HTML_OK.has(n.localName);
const viewCss = t => cleanCss(t).replace(/:root\b/g, '[data-ls-root]');

/** นับสิ่งที่จะไม่ถูกโหลด/เรียก เพื่อบอกผู้ใช้ */
function auditUnsafe(root) {
  let scripts = 0, external = 0;
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (el.localName === 'script' || [...el.attributes].some(a => /^on/i.test(a.localName))) scripts++;
    if (/^(image|feImage|use|img)$/.test(el.localName)) {
      const h = getHref(el) || el.getAttribute('src') || '';
      if (h && !/^\s*(#|data:)/i.test(h)) external++;
    } else if (el.localName === 'style' && cleanCss(el.textContent).length !== el.textContent.replace(/\/\*[\s\S]*?\*\//g, ' ').length) external++;
  }
  return {scripts, external};
}

/** ตำแหน่งเริ่มของแท็กราก ข้ามประกาศ XML, DOCTYPE และคอมเมนต์ */
export function rootStart(t) {
  let i = 0;
  for (;;) {
    i = t.indexOf('<', i);
    if (i < 0) return 0;
    if (t.startsWith('<?', i)) i = t.indexOf('?>', i) + 2;
    else if (t.startsWith('<!--', i)) i = t.indexOf('-->', i) + 3;
    else if (t.startsWith('<!', i)) {
      let q = '', sub = false, j = i + 2;
      for (; j < t.length; j++) {
        const c = t[j];
        if (q) { if (c === q) q = ''; }
        else if (sub && t.startsWith('<!--', j)) { const e = t.indexOf('-->', j); if (e < 0) return 0; j = e + 2; }
        else if (c === '"' || c === "'") q = c;
        else if (c === '[') sub = true;
        else if (c === ']') sub = false;
        else if (c === '>' && !sub) break;
      }
      i = j + 1;
    } else return i;
    if (i < 3) return 0;
  }
}

/** ชื่อพร้อมคำนำหน้า สำหรับใส่แอตทริบิวต์ที่ถูกลบไปแล้วกลับ */
const fullName = (el, ns, name) => { if (!ns) return name; if (ns === XMLNS) return name === 'xmlns' ? name : 'xmlns:' + name; const p = ns === XLINK ? 'xlink' : ns === 'http://www.w3.org/XML/1998/namespace' ? 'xml' : el.lookupPrefix(ns); return p ? `${p}:${name}` : name; };
export class SvgError extends Error {}

// entity ที่อ้าง entity อื่นทำให้หน่วยความจำเต็มได้ (ไฟล์ที่เปิดถูกตรวจฝั่ง Go แล้ว อันนี้สำหรับโค้ดที่พิมพ์หรือวาง)
const nested = t => { for (const m of t.matchAll(/<!ENTITY\s+(%\s*)?[^\s"'>]+\s+("[^"]*"|'[^']*'|[^>]*)/gi)) if (m[1] || m[2].length > 4096 || /&[^#\s;]+;|%[A-Za-z_:][^\s;]*;/.test(m[2])) return true; return false; };
/** ข้อความ -> {xml, root, prefix, suffix, crlf} หรือโยน SvgError */
export function parseSvg(text) {
  text = text.replace(/^\uFEFF/, '');
  if (nested(text)) throw new SvgError('nested-entities');
  const xml = new DOMParser().parseFromString(text, 'image/svg+xml'), root = xml.documentElement, bad = xml.getElementsByTagName('parsererror')[0];
  if (bad) throw new SvgError('xml:' + (/line (\d+)/i.exec(bad.textContent) || [, '?'])[1]);
  if (!root || root.localName !== 'svg') throw new SvgError('notsvg');
  if (root.namespaceURI !== SVG) {
    if (root.namespaceURI) throw new SvgError('notsvg');
    // ไฟล์ที่ลืม xmlns: เติมให้ (เบราว์เซอร์แสดงไม่ได้ถ้าไม่มี)
    return parseSvg(text.replace(/<svg\b/, `<svg xmlns="${SVG}"`));
  }
  const s = rootStart(text), end = learn(text, s, root), ends = end < 0 ? [...text.matchAll(/<\/(?:[\w.-]+:)?svg\s*>/g)].pop() : null;
  return {xml, root, crlf: /\r\n/.test(text), prefix: text.slice(0, s).replace(/(<\?xml[^>]*?encoding\s*=\s*)(["'])[^"']*\2/i, '$1$2UTF-8$2'),
    suffix: end >= 0 ? text.slice(end) : ends ? text.slice(ends.index + ends[0].length) : '\n'};
}

export class SvgDoc extends EventTarget {
  constructor(text) {
    super();
    const {xml, root, prefix, suffix, crlf} = parseSvg(text);
    Object.assign(this, {xml, root, prefix, suffix, crlf});
    this.unsafe = auditUnsafe(root);
    this.undoStack = []; this.redoStack = []; this.txn = []; this.firstAttr = new Map();
    this.savedTop = null;
    this.s2v = new WeakMap(); this.v2s = new WeakMap(); this.view = null; this.vdoc = null;
    this.observer = new MutationObserver(r => this.take(r));
    this.observer.observe(xml, {subtree: true, childList: true, attributes: true, characterData: true,
      attributeOldValue: true, characterDataOldValue: true});
    this.size = this.measure();
  }

  /** ข้อความของทั้งไฟล์ spans = Map ที่จะได้ช่วงของแต่ละแท็ก */
  serialize(spans = null) {
    this.flush();
    return this.prefix + write(this.root, {crlf: this.crlf, base: this.prefix.length, spans}) + this.suffix;
  }
  /** สำหรับบันทึก: อ่านกลับแล้วต้องได้เนื้อหาเดียวกัน ไม่อย่างนั้นใช้ตัวเขียนมาตรฐาน */
  saveText() {
    const t = this.serialize(), back = new DOMParser().parseFromString(t, 'image/svg+xml').documentElement;
    if (back) back.normalize();
    const me = this.root.cloneNode(true); me.normalize();
    if (back && back.isEqualNode(me)) return t;
    const s = this.prefix + new XMLSerializer().serializeToString(this.root) + this.suffix;
    return this.crlf ? s.replace(/\r?\n/g, '\r\n') : s;
  }
  /** ใช้ข้อความที่แก้ในหน้าโค้ด เป็นหนึ่งขั้นในประวัติ โยน SvgError ถ้าอ่านไม่ได้ (เอกสารเดิมไม่ถูกแตะ) */
  setSource(text) {
    this.commit();
    const n = parseSvg(text);
    if (n.root.nodeName !== this.root.nodeName) throw new SvgError('root');
    const head = {prefix: this.prefix, suffix: this.suffix, crlf: this.crlf}, now = {prefix: n.prefix, suffix: n.suffix, crlf: n.crlf}, notes = [];
    if (JSON.stringify(head) !== JSON.stringify(now)) notes.push({t: 'h', old: head, new: now});
    morph(this.root, n.root, (el, old, raw) => notes.push({t: 'r', el, old, new: raw}));
    this.flush(); this.txn.push(...notes); this.apply(notes, false);
    this.unsafe = auditUnsafe(this.root);
    return this.commit(true);
  }

  // ---------------------------------------------------------- ขนาดหน้า
  measure() {
    const r = this.root, unit = {px: 1, '': 1, pt: 4 / 3, pc: 16, mm: 96 / 25.4, cm: 96 / 2.54, in: 96, q: 96 / 101.6, em: 16, rem: 16, ex: 8};
    const len = a => {
      const m = /^\s*([+-]?[\d.]+(?:e[+-]?\d+)?)\s*([a-z%]*)\s*$/i.exec(r.getAttribute(a) || '');
      return m && m[2].toLowerCase() in unit ? +m[1] * unit[m[2].toLowerCase()] : NaN;
    };
    const vb = (r.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const has = vb.length === 4 && vb.every(isFinite) && vb[2] > 0 && vb[3] > 0;
    let w = len('width'), h = len('height');
    if (has) {
      if (!(w > 0) && !(h > 0)) { w = vb[2]; h = vb[3]; }
      else if (!(w > 0)) w = h * vb[2] / vb[3];
      else if (!(h > 0)) h = w * vb[3] / vb[2];
    }
    if (!(w > 0)) w = 300;
    if (!(h > 0)) h = 150;
    const box = has ? {x: vb[0], y: vb[1], width: vb[2], height: vb[3]} : {x: 0, y: 0, width: w, height: h};
    return {w, h, box, hasViewBox: has};
  }
  /** จำนวนทศนิยมที่เหมาะกับขนาดหน้า */
  get dec() { const m = Math.max(this.size.box.width, this.size.box.height); return m > 200 ? 2 : m > 20 ? 3 : 5; }

  // ---------------------------------------------------------- ประวัติ (จาก MutationObserver)
  take(recs) {
    const targets = new Set(), attrs = [];
    for (const r of recs) {
      if (r.type === 'attributes') {
        attrs.push(r);
        const key = (r.attributeNamespace || '') + '|' + r.attributeName;
        let m = this.firstAttr.get(r.target);
        if (!m) this.firstAttr.set(r.target, m = new Set());
        if (m.has(key)) continue;           // ระหว่างลาก เก็บแค่ค่าก่อนเริ่ม
        m.add(key);
        this.txn.push({t: 'a', el: r.target, ns: r.attributeNamespace, name: r.attributeName, old: r.oldValue});
      } else if (r.type === 'characterData') {
        this.txn.push({t: 't', el: r.target, old: r.oldValue});
        if (r.target.parentNode) targets.add(r.target.parentNode);
      } else {
        this.txn.push({t: 'c', el: r.target, add: [...r.addedNodes], del: [...r.removedNodes], next: r.nextSibling});
        targets.add(r.target);
      }
    }
    if (this.view) this.sync(targets, attrs);
  }
  flush() { this.take(this.observer.takeRecords()); }
  apply(ops, back) {
    const seq = back ? [...ops].reverse() : ops;
    for (const o of seq) {
      if (o.t === 'r') { const r = back ? o.old : o.new; if (r) RAW.set(o.el, r); else RAW.delete(o.el); }
      else if (o.t === 'h') Object.assign(this, back ? o.old : o.new);
      else if (o.t === 'a') {
        const v = back ? o.old : o.new;
        if (v === null) o.el.removeAttributeNS(o.ns, o.name);
        else o.el.setAttributeNS(o.ns, o.qname || fullName(o.el, o.ns, o.name), v);
      } else if (o.t === 't') o.el.data = back ? o.old : o.new;
      else {
        const [del, add] = back ? [o.add, o.del] : [o.del, o.add];
        for (const n of del) if (n.parentNode === o.el) o.el.removeChild(n);
        for (const n of add) o.el.insertBefore(n, o.next && o.next.parentNode === o.el ? o.next : null);
      }
    }
  }
  /** เติมค่าใหม่ให้รายการ เพื่อทำซ้ำได้ */
  seal(ops) {
    const seen = new Map();
    for (let i = ops.length - 1; i >= 0; i--) {
      const o = ops[i];
      if (o.t !== 'a' && o.t !== 't') continue;
      let m = seen.get(o.el);
      if (!m) seen.set(o.el, m = new Map());
      const key = o.t === 't' ? '#text' : (o.ns || '') + '|' + o.name;
      if (m.has(key)) o.new = m.get(key);
      else if (o.t === 't') o.new = o.el.data;
      else { const at = o.el.getAttributeNodeNS(o.ns, o.name); o.new = at ? at.value : null; if (at) o.qname = at.name; }
      m.set(key, o.old);
    }
    // ชื่อเต็ม (xlink:href) สำหรับตอนใส่กลับ
    for (const o of ops) if (o.t === 'a' && !o.qname && o.ns === XLINK) o.qname = 'xlink:' + o.name;
    return ops.filter(o => o.t === 'c' || o.new !== o.old);
  }
  /** ย้อนรายการที่ยังไม่ commit (ใช้ทุกครั้งที่เมาส์ขยับระหว่างลาก) mark = จุดเริ่มของท่าลาก */
  rollback(mark = 0) {
    this.flush();
    const ops = this.txn.slice(mark);
    if (!ops.length) return;
    for (const o of ops) if (o.t === 'a' && o.ns === XLINK) o.qname = 'xlink:' + o.name;
    this.apply(ops, true);
    const recs = this.observer.takeRecords(), keep = this.txn.slice(0, mark);
    if (this.view) this.sync(new Set(recs.filter(r => r.type !== 'attributes').map(r => r.type === 'characterData' ? r.target.parentNode : r.target).filter(Boolean)),
      recs.filter(r => r.type === 'attributes'));
    this.txn = keep; this.firstAttr = new Map();
  }
  mark() { this.flush(); this.firstAttr = new Map(); return this.txn.length; }
  get pending() { this.flush(); return this.txn.length > 0; }
  commit(quiet = false) {
    this.flush();
    if (this.onseal && this.txn.length) { this.onseal(quiet); this.flush(); }
    const ops = this.seal(this.txn);
    this.txn = []; this.firstAttr = new Map();
    if (!ops.length) return false;
    this.undoStack.push(ops); this.redoStack = [];
    if (this.undoStack.length > 300) this.undoStack.shift();
    this.changed();
    return true;
  }
  step(from, to, back) {
    this.commit();
    const ops = from.pop();
    if (!ops) return false;
    this.apply(ops, back);
    this.flush(); this.txn = []; this.firstAttr = new Map();
    to.push(ops);
    if (this.onseal) this.onseal(true);
    this.changed();
    return true;
  }
  undo() { return this.step(this.undoStack, this.redoStack, true); }
  redo() { return this.step(this.redoStack, this.undoStack, false); }
  changed() { this.size = this.measure(); this.dispatchEvent(new Event('change')); }
  get dirty() { return (this.undoStack[this.undoStack.length - 1] || null) !== this.savedTop || this.txn.length > 0; }
  markSaved() { this.savedTop = this.undoStack[this.undoStack.length - 1] || null; }

  // ---------------------------------------------------------- สำเนาสำหรับแสดงผล
  build(src, doc, map) {
    if (src.nodeType === 3 || src.nodeType === 4) return doc.createTextNode(src.data);
    if (src.nodeType !== 1 || !allowed(src)) return null;
    const el = doc.createElementNS(src.namespaceURI, src.localName);
    for (const a of src.attributes) this.copyAttr(src, el, a);
    if (map) { this.s2v.set(src, el); this.v2s.set(el, src); }
    if (src.localName === 'style') el.textContent = viewCss(src.textContent);
    else for (const c of src.childNodes) { const n = this.build(c, doc, map); if (n) el.appendChild(n); }
    return el;
  }
  copyAttr(src, el, a) {
    if (a.namespaceURI === XMLNS) return;
    const v = safeAttr(src, a.name, a.value);
    if (v === null) { el.removeAttributeNS(a.namespaceURI, a.localName); return; }
    try { el.setAttributeNS(a.namespaceURI, a.name, v); } catch { /* ชื่อที่เบราว์เซอร์ไม่รับ: อยู่ในต้นฉบับ ไม่ต้องแสดง */ }
  }
  mount(vdoc, parent) {
    this.vdoc = vdoc; this.vparent = parent;
    this.remount();
  }
  remount() {
    this.flush();
    const v = this.build(this.root, this.vdoc, true);
    v.setAttribute('data-ls-root', '');
    if (this.view) this.view.replaceWith(v); else this.vparent.replaceChildren(v);
    this.view = v;
    this.dispatchEvent(new Event('remount'));
  }
  sync(targets, attrs) {
    let root = false;
    for (const r of attrs) {
      if (r.target === this.root) { root = true; continue; }
      const v = this.s2v.get(r.target);
      if (!v) continue;
      const at = r.target.getAttributeNodeNS(r.attributeNamespace, r.attributeName);
      if (at) this.copyAttr(r.target, v, at); else v.removeAttributeNS(r.attributeNamespace, r.attributeName);
    }
    if (root || targets.has(this.xml)) { this.size = this.measure(); this.remount(); return; }
    for (const t of targets) {
      const v = this.s2v.get(t);
      if (!v || !v.isConnected) continue;
      if (t.localName === 'style') { v.textContent = viewCss(t.textContent); continue; }
      const kids = [];
      for (const c of t.childNodes) { const n = this.build(c, this.vdoc, true); if (n) kids.push(n); }
      v.replaceChildren(...kids);
    }
  }
  v(el) { return this.s2v.get(el); }

  /** SVG ที่กรองแล้วสำหรับวาดเป็นภาพ area = ส่วนของหน้า (หน่วยของหน้า) หรือ null = ทั้งหน้า */
  renderable({w, h, area = null, only = null, background = null, noForeign = false, motion = null, frame = null}) {
    this.flush();
    const d = document.implementation.createDocument(SVG, 'svg', null), out = d.documentElement;
    const map = only ? new Map() : null;
    const r = this.buildPlain(this.root, d, map, noForeign, motion);
    const {box, w: pw, h: ph} = this.size, f = n => G.fmt(n, 6);
    r.setAttribute('data-ls-root', '');
    if (!this.size.hasViewBox) r.setAttribute('viewBox', `0 0 ${f(pw)} ${f(ph)}`);
    if (only) {
      const keep = new Set();
      for (const s of only) { let n = map.get(s); for (let p = n; p; p = p.parentNode) keep.add(p); }
      const tops = new Set(only.map(s => map.get(s)));
      const prune = n => {
        for (const c of [...n.children]) {
          if (tops.has(c)) continue;
          if (keep.has(c)) prune(c); else if (isGraphic(c)) c.remove();
        }
      };
      prune(r);
    }
    out.setAttribute('width', f(w)); out.setAttribute('height', f(h));
    const setRoot = (x, y, ww, hh) => { r.setAttribute('x', f(x)); r.setAttribute('y', f(y)); r.setAttribute('width', f(ww)); r.setAttribute('height', f(hh)); };
    const lock = 'transform:none!important;' + (area ? 'overflow:visible!important;' : 'overflow:hidden!important;');
    r.setAttribute('style', (r.getAttribute('style') || '').replace(/;?\s*$/, ';') + lock);
    setRoot(0, 0, pw, ph);
    const m = pageMatrix(this);          // หน่วยใน viewBox -> หน่วยของหน้า
    const a = frame || (area ? G.mapBox(m, area) : {x: 0, y: 0, width: pw, height: ph});
    out.setAttribute('viewBox', [a.x, a.y, a.width, a.height].map(f).join(' '));
    out.setAttribute('preserveAspectRatio', 'none');
    if (background) {
      const bg = d.createElementNS(SVG, 'rect');
      for (const [k, val] of [['x', a.x], ['y', a.y], ['width', a.width], ['height', a.height]]) bg.setAttribute(k, f(val));
      bg.setAttribute('style', `fill:${background}!important;stroke:none!important;opacity:1!important`);
      out.appendChild(bg);
    }
    out.appendChild(r);
    return new XMLSerializer().serializeToString(out);
  }
  buildPlain(src, d, map, noForeign, motion = null) {
    if (src.nodeType === 3 || src.nodeType === 4) return d.createTextNode(src.data);
    if (motion && src.nodeType === 1 && /^animate/.test(src.localName)) return motion(src, d);
    if (src.nodeType !== 1 || !allowed(src) || (noForeign && src.localName === 'foreignObject')) return null;
    const el = d.createElementNS(src.namespaceURI, src.localName);
    for (const a of src.attributes) this.copyAttr(src, el, a);
    if (map) map.set(src, el);
    if (src.localName === 'style') el.textContent = viewCss(src.textContent);
    else for (const c of src.childNodes) { const n = this.buildPlain(c, d, map, noForeign, motion); if (n) el.appendChild(n); }
    return el;
  }

  // ---------------------------------------------------------- ช่วยแก้เอกสาร
  create(name, attrs = {}) {
    // ไฟล์ที่ใช้คำนำหน้า (<svg:svg>) ให้ชิ้นใหม่ใช้แบบเดียวกัน
    const p = this.root.prefix, el = this.xml.createElementNS(SVG, p ? `${p}:${name}` : name);
    for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, typeof v === 'number' ? G.fmt(v, this.dec) : v);
    return el;
  }
  byId(id) {
    if (!id) return null;
    for (const el of this.xml.getElementsByTagName('*')) if (el.getAttribute('id') === id) return el;
    return null;
  }
  ids() { return new Set([...this.xml.getElementsByTagName('*')].map(e => e.getAttribute('id')).filter(Boolean)); }
  newId(base) { const ids = this.ids(); let n = 1; while (ids.has(base + n)) n++; return base + n; }
  defs() {
    let d = [...this.root.children].find(c => c.localName === 'defs');
    if (!d) { d = this.create('defs'); this.root.insertBefore(d, this.root.firstChild); }
    return d;
  }
}

/** viewBox -> หน่วยของหน้า ตาม preserveAspectRatio */
export function pageMatrix(doc) {
  const {w, h, box, hasViewBox} = doc.size;
  if (!hasViewBox) return G.ID;
  let sx = w / box.width, sy = h / box.height, tx = 0, ty = 0;
  const par = (doc.root.getAttribute('preserveAspectRatio') || 'xMidYMid meet').trim();
  if (!/^(defer\s+)?none/.test(par)) {
    const s = /slice/.test(par) ? Math.max(sx, sy) : Math.min(sx, sy);
    const k = {Min: 0, Mid: 0.5, Max: 1}, m = /x(Min|Mid|Max)Y(Min|Mid|Max)/.exec(par) || [0, 'Mid', 'Mid'];
    tx = (w - box.width * s) * k[m[1]]; ty = (h - box.height * s) * k[m[2]];
    sx = sy = s;
  }
  return [sx, 0, 0, sy, tx - box.x * sx, ty - box.y * sy];
}

// ------------------------------------------------------------ คุณสมบัติ (attribute หรือ style ตามที่ไฟล์ใช้อยู่)
function ruleSets(doc, v, prop) {
  const walk = rules => {
    for (const r of rules) {
      if (r.cssRules && r.media) { if (walk(r.cssRules)) return true; }
      else if (r.selectorText && r.style && r.style.getPropertyValue(prop)) {
        try { if (v.matches(r.selectorText)) return true; } catch { /* ตัวเลือกแปลก */ }
      }
    }
    return false;
  };
  for (const st of doc.view.querySelectorAll('style')) { try { if (st.sheet && walk(st.sheet.cssRules)) return true; } catch { /* ข้าม */ } }
  return false;
}
/** ตั้งค่า prop (null = ลบ) เขียนที่เดิมถ้าไฟล์ใช้ style อยู่ */
export function setProp(doc, el, prop, value) {
  const st = el.getAttribute('style');
  if (st && getDecl(st, prop) !== null) {
    const t = setDecl(st, prop, value);
    if (t) el.setAttribute('style', t); else el.removeAttribute('style');
    if (el.hasAttribute(prop)) { if (value === null) el.removeAttribute(prop); else el.setAttribute(prop, value); }
    return;
  }
  const v = doc.v(el);
  if (value !== null && v && ruleSets(doc, v, prop)) { el.setAttribute('style', setDecl(st, prop, value)); return; }
  if (value === null) el.removeAttribute(prop); else el.setAttribute(prop, value);
}
export function getProp(doc, el, prop) {
  const v = doc.v(el);
  if (!v || !v.isConnected) return '';
  return doc.vdoc.defaultView.getComputedStyle(v).getPropertyValue(prop);
}
/** ชิ้นที่ลงสีได้จริงในสิ่งที่เลือก (ไล่เข้าไปในกลุ่ม) */
export function leaves(els) {
  const out = [];
  const go = n => { if (isContainer(n)) graphicChildren(n).forEach(go); else if (isGraphic(n)) out.push(n); };
  els.forEach(go);
  return out;
}

// ------------------------------------------------------------ สีทั้งรูป
const COLOR_PROPS = ['fill', 'stroke', 'stop-color', 'flood-color', 'lighting-color', 'color'];
const CSS_COLOR = /((?:^|[;{\s])(?:fill|stroke|stop-color|flood-color|lighting-color|color)\s*:\s*)([^;}!]+)/gi;
/** หาทุกที่ที่ระบุสี: visit(ค่า) คืนค่าใหม่เพื่อแทนที่ หรือ undefined */
function eachColor(doc, visit) {
  for (const el of [doc.root, ...doc.root.getElementsByTagName('*')]) {
    if (el.namespaceURI !== SVG) continue;
    if (el.localName === 'style') {
      for (const n of [...el.childNodes]) if (n.nodeType === 3 || n.nodeType === 4) {
        const t = n.data.replace(CSS_COLOR, (all, a, val) => { const r = visit(val.trim()); return r === undefined ? all : a + r; });
        if (t !== n.data) n.data = t;
      }
      continue;
    }
    for (const p of COLOR_PROPS) if (el.hasAttribute(p)) { const r = visit(el.getAttribute(p)); if (r !== undefined) el.setAttribute(p, r); }
    const st = el.getAttribute('style');
    if (st) {
      let hit = false;
      const d = parseStyle(st).map(([k, val]) => {
        if (!COLOR_PROPS.includes(k.toLowerCase())) return [k, val];
        const r = visit(val.replace(/\s*!important$/i, ''));
        if (r === undefined) return [k, val];
        hit = true; return [k, r];
      });
      if (hit) el.setAttribute('style', styleText(d));
    }
  }
}
/** มีชิ้นที่ดำเพราะไม่ได้ระบุสีไหม (ไอคอนส่วนใหญ่เป็นแบบนี้) */
function implicitBlack(doc) {
  for (const el of leaves([doc.root])) {
    if (el.localName === 'image' || el.localName === 'foreignObject' || el.localName === 'line') continue;
    const bv = doc.v(el); let bb; try { bb = bv && bv.getBBox(); } catch { /* ไม่ได้แสดง */ }
    if (!bb || !bb.width || !bb.height) continue;          // เส้นตรงไม่มีพื้นให้เห็น
    if (getProp(doc, el, 'fill') !== 'rgb(0, 0, 0)') continue;
    let n = el, set = false;
    for (; n && n.nodeType === 1; n = n.parentNode) {
      const v = doc.v(n);
      if (n.hasAttribute('fill') || getDecl(n.getAttribute('style'), 'fill') !== null || (v && ruleSets(doc, v, 'fill'))) { set = true; break; }
    }
    if (!set) return true;
  }
  return false;
}
export function documentColors(doc) {
  const m = new Map();
  eachColor(doc, v => {
    const c = /^currentcolor$/i.test(v) ? {hex: 'currentColor'} : parseColor(v);
    if (c && c.a !== 0) m.set(c.hex, (m.get(c.hex) || 0) + 1);
  });
  if (doc.root.getElementsByTagName('*').length < 3000 && implicitBlack(doc)) m.set('#000000', (m.get('#000000') || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]).map(([hex, n]) => ({hex, n}));
}
export function replaceColor(doc, from, to) {
  const implicit = from === '#000000' && implicitBlack(doc);
  eachColor(doc, v => {
    if (from === 'currentColor') return /^currentcolor$/i.test(v) ? to : undefined;
    const c = parseColor(v);
    if (!c || c.hex !== from || c.a === 0) return undefined;
    return c.a < 1 ? to + Math.round(c.a * 255).toString(16).padStart(2, '0') : to;
  });
  if (implicit) doc.root.setAttribute('fill', to);
}

// ------------------------------------------------------------ เฉดสี
export const paintId = v => (/^url\(\s*["']?[^"')]*#([^"')]+)/.exec(v || '') || [])[1] || null;
export const isGradient = el => !!el && /^(linear|radial)Gradient$/.test(el.localName);
export function gradientStops(doc, g) {
  for (let n = g, k = 0; n && k < 10; k++) {
    const s = [...n.children].filter(c => c.localName === 'stop');
    if (s.length) return s.map(e => {
      const c = parseColor(getDecl(e.getAttribute('style'), 'stop-color') ?? e.getAttribute('stop-color') ?? '#000') || {hex: '#000000', a: 1};
      const o = parseFloat(getDecl(e.getAttribute('style'), 'stop-opacity') ?? e.getAttribute('stop-opacity') ?? '1');
      const off = e.getAttribute('offset') || '0';
      return {hex: c.hex, a: c.a * (isFinite(o) ? o : 1), off: Math.max(0, Math.min(1, parseFloat(off) / (off.includes('%') ? 100 : 1) || 0))};
    });
    n = doc.byId(getHref(n).replace(/^#/, ''));
  }
  return [];
}
export function writeStops(doc, g, stops) {
  [...g.children].filter(c => c.localName === 'stop').forEach(c => c.remove());
  for (const s of stops) g.appendChild(doc.create('stop', {offset: G.fmt(s.off, 4), 'stop-color': s.hex, 'stop-opacity': s.a < 1 ? G.fmt(s.a, 3) : null}));
}
/** เฉดสีที่แก้ได้โดยไม่กระทบชิ้นอื่น (ถ้าใช้ร่วมกัน ทำสำเนาให้ชิ้นนี้) */
export function ownGradient(doc, el, prop) {
  const id = paintId(getProp(doc, el, prop)), g = doc.byId(id);
  if (!isGradient(g)) return null;
  const uses = [...doc.xml.getElementsByTagName('*')].filter(n => getHref(n) === '#' + id ||
    [...n.attributes].some(a => a.value.includes('url(') && new RegExp(`#${id.replace(/[^\w-]/g, '\\$&')}["')]`).test(a.value))).length;
  const inherits = /^#/.test(getHref(g));
  if (uses <= 1 && !inherits) return g;
  const n = g.cloneNode(true), chain = [];
  for (let p = doc.byId(getHref(g).slice(1)), k = 0; p && k < 10; k++) { chain.push(p); p = doc.byId(getHref(p).slice(1)); }
  for (const p of chain) for (const a of p.attributes)
    if (a.localName !== 'id' && a.localName !== 'href' && !n.hasAttribute(a.name) && !a.namespaceURI && p.localName === n.localName) n.setAttribute(a.name, a.value);
  n.removeAttribute('href'); n.removeAttributeNS(XLINK, 'href');
  writeStops(doc, n, gradientStops(doc, g));
  n.setAttribute('id', doc.newId('gradient'));
  g.parentNode.insertBefore(n, g.nextSibling);
  setProp(doc, el, prop, `url(#${n.getAttribute('id')})`);
  return n;
}
export function newGradient(doc, el, prop, kind, stops) {
  const id = doc.newId('gradient');
  const g = doc.create(kind + 'Gradient', kind === 'linear' ? {id, x1: '0', y1: '0', x2: '0', y2: '1'} : {id});
  writeStops(doc, g, stops);
  doc.defs().appendChild(g);
  setProp(doc, el, prop, `url(#${id})`);
  return g;
}
