// พื้นที่วาด: iframe ที่แสดงรูป (ห้ามสคริปต์) + ชั้นมือจับด้านบน + ซูม/เลื่อน
import * as G from './geom.js';
import {pageMatrix, isGraphic} from './doc.js';
import {toRoot, localBox, parentToRoot} from './edit.js';

export class Stage {
  constructor(host) {
    this.host = host;
    this.page = document.createElement('div'); this.page.className = 'page';
    this.frame = document.createElement('iframe');
    this.frame.setAttribute('sandbox', 'allow-same-origin');   // ไม่มี allow-scripts: สคริปต์ในไฟล์ทำงานไม่ได้
    this.frame.tabIndex = -1; this.frame.setAttribute('aria-hidden', 'true');
    this.over = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.over.classList.add('overlay');
    this.pad = document.createElement('div'); this.pad.className = 'pad';
    host.append(this.page, this.frame, this.over, this.pad);
    this.z = 1; this.x = 0; this.y = 0; this.doc = null; this.locked = new WeakSet(); this.fitted = true;
    this.onview = () => {};
    new ResizeObserver(() => { if (this.doc) { if (this.fitted) this.fit(); else this.place(); } }).observe(host);
  }
  load(doc) {
    this.stop();
    this.doc = doc; this.locked = new WeakSet();
    const d = this.frame.contentDocument;
    d.documentElement.replaceChildren(d.createElement('head'), d.createElement('body'));
    const st = d.createElement('style');
    st.textContent = 'html,body{margin:0;height:100%;overflow:hidden;background:transparent}' +
      '*{animation:none!important;transition:none!important}';
    d.head.appendChild(st);
    doc.addEventListener('remount', () => this.place());
    doc.addEventListener('change', () => this.place());
    doc.mount(d, d.body);
    this.fit();
  }
  get w() { return this.host.clientWidth; }
  get h() { return this.host.clientHeight; }
  place() {
    const {doc, z} = this; if (!doc || !doc.view) return;
    const {w, h, hasViewBox} = doc.size;
    for (const v of [doc.view, this.show]) if (v) { if (!hasViewBox) v.setAttribute('viewBox', `0 0 ${w} ${h}`); for (const [k, val] of Object.entries({position: 'absolute', left: this.x + 'px', top: this.y + 'px', width: w * z + 'px', height: h * z + 'px',
      'min-width': '0', 'max-width': 'none', 'min-height': '0', 'max-height': 'none', margin: '0', padding: '0', border: '0', display: 'block', overflow: 'visible', transform: 'none', 'box-sizing': 'content-box'})) v.style.setProperty(k, val, 'important'); }
    Object.assign(this.page.style, {left: this.x + 'px', top: this.y + 'px', width: w * z + 'px', height: h * z + 'px'});
    this.onview();
  }
  /** เล่นการเคลื่อนไหวในกรอบแยกที่ห้ามสคริปต์เหมือนกัน รูปที่แก้อยู่ไม่ถูกแตะ */
  play(motion) {
    this.stop(); const f = this.player = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-same-origin'); f.tabIndex = -1; f.setAttribute('aria-hidden', 'true'); this.frame.after(f);
    const d = f.contentDocument; d.documentElement.replaceChildren(d.createElement('head'), d.createElement('body'));
    const st = d.createElement('style'); st.textContent = 'html,body{margin:0;height:100%;overflow:hidden;background:transparent}*{animation:none!important;transition:none!important}'; d.head.appendChild(st);
    this.doc.flush(); this.show = this.doc.buildPlain(this.doc.root, d, null, false, motion); this.show.setAttribute('data-ls-root', ''); this.host.classList.add('playing'); this.place(); d.body.appendChild(this.show);
  }
  stop() { if (!this.player) return false; this.player.remove(); this.player = this.show = null; this.host.classList.remove('playing'); return true; }
  fit(box = null) {
    if (!this.doc) return;
    const pw = this.doc.size.w, ph = this.doc.size.h, m = 48;
    const b = box ? G.mapBox(pageMatrix(this.doc), box) : {x: 0, y: 0, width: pw, height: ph};
    const z = Math.min((this.w - 2 * m) / Math.max(b.width, 1e-6), (this.h - 2 * m) / Math.max(b.height, 1e-6));
    this.z = this.limit(z > 0 ? z : 1);
    this.x = (this.w - b.width * this.z) / 2 - b.x * this.z; this.y = (this.h - b.height * this.z) / 2 - b.y * this.z;
    this.fitted = !box;
    this.place();
  }
  limit(z) { const m = Math.max(this.doc.size.w, this.doc.size.h); return Math.min(Math.max(z, 16 / m), Math.max(64, 6000 / m * 8), 60000 / m); }
  zoomAt(k, p = {x: this.w / 2, y: this.h / 2}) {
    const z = this.limit(this.z * k); k = z / this.z;
    this.x = p.x - (p.x - this.x) * k; this.y = p.y - (p.y - this.y) * k; this.z = z; this.fitted = false;
    this.place();
  }
  pan(dx, dy) { this.x += dx; this.y += dy; this.fitted = false; this.place(); }

