// เครื่องมือบนพื้นที่วาด: เลือก แก้จุด วาดรูปทรง ปากกา ข้อความ
import * as G from './geom.js';
import {isContainer, isGraphic, graphicChildren, SHAPES} from './doc.js';
import * as E from './edit.js';
import {t} from './i18n.js';
import {toast} from './ui.js';

const near = (a, b, r = 9) => Math.abs(a.x - b.x) <= r && Math.abs(a.y - b.y) <= r;
const mid = (a, b) => ({x: (a.x + b.x) / 2, y: (a.y + b.y) / 2});
const poly = (pts, cls) => `<polygon class="${cls}" points="${pts.map(p => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ')}"/>`;
const box = (p, cls, r = 4.5) => `<rect class="${cls}" x="${(p.x - r).toFixed(1)}" y="${(p.y - r).toFixed(1)}" width="${2 * r}" height="${2 * r}" rx="1.5"/>`;
const dot = (p, cls, r = 4.5) => `<circle class="${cls}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}"/>`;
const line = (a, b, cls) => `<line class="${cls}" x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}"/>`;

export class Tools {
  constructor(app) {
    this.app = app; this.st = app.stage; this.name = 'select'; this.drag = null; this.guides = []; this.marquee = null;
    this.edit = null;            // เครื่องมือแก้จุด {el, subs, sel:Set}
    this.pen = null; this.space = false; this.hover = null;
    const pad = this.st.pad;
    pad.addEventListener('pointerdown', e => this.down(e));
    pad.addEventListener('pointermove', e => this.move(e));
    pad.addEventListener('pointerup', e => this.up(e));
    pad.addEventListener('pointercancel', () => this.cancel());
    pad.addEventListener('dblclick', e => this.dbl(e));
    pad.addEventListener('contextmenu', e => { e.preventDefault(); this.context(e); });
    pad.addEventListener('wheel', e => {
      e.preventDefault(); if (!this.doc) return;
      const k = e.deltaMode === 1 ? 32 : 1;
      if (e.shiftKey && !e.ctrlKey) this.st.pan(-(e.deltaY || e.deltaX) * k, 0);
      else this.st.zoomAt(Math.exp(-Math.max(-240, Math.min(240, e.deltaY * k)) * 0.0018), this.pos(e));
    }, {passive: false});
    this.st.onview = () => { this.draw(); app.onview(); };
  }
  get doc() { return this.app.doc; }
  get sel() { return this.app.sel; }
  pos(e) { const r = this.st.host.getBoundingClientRect(); return {x: e.clientX - r.left, y: e.clientY - r.top}; }

  set(name) {
    if (name !== 'pen' && this.pen) this.finishPen();
    this.name = name; this.edit = null; this.guides = []; this.hover = null;
    if (name === 'node') this.startEdit(this.sel.length === 1 ? this.sel[0] : null);
    this.st.pad.dataset.tool = name;
    this.app.ontool(); this.draw();
  }

  // ---------------------------------------------------------- เหตุการณ์เมาส์
  down(e) {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    if (!this.doc || this.drag) return;
    const p = this.pos(e);
    e.preventDefault();
    this.st.pad.setPointerCapture(e.pointerId);
    if (e.button === 1 || (e.button === 0 && this.space)) {
      let last = p; this.st.pad.classList.add('panning');
      this.drag = {move: q => { this.st.pan(q.x - last.x, q.y - last.y); last = q; }, up: () => this.st.pad.classList.remove('panning')};
      return;
    }
    if (e.button !== 0) return;
    this.start = p; this.moved = false;
    this.drag = this.name === 'select' ? this.downSelect(p, e) : this.name === 'node' ? this.downNode(p, e)
      : this.name === 'pen' ? this.downPen(p, e) : this.name === 'text' ? this.downText(p) : this.downShape(p, e);
  }
  move(e) {
    const p = this.pos(e); this.last = p;
    if (this.drag) {
      if (!this.moved && this.start && Math.hypot(p.x - this.start.x, p.y - this.start.y) < 3 && !this.drag.now) return;
      this.moved = true;
      this.drag.move && this.drag.move(p, e);
      return;
    }
    if (!this.doc) return;
    if (this.pen) { this.pen.cur = this.snapPoint(p, e); this.draw(); }
    this.st.pad.style.cursor = this.cursor(p);
  }
  up(e) {
    const d = this.drag; if (!d) return;
    this.drag = null; this.guides = []; this.marquee = null;
    if (d.up) d.up(this.pos(e), e, this.moved);
    this.start = null; this.draw();
  }
  cancel() {
    const d = this.drag; if (!d) return false;
    this.drag = null; this.guides = []; this.marquee = null; this.start = null;
    if (d.cancel) d.cancel(); else this.doc.rollback();
    this.st.pad.classList.remove('panning'); this.app.clean(); this.draw(); return true;
  }