  /** หน่วยของหน้า(viewBox) -> พิกเซลบนจอ */
  get m() { return G.mul([this.z, 0, 0, this.z, this.x, this.y], pageMatrix(this.doc)); }
  toRoot(p) { return G.apply(G.inv(this.m), p); }
  toScreen(p) { return G.apply(this.m, p); }
  /** พิกเซลต่อหนึ่งหน่วย */
  get unit() { return Math.sqrt(Math.abs(G.det(this.m))); }
  matrixOf(el) { const t = toRoot(this.doc, el); return t && G.mul(this.m, t); }
  /** สี่มุมของกรอบชิ้นบนจอ (เอียงตามชิ้น) */
  quad(el) {
    const b = localBox(this.doc, el);
    const t = el.localName === 'svg' ? parentToRoot(this.doc, el) : toRoot(this.doc, el);
    return b && t ? G.corners(b).map(p => G.apply(G.mul(this.m, t), p)) : null;
  }

  isLocked(el) { for (let n = el; n && n.nodeType === 1; n = n.parentNode) if (this.locked.has(n)) return true; return false; }
  /** ชิ้นต้นฉบับที่อยู่ใต้จุดบนจอ (ลึกสุด) เผื่อระยะให้เส้นบาง และคลิกในรูปที่ไม่ลงสีได้ */
  hit(p) {
    const d = this.frame.contentDocument, off = [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3], [5, 5], [-5, 5], [5, -5], [-5, -5]];
    for (const [dx, dy] of off) for (const n of d.elementsFromPoint(p.x + dx, p.y + dy)) {
      const e = this.source(n);
      if (e && !this.isLocked(e)) return e;
    }
    let best = null, area = Infinity;
    const all = this.doc.view.querySelectorAll('path,rect,circle,ellipse,polygon,polyline');
    if (all.length < 4000) for (const v of all) {
      const e = this.doc.v2s.get(v);
      if (!e || this.isLocked(e) || !v.getClientRects().length || v.closest('defs,clipPath,mask,pattern,marker,symbol')) continue;
      const r = v.getBoundingClientRect();
      if (p.x < r.left || p.x > r.right || p.y < r.top || p.y > r.bottom || r.width * r.height >= area) continue;
      const m = v.getScreenCTM(), i = m && G.inv(G.fromDOM(m)); if (!i) continue;
      const q = this.doc.view.createSVGPoint(), l = G.apply(i, p); q.x = l.x; q.y = l.y;
      if (v.isPointInFill && v.isPointInFill(q)) { best = e; area = r.width * r.height; }
    }
    return best;
  }
  source(v) {
    let s = null;
    for (let n = v; n && !s; n = n.parentNode) s = this.doc.v2s.get(n);
    while (s && s !== this.doc.root && !(isGraphic(s) )) s = s.parentNode;
    return s && s !== this.doc.root && s.nodeType === 1 ? s : null;
  }
}