  // ---------------------------------------------------------- เลือก
  /** ขึ้นไปหาชิ้นระดับที่กำลังทำงาน ออกจากกลุ่มเองเมื่อคลิกข้างนอก */
  climb(el) {
    const app = this.app;
    if (!app.scope.contains(el) || el === app.scope) app.scope = app.homeScope();
    while (!app.scope.contains(el) || el === app.scope) { if (app.scope === this.doc.root) return null; app.scope = app.scope.parentNode; }
    let n = el;
    while (n.parentNode !== app.scope) n = n.parentNode;
    return isGraphic(n) ? n : null;
  }
  downSelect(p, e) {
    const h = this.handleAt(p);
    if (h) return h.kind === 'rotate' ? this.dragRotate(h) : this.dragScale(h);
    const deep = this.st.hit(p);
    let target = deep && (e.ctrlKey || e.metaKey) ? deep : deep && this.climb(deep);
    if (target && (e.ctrlKey || e.metaKey)) this.app.scope = target.parentNode;
    if (!target) {
      // ลากในกรอบที่เลือกอยู่ก็ย้ายได้ แม้ไม่โดนเส้น
      if (this.sel.length && !e.shiftKey && this.inSel(p)) { const d = this.dragMove(p); return {...d, up: (q, ev, moved) => { if (moved) d.up(); else this.app.select([]); }}; }
      const keep = e.shiftKey ? [...this.sel] : [];
      if (!keep.length) this.app.select([]);
      return {move: q => { this.marquee = [p, q]; this.draw(); }, up: (q, ev, moved) => {
        if (!moved) return;
        const r = G.boundsOf([p, q]), inside = graphicChildren(this.app.scope).filter(el => {
          if (this.st.isLocked(el) || !this.app.visible(el)) return false;
          const c = this.st.quad(el); if (!c) return false;
          const b = G.boundsOf(c);
          return b.x >= r.x && b.y >= r.y && b.x + b.width <= r.x + r.width && b.y + b.height <= r.y + r.height;
        });
        this.app.select([...new Set([...keep, ...inside])]);
      }, cancel: () => {}};
    }
    const had = this.sel.includes(target);
    if (e.shiftKey) this.app.select(had ? this.sel.filter(x => x !== target) : [...this.sel, target]);
    else if (!had) this.app.select([target]);
    if (!this.sel.includes(target)) return {};
    const d = this.dragMove(p);
    return {...d, up: (q, ev, moved) => { if (moved) d.up(); else if (had && !e.shiftKey && this.sel.length > 1) this.app.select([target]); }};
  }
  inSel(p) {
    return this.sel.some(el => { const q = this.st.quad(el); if (!q) return false; let s = 0;
      for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4], c = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); if (c) { if (s && Math.sign(c) !== s) return false; s = Math.sign(c); } }
      return s !== 0; });
  }
  /** เส้นที่จับได้: ขอบและกลางของหน้า กับชิ้นอื่นในระดับเดียวกัน (พิกัดหน้า) */
  snapLines(skip) {
    const add = b => { X.push(b.x, b.x + b.width / 2, b.x + b.width); Y.push(b.y, b.y + b.height / 2, b.y + b.height); }, X = [], Y = [];
    add(this.doc.size.box);
    const others = graphicChildren(this.app.scope).filter(e => !skip.includes(e) && this.app.visible(e));
    if (others.length <= 200) others.forEach(e => { const b = E.rootBox(this.doc, e); if (b && (b.width || b.height)) add(b); });
    return {X, Y};
  }
  snap(vals, lines, off) {
    let best = null;
    const tol = 6 / this.st.unit;
    if (!off && this.app.set.snap) for (const v of vals) for (const l of lines) { const d = l - v; if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = {d, l}; }
    return best;
  }
  /** ปัดให้ได้เลขสวยตามระดับซูม */
  round(v) { const u = 10 ** Math.ceil(Math.log10(0.9 / this.st.unit)); return Math.round(v / u) * u; }
  snapPoint(p, e, lines) {
    const q = this.st.toRoot(p); this.guides = [];
    lines = lines || this.snapLines([]);
    const sx = this.snap([q.x], lines.X, e && e.altKey), sy = this.snap([q.y], lines.Y, e && e.altKey);
    if (sx) this.guides.push({x: sx.l}); if (sy) this.guides.push({y: sy.l});
    return {x: sx ? sx.l : this.round(q.x), y: sy ? sy.l : this.round(q.y)};
  }
  dragMove(p) {
    const els = [...this.sel], b0 = E.rootBoxAll(this.doc, els), lines = this.snapLines(els), a = this.st.toRoot(p);
    return {move: (q, e) => {
      this.doc.rollback();
      const r = this.st.toRoot(q); let dx = r.x - a.x, dy = r.y - a.y;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      this.guides = [];
      if (b0) {
        const sx = this.snap([b0.x + dx, b0.x + dx + b0.width / 2, b0.x + dx + b0.width], lines.X, e.altKey);
        const sy = this.snap([b0.y + dy, b0.y + dy + b0.height / 2, b0.y + dy + b0.height], lines.Y, e.altKey);
        if (sx) { dx += sx.d; this.guides.push({x: sx.l}); } else if (dx) dx = this.round(b0.x + dx) - b0.x;
        if (sy) { dy += sy.d; this.guides.push({y: sy.l}); } else if (dy) dy = this.round(b0.y + dy) - b0.y;
      }
      els.forEach(el => E.transformBy(this.doc, el, G.translate(dx, dy)));
      this.doc.flush(); this.draw(); this.app.onlive();
    }, up: () => this.doc.commit()};
  }

  // ---------------------------------------------------------- มือจับย่อขยาย/หมุน
  frameQuad() {
    if (!this.sel.length) return null;
    if (this.sel.length === 1) return this.st.quad(this.sel[0]);
    const b = E.rootBoxAll(this.doc, this.sel);
    return b && G.corners(b).map(p => this.st.toScreen(p));
  }
  handles() {
    const q = this.frameQuad(); if (!q || this.name !== 'select' || (this.sel.length === 1 && this.st.isLocked(this.sel[0]))) return [];
    const w = Math.hypot(q[1].x - q[0].x, q[1].y - q[0].y), h = Math.hypot(q[3].x - q[0].x, q[3].y - q[0].y), out = [];
    const c = mid(q[0], q[2]), flat = w < 1 || h < 1;
    const top = mid(q[0], q[1]);
    let u = {x: top.x - c.x, y: top.y - c.y}; const l = Math.hypot(u.x, u.y);
    if (l < 1) { const vx = q[1].x - q[0].x, vy = q[1].y - q[0].y, n = Math.hypot(vx, vy) || 1; u = {x: vy / n, y: -vx / n}; } else { u.x /= l; u.y /= l; }
    if (this.sel.every(e => e.localName !== 'svg')) out.push({kind: 'rotate', p: {x: top.x + u.x * 26, y: top.y + u.y * 26}, top, c});
    // fx,fy = ตำแหน่งบนกรอบ 0..1
    for (const [fx, fy] of [[0, 0], [1, 0], [1, 1], [0, 1]]) if (!flat) out.push({kind: 'scale', fx, fy, p: q[[0, 1, 3, 2][fx + 2 * fy]]});
    if (w > 28 || (flat && w >= 1)) for (const fy of h < 1 ? [0.5] : [0, 1]) { if (h >= 1) out.push({kind: 'scale', fx: 0.5, fy, p: fy ? mid(q[3], q[2]) : top}); }
    if (h > 28 || (flat && h >= 1)) for (const fx of w < 1 ? [0.5] : [0, 1]) { if (w >= 1) out.push({kind: 'scale', fx, fy: 0.5, p: fx ? mid(q[1], q[2]) : mid(q[0], q[3])}); }
    if (flat && w >= 1) out.push({kind: 'scale', fx: 0, fy: 0.5, p: q[0]}, {kind: 'scale', fx: 1, fy: 0.5, p: q[1]});
    if (flat && h >= 1) out.push({kind: 'scale', fx: 0.5, fy: 0, p: q[0]}, {kind: 'scale', fx: 0.5, fy: 1, p: q[3]});
    return out;
  }
  handleAt(p) { return this.handles().find(h => near(h.p, p)); }
  dragScale(h) {
    const doc = this.doc;
    doc.commit();
    if (this.sel.length === 1 && this.sel[0].localName === 'circle' && (h.fx === 0.5 || h.fy === 0.5)) this.app.select([E.circleToEllipse(doc, this.sel[0])], true);
    const mark = doc.mark(), els = [...this.sel], one = els.length === 1 ? els[0] : null;
    // ชิ้นเดียว: คิดในพิกัดของชิ้น (กรอบเอียงได้) หลายชิ้น: คิดในพิกัดหน้า
    const T = one ? (one.localName === 'svg' ? E.parentToRoot(doc, one) : E.toRoot(doc, one)) : G.ID;
    const b = one ? E.localBox(doc, one) : E.rootBoxAll(doc, els);
    const Ti = T && G.inv(T); if (!Ti || !b) return {};
    const keepDefault = !one || !SHAPES.has(one.localName) || one.localName === 'circle' || one.localName === 'path';
    const lines = this.snapLines(els), axis = Math.abs(T[1]) < 1e-9 && Math.abs(T[2]) < 1e-9;
    return {move: (q, e) => {
      doc.rollback(mark);
      let r = axis ? this.snapPoint(q, e, {X: h.fx === 0.5 ? [] : lines.X, Y: h.fy === 0.5 ? [] : lines.Y}) : this.st.toRoot(q);
      r = G.apply(Ti, r);
      const a = {x: b.x + b.width * (e.altKey ? 0.5 : 1 - h.fx), y: b.y + b.height * (e.altKey ? 0.5 : 1 - h.fy)};
      const span = (f, o, size) => (f - (e.altKey ? 0.5 : 1 - f)) * size;
      let sx = h.fx === 0.5 || !b.width ? 1 : (r.x - a.x) / span(h.fx, 0, b.width), sy = h.fy === 0.5 || !b.height ? 1 : (r.y - a.y) / span(h.fy, 0, b.height);
      const side = h.fx === 0.5 || h.fy === 0.5, keep = !side && (keepDefault !== e.shiftKey);
      if (keep) { const s = Math.abs(sx) > Math.abs(sy) ? Math.abs(sx) : Math.abs(sy); sx = s * (Math.sign(sx) || 1); sy = s * (Math.sign(sy) || 1); this.guides = []; }
      const min = 1e-3; if (Math.abs(sx) < min) sx = min; if (Math.abs(sy) < min) sy = min;
      const D = G.mul(T, G.mul(G.scaleAt(sx, sy, a), Ti));
      els.forEach(el => E.transformBy(doc, el, D, {keepStroke: !this.app.set.scaleStroke}));
      doc.flush(); this.draw(); this.app.onlive();
    }, up: () => doc.commit(), cancel: () => { doc.rollback(); }};
  }
  dragRotate(h) {
    const doc = this.doc, els = [...this.sel], c = this.st.toRoot(h.c), a0 = Math.atan2(h.p.y - h.c.y, h.p.x - h.c.x);
    const base = this.app.angle();
    return {move: (q, e) => {
      doc.rollback();
      let d = (Math.atan2(q.y - h.c.y, q.x - h.c.x) - a0) * 180 / Math.PI;
      const step = e.shiftKey ? 15 : 1; d = Math.round((base + d) / step) * step - base;
      for (const k of [0, 90, 180, -90, -180, 270]) if (!e.altKey && Math.abs(base + d - k) <= 2) d = k - base;
      els.forEach(el => E.transformBy(doc, el, G.rotateAt(d, c)));
      doc.flush(); this.draw(); this.app.onlive();
    }, up: () => doc.commit()};
  }

  // ---------------------------------------------------------- วาดรูปทรง
  insertPoint() { const s = this.app.scope; return this.doc.root.contains(s) ? s : this.doc.root; }
  place(el, select = true) {
    const parent = this.insertPoint(); parent.appendChild(el); this.doc.flush();
    const T = E.toRoot(this.doc, parent), i = parent !== this.doc.root && T && G.inv(T);
    if (i && i.some((v, k) => Math.abs(v - G.ID[k]) > 1e-9)) E.setMatrix(el, i);
    this.doc.flush();
    if (select) this.app.select([el], true);
  }
  downShape(p, e) {
    const doc = this.doc, kind = this.name, lines = this.snapLines([]);
    doc.commit();
    const a = this.snapPoint(p, e, lines);
    let el = null;
    return {move: (q, ev) => {
      doc.rollback(); el = null;
      let b = this.snapPoint(q, ev, lines), o = a;
      if (kind === 'line') {
        if (ev.shiftKey) { const an = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / (Math.PI / 4)) * Math.PI / 4, l = Math.hypot(b.x - a.x, b.y - a.y); b = {x: a.x + l * Math.cos(an), y: a.y + l * Math.sin(an)}; }
        el = doc.create('line', {x1: a.x, y1: a.y, x2: b.x, y2: b.y, ...this.app.linePaint()});
      } else {
        if (ev.shiftKey) { const s = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)); b = {x: a.x + s * (Math.sign(b.x - a.x) || 1), y: a.y + s * (Math.sign(b.y - a.y) || 1)}; }
        if (ev.altKey) o = {x: 2 * a.x - b.x, y: 2 * a.y - b.y};
        const r = G.boundsOf([o, b]); if (!(r.width > 0) || !(r.height > 0)) { this.draw(); return; }
        el = kind === 'rect' ? doc.create('rect', {x: r.x, y: r.y, width: r.width, height: r.height, ...this.app.shapePaint()})
          : Math.abs(r.width - r.height) < 1e-9 ? doc.create('circle', {cx: r.x + r.width / 2, cy: r.y + r.height / 2, r: r.width / 2, ...this.app.shapePaint()})
            : doc.create('ellipse', {cx: r.x + r.width / 2, cy: r.y + r.height / 2, rx: r.width / 2, ry: r.height / 2, ...this.app.shapePaint()});
      }
      this.place(el); this.draw();
    }, up: (q, ev, moved) => {
      if (el) { doc.commit(); this.set('select'); this.app.select([el]); }
      else if (!moved) { const hit = this.st.hit(p), c = hit && this.climb(hit); this.set('select'); this.app.select(c ? [c] : []); }
    }};
  }
  downText(p) {
    return {up: () => {
      const q = this.snapPoint(p, null), doc = this.doc, size = this.app.textSize();
      const el = doc.create('text', {x: q.x, y: q.y, 'font-family': 'sans-serif', 'font-size': size, fill: this.app.set.fill === 'none' ? '#1c2230' : this.app.set.fill});
      el.textContent = t('ข้อความ');
      this.guides = [];
      this.place(el); doc.commit(); this.set('select'); this.app.select([el]); this.app.focusText();
    }};
  }

  // ---------------------------------------------------------- ปากกา
  downPen(p, e) {
    const q = this.snapPoint(p, e);
    if (this.pen) {
      const f = this.pen.nodes[0];
      if (this.pen.nodes.length > 1 && near(this.st.toScreen(f), p)) {
        return {now: true, move: (r, ev) => { if (Math.hypot(r.x - p.x, r.y - p.y) > 4) { const m = this.st.toRoot(r); f.i = {x: 2 * f.x - m.x, y: 2 * f.y - m.y}; } this.draw(); }, up: () => { this.pen.closed = true; this.finishPen(); }, cancel: () => {}};
      }
    } else this.pen = {closed: false, nodes: [], cur: null};
    const n = {x: q.x, y: q.y, i: null, o: null}; this.pen.nodes.push(n); this.draw();
    return {move: r => { const m = this.st.toRoot(r); n.o = {x: m.x, y: m.y}; n.i = {x: 2 * n.x - m.x, y: 2 * n.y - m.y}; this.pen.cur = null; this.draw(); }, up: () => {}, cancel: () => { this.pen = null; }};
  }
  finishPen() {
    const pen = this.pen; this.pen = null; this.guides = [];
    if (!pen || pen.nodes.length < 2) { this.draw(); return; }
    this.doc.commit();
    if (!pen.closed) { pen.nodes[0].i = null; pen.nodes[pen.nodes.length - 1].o = null; }
    const el = this.doc.create('path', {d: G.nodesToD([pen], Math.max(2, this.doc.dec)), ...(pen.closed ? this.app.shapePaint() : this.app.linePaint())});
    this.place(el); this.doc.commit(); this.set('select'); this.app.select([el]);
  }

  // ---------------------------------------------------------- แก้จุด
  startEdit(el) {
    if (el && !SHAPES.has(el.localName)) { if (isContainer(el) || el.localName === 'text') toast(t('ดับเบิลคลิกเข้าไปในกลุ่ม แล้วเลือกรูปที่จะแก้จุด')); el = null; }
    this.edit = el ? {el, subs: G.toNodes(G.toSegs(E.shapeRaw(this.doc, el))), sel: new Set()} : null;
    this.app.onnodes(); this.draw();
  }
  /** อ่านจุดใหม่หลังย้อน/ทำซ้ำหรือแก้จากแผงข้าง */
  refreshEdit() {
    if (!this.edit) return;
    if (!this.doc.root.contains(this.edit.el)) { const s = this.sel.length === 1 && SHAPES.has(this.sel[0].localName) ? this.sel[0] : null; this.edit = null; if (s) this.startEdit(s); return; }
    const old = this.edit.sel, subs = G.toNodes(G.toSegs(E.shapeRaw(this.doc, this.edit.el)));
    this.edit.subs = subs; this.edit.sel = new Set([...old].filter(k => { const [i, j] = k.split(':').map(Number); return subs[i] && subs[i].nodes[j]; }));
  }
  writeNodes(commit) {
    const ed = this.edit, was = ed.el, subs = ed.subs;
    ed.el = E.toPath(this.doc, ed.el, G.nodesToD(subs, Math.max(3, this.doc.dec)));
    this.doc.flush();
    if (ed.el !== was) { this.app.sel = [ed.el]; }
    if (commit) this.doc.commit();
    this.draw();
  }
  nodeAt(p) {
    const ed = this.edit; if (!ed) return null;
    const M = this.st.matrixOf(ed.el); if (!M) return null;
    const S = q => G.apply(M, q);
    for (const [si, s] of ed.subs.entries()) for (const [ni, n] of s.nodes.entries()) if (this.showHandles(si, ni))
      for (const w of ['o', 'i']) if (n[w] && near(S(n[w]), p, 7)) return {si, ni, w};
    for (const [si, s] of ed.subs.entries()) for (const [ni, n] of s.nodes.entries()) if (near(S(n), p, 7)) return {si, ni, w: null};
    return null;
  }
  showHandles(si, ni) {
    const ed = this.edit, len = ed.subs[si].nodes.length;
    return [ni, (ni + 1) % len, (ni - 1 + len) % len].some(k => ed.sel.has(si + ':' + k));
  }
  downNode(p, e) {
    const ed = this.edit, h = this.nodeAt(p), doc = this.doc;
    if (!h) {
      const hit = this.st.hit(p);
      if (hit && SHAPES.has(hit.localName) && (!ed || hit !== ed.el)) { this.app.scope = hit.parentNode; this.app.select([hit]); this.startEdit(hit); return {}; }
      if (!ed) return {};
      if (!e.shiftKey) ed.sel.clear();
      this.draw(); this.app.onnodes();
      return {move: q => { this.marquee = [p, q]; this.draw(); }, up: (q, ev, moved) => {
        if (moved) { const r = G.boundsOf([p, q]), M = this.st.matrixOf(ed.el);
          ed.subs.forEach((s, si) => s.nodes.forEach((n, ni) => { const c = G.apply(M, n); if (c.x >= r.x && c.x <= r.x + r.width && c.y >= r.y && c.y <= r.y + r.height) ed.sel.add(si + ':' + ni); })); }
        this.app.onnodes();
      }, cancel: () => {}};
    }
    const key = h.si + ':' + h.ni;
    if (!h.w) {
      if (e.shiftKey) { if (ed.sel.has(key)) ed.sel.delete(key); else ed.sel.add(key); } else if (!ed.sel.has(key)) { ed.sel.clear(); ed.sel.add(key); }
      this.app.onnodes();
    }
    this.draw();
    doc.commit();
    const el0 = ed.el, orig = structuredClone(ed.subs), M = G.inv(this.st.matrixOf(ed.el)), n0 = orig[h.si].nodes[h.ni], smooth = G.isSmooth(n0), P = G.inv(E.toRoot(doc, ed.el));
    const T = E.toRoot(doc, ed.el), axisFree = this.snapLines([]);
    return {move: (q, ev) => {
      doc.rollback();
      ed.el = el0; this.app.sel = [el0];           // รูปทรงที่ถูกแปลงเป็น path กลับมาเป็นชิ้นเดิมหลังย้อน
      ed.subs = structuredClone(orig);
      const n = ed.subs[h.si].nodes[h.ni];
      if (h.w) {
        const at = G.apply(M, q); n[h.w] = at;
        const o = h.w === 'o' ? 'i' : 'o';
        if (smooth && !ev.altKey && n[o]) { const l = Math.hypot(n[o].x - n.x, n[o].y - n.y), d = Math.hypot(at.x - n.x, at.y - n.y) || 1; n[o] = {x: n.x - (at.x - n.x) / d * l, y: n.y - (at.y - n.y) / d * l}; }
      } else {
        const c0 = G.apply(T, n0), r = this.st.toRoot(q), s0 = this.st.toRoot(this.start);
        const want = this.st.toScreen({x: c0.x + r.x - s0.x, y: c0.y + r.y - s0.y});
        const to = G.apply(P, this.snapPoint(want, ev, axisFree)), dx = to.x - n0.x, dy = to.y - n0.y;
        for (const k of ed.sel) { const [i, j] = k.split(':').map(Number), m = ed.subs[i].nodes[j]; for (const z of [m, m.i, m.o]) if (z) { z.x += dx; z.y += dy; } }
      }
      this.writeNodes(false);
    }, up: (q, ev, moved) => { if (moved) doc.commit(); }, cancel: () => { doc.rollback(); ed.subs = orig; ed.el = el0; this.app.sel = [el0]; }};
  }
  deleteNodes() {
    const ed = this.edit; if (!ed || !ed.sel.size) return false;
    ed.subs.forEach((s, si) => { s.nodes = s.nodes.filter((n, ni) => !ed.sel.has(si + ':' + ni)); });
    ed.subs = ed.subs.filter(s => s.nodes.length > 1); ed.sel.clear();
    if (!ed.subs.length) { const el = ed.el; this.edit = null; el.remove(); this.doc.commit(); this.set('select'); this.app.select([]); return true; }
    this.writeNodes(true); this.app.onnodes(); return true;
  }
  smoothNodes() {
    const ed = this.edit; if (!ed || !ed.sel.size) return;
    for (const k of ed.sel) { const [i, j] = k.split(':').map(Number); G.toggleSmooth(ed.subs[i], j); }
    this.writeNodes(true);
  }
  addNodes() {
    const ed = this.edit; if (!ed || !ed.sel.size) return;
    const sel = new Set();
    ed.subs.forEach((s, si) => {
      const len = s.nodes.length, segs = [];
      for (let k = 0; k < G.segmentCount(s); k++) if (ed.sel.has(si + ':' + k) && ed.sel.has(si + ':' + (k + 1) % len)) segs.push(k);
      segs.reverse().forEach(k => G.insertNode(s, k, 0.5));
      segs.reverse().forEach((k, i) => sel.add(si + ':' + (k + 1 + i)));
    });
    if (!sel.size) { toast(t('เลือกจุดที่ติดกันสองจุดก่อน')); return; }
    ed.sel = sel; this.writeNodes(true); this.app.onnodes();
  }
  toggleClosed() {
    const ed = this.edit; if (!ed || !ed.subs.length) return;
    const picked = ed.sel.size ? new Set([...ed.sel].map(k => +k.split(':')[0])) : new Set(ed.subs.keys());
    const to = ![...picked].every(i => ed.subs[i].closed);
    picked.forEach(i => { ed.subs[i].closed = to; });
    this.writeNodes(true); this.app.onnodes();
  }

  // ---------------------------------------------------------- ดับเบิลคลิก / คลิกขวา
  dbl(e) {
    if (!this.doc) return;
    const p = this.pos(e);
    if (this.name === 'pen') { if (this.pen) { const n = this.pen.nodes, l = n.length; if (l > 1 && near(this.st.toScreen(n[l - 1]), this.st.toScreen(n[l - 2]), 4)) n.pop(); this.finishPen(); } return; }
    if (this.name === 'node') {
      const ed = this.edit, h = this.nodeAt(p); if (!ed) return;
      if (h && !h.w) { ed.sel = new Set([h.si + ':' + h.ni]); this.smoothNodes(); return; }
      const M = this.st.matrixOf(ed.el), i = M && G.inv(M); if (!i) return;
      const at = G.nearestOn(ed.subs, G.apply(i, p)); if (!at) return;
      const q = G.apply(M, G.pointOn(ed.subs[at.si], at.k, at.t));
      if (Math.hypot(q.x - p.x, q.y - p.y) < 8) { const k = G.insertNode(ed.subs[at.si], at.k, at.t); ed.sel = new Set([at.si + ':' + k]); this.writeNodes(true); this.app.onnodes(); }
      else if (!this.st.hit(p)) this.set('select');
      return;
    }
    if (this.name !== 'select') return;
    const deep = this.st.hit(p); if (!deep) return;
    const s = this.sel.length === 1 && this.sel[0].contains(deep) ? this.sel[0] : this.climb(deep);
    if (!s) return;
    if (isContainer(s)) { this.app.scope = s; const c = this.climb(deep); if (c) this.app.select([c]); }
    else if (s.localName === 'text') { this.app.select([s]); this.app.focusText(); }
    else if (SHAPES.has(s.localName)) { this.app.select([s]); this.set('node'); }
  }
  context(e) {
    if (!this.doc || this.name !== 'select') return;
    const hit = this.st.hit(this.pos(e)), c = hit && this.climb(hit);
    if (c && !this.sel.includes(c)) this.app.select([c]); else if (!c && !this.sel.length) return;
    this.app.contextMenu(e.clientX, e.clientY);
  }
  key(e) {
    if (e.key === 'Escape') {
      if (this.cancel()) return true;
      if (this.pen) { this.finishPen(); return true; }
      if (this.name !== 'select') { this.set('select'); return true; }
      if (this.app.scope !== this.app.homeScope() && this.app.scope !== this.doc.root) { const g = this.app.scope; this.app.scope = g.parentNode; this.app.select([g]); return true; }
      if (this.sel.length) { this.app.select([]); return true; }
      return false;
    }
    if (e.key === 'Enter' && this.pen) { this.finishPen(); return true; }
    if ((e.key === 'Delete' || e.key === 'Backspace')) {
      if (this.pen) { this.pen.nodes.pop(); if (!this.pen.nodes.length) this.pen = null; this.draw(); return true; }
      if (this.name === 'node') { this.deleteNodes(); return true; }
    }
    if (this.name === 'node' && e.key.startsWith('Arrow') && this.edit && this.edit.sel.size) {
      const s = (e.shiftKey ? 10 : 1) * this.app.nudge(), dx = e.key === 'ArrowLeft' ? -s : e.key === 'ArrowRight' ? s : 0, dy = e.key === 'ArrowUp' ? -s : e.key === 'ArrowDown' ? s : 0;
      for (const k of this.edit.sel) { const [i, j] = k.split(':').map(Number), m = this.edit.subs[i].nodes[j]; for (const z of [m, m.i, m.o]) if (z) { z.x += dx; z.y += dy; } }
      this.writeNodes(true); return true;
    }
    return false;
  }
  cursor(p) {
    if (this.space) return 'grab';
    if (this.name === 'select') {
      const h = this.handleAt(p);
      if (h) {
        if (h.kind === 'rotate') return 'grab';
        const q = this.frameQuad(), c = mid(q[0], q[2]), a = ((Math.atan2(h.p.y - c.y, h.p.x - c.x) * 180 / Math.PI) + 360) % 180;
        return a < 22.5 || a > 157.5 ? 'ew-resize' : a < 67.5 ? 'nwse-resize' : a < 112.5 ? 'ns-resize' : 'nesw-resize';
      }
      return this.st.hit(p) || (this.sel.length && this.inSel(p)) ? 'move' : 'default';
    }
    if (this.name === 'node') return this.nodeAt(p) ? 'pointer' : 'default';
    return this.name === 'text' ? 'text' : 'crosshair';
  }

  // ---------------------------------------------------------- วาดชั้นมือจับ
  draw() {
    const st = this.st; if (!this.doc || !this.doc.view) { st.over.innerHTML = ''; return; }
    let s = '';
    const W = st.w, H = st.h, pw = this.doc.size.w * st.z, ph = this.doc.size.h * st.z;
    s += `<path class="out" fill-rule="evenodd" d="M0 0H${W}V${H}H0ZM${st.x} ${st.y}h${pw}v${ph}h${-pw}Z"/>`;
    if (this.name !== 'node') {
      if (this.sel.length > 1) for (const el of this.sel) { const q = st.quad(el); if (q) s += poly(q, 'sub'); }
      const q = this.frameQuad(); if (q) s += poly(q, 'frame' + (this.sel.length === 1 && st.isLocked(this.sel[0]) ? ' locked' : ''));
      if (!this.drag) for (const h of this.handles()) s += h.kind === 'rotate' ? line(h.top, h.p, 'thin') + dot(h.p, 'knob', 5) : box(h.p, 'knob');
    } else if (this.edit) {
      const ed = this.edit, M = st.matrixOf(ed.el);
      if (M) {
        const S = q => G.apply(M, q);
        s += `<path class="edge" d="${G.segsToD(G.mapSegs(G.nodesToSegs(ed.subs), M), 1)}"/>`;
        ed.subs.forEach((b, si) => b.nodes.forEach((n, ni) => { if (this.showHandles(si, ni)) for (const w of ['i', 'o']) if (n[w]) s += line(S(n), S(n[w]), 'thin') + dot(S(n[w]), 'ctl', 3.5); }));
        ed.subs.forEach((b, si) => b.nodes.forEach((n, ni) => { const on = ed.sel.has(si + ':' + ni) ? ' on' : ''; s += G.isSmooth(n) ? dot(S(n), 'node' + on, 4.5) : box(S(n), 'node' + on, 4); }));
      }
    }
    if (this.pen) {
      const nodes = this.pen.cur ? [...this.pen.nodes, {...this.pen.cur, i: null, o: null}] : this.pen.nodes;
      s += `<path class="edge" d="${G.segsToD(G.mapSegs(G.nodesToSegs([{closed: false, nodes}]), st.m), 1)}"/>`;
      this.pen.nodes.forEach((n, i) => {
        for (const w of ['i', 'o']) if (n[w]) s += line(st.toScreen(n), st.toScreen(n[w]), 'thin') + dot(st.toScreen(n[w]), 'ctl', 3.5);
        s += box(st.toScreen(n), 'node' + (i ? '' : ' on'), 4);
      });
    }
    for (const g of this.guides) {
      const a = st.toScreen({x: g.x ?? 0, y: g.y ?? 0});
      s += g.x !== undefined ? line({x: a.x, y: 0}, {x: a.x, y: H}, 'guide') : line({x: 0, y: a.y}, {x: W, y: a.y}, 'guide');
    }
    if (this.marquee) s += poly(G.corners(G.boundsOf(this.marquee)), 'marquee');
    st.over.innerHTML = s;
  }
}
