// การแก้ชิ้นงาน: ย้าย ย่อขยาย จัดกลุ่ม เรียงลำดับ รวมรูปทรง ทุกอย่างเขียนลงต้นฉบับ
import * as G from './geom.js';
import {parseColor, getDecl, setDecl} from './color.js';
import {SHAPES, isContainer, isGraphic, graphicChildren, leaves, getProp, setProp, paintId, getHref, XLINK} from './doc.js';

const PAINT_INHERIT = ['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap',
  'stroke-linejoin', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-miterlimit', 'font-family', 'font-size', 'font-weight',
  'font-style', 'text-anchor', 'letter-spacing', 'visibility'];

/** ผลรวมเมทริกซ์จากพิกัดของชิ้น -> พิกัดของหน้า (หน่วยใน viewBox) */
export function toRoot(doc, el) {
  if (el === doc.root) return G.ID;
  const v = doc.v(el);
  if (!v || !v.isConnected) return null;
  const r = doc.view.getScreenCTM(), m = v.getScreenCTM();
  if (!r || !m) return null;
  const i = G.inv(G.fromDOM(r));
  return i && G.mul(i, G.fromDOM(m));
}
export function parentToRoot(doc, el) {
  // svg ซ้อน: getScreenCTM รวม viewBox ของตัวเอง จึงใช้ของพ่อเสมอ
  return el.parentNode === doc.root ? G.ID : toRoot(doc, el.parentNode);
}
export function ownMatrix(doc, el) {
  if (el.localName === 'svg') return G.ID;
  const p = parentToRoot(doc, el), m = toRoot(doc, el), i = p && G.inv(p);
  return i && m ? G.mul(i, m) : null;
}
const clean = m => m.map((v, i) => +v.toFixed(i < 4 ? 6 : 4));
export function setMatrix(el, m) {
  const st = el.getAttribute('style');
  if (st && getDecl(st, 'transform') !== null) {
    let t = st;
    for (const p of ['transform', 'transform-origin', 'transform-box']) t = setDecl(t, p, null);
    if (t) el.setAttribute('style', t); else el.removeAttribute('style');
  }
  const [a, b, c, d, e, f] = clean(m);
  if (a === 1 && !b && !c && d === 1) {
    if (!e && !f) el.removeAttribute('transform'); else el.setAttribute('transform', `translate(${e} ${f})`);
  } else el.setAttribute('transform', `matrix(${[a, b, c, d, e, f].join(' ')})`);
}

/** กรอบของชิ้นในพิกัดตัวเอง */
export function localBox(doc, el) {
  const v = doc.v(el);
  if (!v || !v.isConnected || !v.getBBox) return null;
  try {
    const b = v.getBBox();
    return isFinite(b.x + b.y + b.width + b.height) ? {x: b.x, y: b.y, width: b.width, height: b.height} : null;
  } catch { return null; }
}
export function rootBox(doc, el) {
  const b = localBox(doc, el), m = el.localName === 'svg' ? parentToRoot(doc, el) : toRoot(doc, el);
  return b && m ? G.mapBox(m, b) : null;
}
export function rootBoxAll(doc, els) {
  const b = els.map(e => rootBox(doc, e)).filter(Boolean);
  return b.length ? G.union(b) : null;
}

// ------------------------------------------------------------ แปลงที่รูปทรงโดยตรงเมื่อทำได้ (ไฟล์สะอาด เส้นไม่เบี้ยว)
function pinned(doc, el) {
  // เฉดสี/หน้ากากที่ผูกกับพิกัดของชิ้น: ต้องใช้ transform เพื่อให้ตามไปด้วย
  for (const p of ['fill', 'stroke']) {
    const id = paintId(getProp(doc, el, p));
    if (!id) continue;
    for (let g = doc.byId(id), k = 0; g && k < 10; k++) {
      if (g.localName === 'pattern' || g.getAttribute('gradientUnits') === 'userSpaceOnUse') return true;
      g = doc.byId(getHref(g).replace(/^#/, ''));
    }
  }
  return ['clip-path', 'mask', 'filter'].some(p => el.hasAttribute(p) || getDecl(el.getAttribute('style'), p) !== null);
}
const numeric = s => s === null || /^[\s,]*([+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?(px)?[\s,]*)*$/i.test(s);
const shift = (s, d, dec) => (s || '0').trim().split(/[\s,]+/).map(n => G.fmt(parseFloat(n) + d, dec)).join(' ');

function bake(doc, el, L, keepStroke) {
  const [sx, , , sy, tx, ty] = L, dec = Math.max(doc.dec, 3), n = el.localName, v = doc.v(el);
  const move = sx === 1 && sy === 1, uniform = Math.abs(Math.abs(sx) - Math.abs(sy)) < 1e-9;
  if (pinned(doc, el) || (el.getAttribute('style') || '').includes('transform')) return false;
  const val = a => v[a].baseVal.value, set = (a, x) => el.setAttribute(a, G.fmt(x, dec));
  if (n === 'text') {
    const all = [el, ...el.getElementsByTagName('*')];
    if (!move || all.some(e => e.localName !== 'text' && e.localName !== 'tspan') || !all.every(e => numeric(e.getAttribute('x')) && numeric(e.getAttribute('y')))) return false;
    for (const e of all) for (const [a, d] of [['x', tx], ['y', ty]]) if (d && (e === el || e.hasAttribute(a))) e.setAttribute(a, shift(e.getAttribute(a), d, dec));
    return true;
  }
  if (n === 'image' || n === 'use' || n === 'foreignObject') {
    if (sx < 0 || sy < 0 || (!move && (n === 'use' || !el.hasAttribute('width') || !el.hasAttribute('height')))) return false;
    const [x, y] = [val('x'), val('y')];
    if (!move) { const w = val('width'), h = val('height'); set('width', w * sx); set('height', h * sy); }
    set('x', x * sx + tx); set('y', y * sy + ty);
    return true;
  }
  if (!SHAPES.has(n)) return false;
  const k = !move && uniform && !keepStroke ? Math.abs(sx) : 1;
  const sw = k !== 1 && getProp(doc, el, 'stroke') !== 'none' ? parseFloat(getProp(doc, el, 'stroke-width')) : 0;
  const dash = sw ? getProp(doc, el, 'stroke-dasharray') : 'none';
  if (n === 'rect') {
    const x = val('x'), y = val('y'), w = val('width'), h = val('height'), rx = val('rx'), ry = val('ry');
    set('x', Math.min(x * sx, (x + w) * sx) + tx); set('y', Math.min(y * sy, (y + h) * sy) + ty);
    if (!move) { set('width', w * Math.abs(sx)); set('height', h * Math.abs(sy)); }
    if (k !== 1) { if (el.hasAttribute('rx')) set('rx', rx * k); if (el.hasAttribute('ry')) set('ry', ry * k); }
  } else if (n === 'circle') {
    if (!uniform) return false;
    const cx = val('cx'), cy = val('cy'), r = val('r');
    set('cx', cx * sx + tx); set('cy', cy * sy + ty); if (!move) set('r', r * Math.abs(sx));
  } else if (n === 'ellipse') {
    const cx = val('cx'), cy = val('cy'), rx = val('rx'), ry = val('ry');
    set('cx', cx * sx + tx); set('cy', cy * sy + ty); if (!move) { set('rx', rx * Math.abs(sx)); set('ry', ry * Math.abs(sy)); }
  } else if (n === 'line') {
    const p = ['x1', 'y1', 'x2', 'y2'].map(val);
    set('x1', p[0] * sx + tx); set('y1', p[1] * sy + ty); set('x2', p[2] * sx + tx); set('y2', p[3] * sy + ty);
  } else if (n === 'path') {
    const raw = G.parseRaw(el.getAttribute('d') || '');
    const m = G.mapRaw(raw, L);
    el.setAttribute('d', m ? G.rawToD(m, dec) : G.segsToD(G.mapSegs(G.toSegs(raw), L), dec));
  } else {
    el.setAttribute('points', G.parsePoints(el.getAttribute('points') || '').map(p => G.fmt(p.x * sx + tx, dec) + ',' + G.fmt(p.y * sy + ty, dec)).join(' '));
  }
  if (sw) {
    setProp(doc, el, 'stroke-width', G.fmt(sw * k, 4));
    if (dash && dash !== 'none') setProp(doc, el, 'stroke-dasharray', dash.split(/[\s,]+/).map(d => G.fmt(parseFloat(d) * k, 4)).join(' '));
  }
  return true;
}

/** ใช้การแปลง D (พิกัดของหน้า) กับชิ้น */
export function transformBy(doc, el, D, {keepStroke = false} = {}) {
  const P = parentToRoot(doc, el);
  if (!P) return;
  if (el.localName === 'svg') {           // svg ซ้อน: ย้าย/ย่อด้วย x y width height
    const i = G.inv(P); if (!i) return;
    const L = G.mul(i, G.mul(D, P)), v = doc.v(el), b = ['x', 'y', 'width', 'height'].map(a => v[a].baseVal.value);
    const q = G.mapBox(L, {x: b[0], y: b[1], width: b[2], height: b[3]});
    for (const a of ['x', 'y', 'width', 'height']) el.setAttribute(a, G.fmt(q[a], 4));
    return;
  }
  const M = ownMatrix(doc, el), T = M && G.mul(P, M), i = T && G.inv(T);
  if (!i) return;
  const L = G.mul(i, G.mul(D, T)), s = Math.max(Math.abs(L[0]), Math.abs(L[3]));
  if (Math.abs(L[1]) < 1e-7 * s && Math.abs(L[2]) < 1e-7 * s) {
    for (const k of [0, 3]) if (Math.abs(L[k] - 1) < 1e-9) L[k] = 1;
    if (L[0] === 1 && L[3] === 1 && Math.abs(L[4]) < 1e-9 && Math.abs(L[5]) < 1e-9) return;
    if (bake(doc, el, [L[0], 0, 0, L[3], L[4], L[5]], keepStroke)) return;
  }
  setMatrix(el, G.mul(M, L));
}

/** วงกลมที่จะถูกยืดเป็นวงรี */
export function circleToEllipse(doc, el) {
  if (el.localName !== 'circle') return el;
  const r = doc.v(el).r.baseVal.value;
  return swap(doc, el, 'ellipse', {rx: r, ry: r}, ['r']);
}
function swap(doc, el, name, attrs, drop) {
  const n = doc.create(name);
  for (const a of el.attributes) if (!drop.includes(a.name)) n.setAttributeNS(a.namespaceURI, a.name, a.value);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, typeof v === 'number' ? G.fmt(v, 5) : v);
  while (el.firstChild) n.appendChild(el.firstChild);
  el.replaceWith(n);
  doc.flush();
  return n;
}

// ------------------------------------------------------------ เป็น path
export function shapeRaw(doc, el) {
  const v = doc.v(el), val = a => v[a].baseVal.value, n = el.localName;
  if (n === 'path') return G.parseRaw(el.getAttribute('d') || '');
  if (n === 'rect') {
    let rx = el.hasAttribute('rx') ? val('rx') : NaN, ry = el.hasAttribute('ry') ? val('ry') : NaN;
    if (isNaN(rx)) rx = isNaN(ry) ? 0 : ry;
    if (isNaN(ry)) ry = rx;
    return G.rectRaw(val('x'), val('y'), val('width'), val('height'), rx, ry);
  }
  if (n === 'circle') return G.ellipseRaw(val('cx'), val('cy'), val('r'), val('r'));
  if (n === 'ellipse') return G.ellipseRaw(val('cx'), val('cy'), val('rx'), val('ry'));
  if (n === 'line') return [['M', val('x1'), val('y1')], ['L', val('x2'), val('y2')]];
  const p = G.parsePoints(el.getAttribute('points') || '');
  if (!p.length) return [];
  const raw = p.map((q, i) => [i ? 'L' : 'M', q.x, q.y]);
  if (n === 'polygon') raw.push(['Z']);
  return raw;
}
const GEOM = ['x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'points'];
export function toPath(doc, el, d) {
  if (el.localName === 'path') { if (d !== undefined) el.setAttribute('d', d); return el; }
  return swap(doc, el, 'path', {d: d ?? G.rawToD(shapeRaw(doc, el), Math.max(3, doc.dec))}, GEOM);
}

/** รวม/เจาะ/ตัดร่วม: ชิ้นล่างสุดเป็นฐาน เก็บสีของฐาน */
export function booleanOp(doc, els, op) {
  const shapes = inOrder(doc, els);
  const P = window.paper;
  P.setup(document.createElement('canvas'));
  const base = shapes[0], back = G.inv(toRoot(doc, base));
  if (!back) return null;
  const items = shapes.map(el => {
    const segs = G.mapSegs(G.toSegs(shapeRaw(doc, el)), toRoot(doc, el));
    const c = new P.CompoundPath(G.segsToD(segs, 6));
    c.fillRule = getProp(doc, el, 'fill-rule') === 'evenodd' ? 'evenodd' : 'nonzero';
    c.children.forEach(k => { k.closed = true; });
    return c;
  });
  let r = items[0];
  for (const it of items.slice(1)) r = r[op](it, {insert: false});
  const d = G.segsToD(G.mapSegs(G.toSegs(G.parseRaw(r.pathData || '')), back), Math.max(3, doc.dec));
  P.project.clear();
  if (!d) return null;
  const out = toPath(doc, base, d);
  if (out.hasAttribute('fill-rule') || getDecl(out.getAttribute('style'), 'fill-rule') !== null) setProp(doc, out, 'fill-rule', 'nonzero');
  shapes.slice(1).forEach(e => e.remove());
  return out;
}

// ------------------------------------------------------------ โครงสร้าง
export function inOrder(doc, els) {
  return [...els].sort((a, b) => a.compareDocumentPosition(b) & 4 ? -1 : 1);
}
export function group(doc, els) {
  const list = inOrder(doc, els), last = list[list.length - 1], g = doc.create('g');
  const Pi = G.inv(parentToRoot(doc, last)), ms = list.map(e => e.parentNode === last.parentNode ? null : toRoot(doc, e));
  last.parentNode.insertBefore(g, last.nextSibling);
  list.forEach((e, i) => { if (ms[i] && Pi) setMatrix(e, G.mul(Pi, ms[i])); g.appendChild(e); });
  return g;
}
const paintValue = v => { const id = paintId(v); if (id) return `url(#${id})`; const c = /^rgb/.test(v) ? parseColor(v) : null; return c ? c.hex + (c.a < 1 ? Math.round(c.a * 255).toString(16).padStart(2, '0') : '') : v; };
const moving = n => n.nodeType === 1 && /^(animate|set$)/.test(n.localName);
export const canUngroup = g => isGraphic(g) && ![...g.children].some(moving) && (g.localName === 'g' || g.localName === 'a') &&
  !['clip-path', 'mask', 'filter'].some(p => g.hasAttribute(p) || getDecl(g.getAttribute('style'), p) !== null);
export function ungroup(doc, g) {
  const kids = graphicChildren(g), M = ownMatrix(doc, g) || G.ID;
  const op = parseFloat(getProp(doc, g, 'opacity') || '1');
  const ms = kids.map(k => ownMatrix(doc, k) || G.ID);
  const snap = kids.flatMap(k => [k, ...leaves([k])]).map(e => [e, PAINT_INHERIT.map(p => getProp(doc, e, p))]);
  const kidOp = kids.map(k => parseFloat(getProp(doc, k, 'opacity') || '1'));
  for (const n of [...g.childNodes]) g.parentNode.insertBefore(n, g);
  g.remove();
  doc.flush();
  const same = M.every((v, i) => Math.abs(v - G.ID[i]) < 1e-9);
  kids.forEach((k, i) => {
    if (!same) {
      if (k.localName === 'svg') transformBy(doc, k, M); else setMatrix(k, G.mul(M, ms[i]));
    }
    if (op < 1) setProp(doc, k, 'opacity', G.fmt(op * kidOp[i], 4));
  });
  doc.flush();
  for (const [e, was] of snap) {
    PAINT_INHERIT.forEach((p, i) => { if (getProp(doc, e, p) !== was[i]) { setProp(doc, e, p, paintValue(was[i])); doc.flush(); } });
  }
  return kids;
}

export function reorder(doc, els, where) {
  const list = inOrder(doc, els), set = new Set(list), parent = list[0].parentNode;
  const sib = graphicChildren(parent);
  if (where === 'front') list.forEach(e => parent.insertBefore(e, sib[sib.length - 1].nextSibling === e ? e : lastGraphic(parent).nextSibling));
  else if (where === 'back') list.reverse().forEach(e => parent.insertBefore(e, graphicChildren(parent)[0]));
  else if (where === 'up') {
    for (const e of list.reverse()) { const s = graphicChildren(parent), i = s.indexOf(e), n = s[i + 1]; if (n && !set.has(n)) parent.insertBefore(e, n.nextSibling); }
  } else {
    for (const e of list) { const s = graphicChildren(parent), i = s.indexOf(e), n = s[i - 1]; if (n && !set.has(n)) parent.insertBefore(e, n); }
  }
}
const lastGraphic = p => { const c = graphicChildren(p); return c[c.length - 1]; };

export function align(doc, els, how) {
  const boxes = els.map(e => rootBox(doc, e)), ref = els.length > 1 ? G.union(boxes.filter(Boolean)) : doc.size.box;
  els.forEach((e, i) => {
    const b = boxes[i]; if (!b) return;
    let dx = 0, dy = 0;
    if (how === 'left') dx = ref.x - b.x;
    if (how === 'hcenter') dx = ref.x + ref.width / 2 - b.x - b.width / 2;
    if (how === 'right') dx = ref.x + ref.width - b.x - b.width;
    if (how === 'top') dy = ref.y - b.y;
    if (how === 'vcenter') dy = ref.y + ref.height / 2 - b.y - b.height / 2;
    if (how === 'bottom') dy = ref.y + ref.height - b.y - b.height;
    transformBy(doc, e, G.translate(dx, dy));
  });
}
export function distribute(doc, els, axis) {
  const [p, s] = axis === 'x' ? ['x', 'width'] : ['y', 'height'];
  const l = els.map(e => ({e, b: rootBox(doc, e)})).filter(o => o.b).sort((a, b) => a.b[p] - b.b[p]);
  if (l.length < 3) return;
  const total = l[l.length - 1].b[p] + l[l.length - 1].b[s] - l[0].b[p], gap = (total - l.reduce((n, o) => n + o.b[s], 0)) / (l.length - 1);
  let at = l[0].b[p];
  for (const o of l) { const d = at - o.b[p]; transformBy(doc, o.e, axis === 'x' ? G.translate(d, 0) : G.translate(0, d)); at += o.b[s] + gap; }
}

// ------------------------------------------------------------ คัดลอก / วาง
const refsIn = el => {
  const out = new Set();
  for (const n of [el, ...el.getElementsByTagName('*')]) for (const a of n.attributes) {
    if (a.localName === 'href' && a.value.startsWith('#')) out.add(a.value.slice(1));
    for (const m of a.value.matchAll(/url\(\s*["']?#([^"')]+)/g)) out.add(m[1]);
  }
  return out;
};
/** ชิ้นที่เลือกเป็นไฟล์ SVG เต็ม พร้อมเฉดสีและ style ที่ใช้ */
export function copyText(doc, els) {
  const list = inOrder(doc, els), b = rootBoxAll(doc, list) || doc.size.box, f = n => G.fmt(n, 4);
  const need = new Map(), queue = list.flatMap(e => [...refsIn(e)]);
  while (queue.length) {
    const id = queue.pop(), n = need.has(id) ? null : doc.byId(id);
    if (n && !list.some(e => e.contains(n))) { need.set(id, n); queue.push(...refsIn(n)); }
  }
  const styles = [...doc.root.getElementsByTagName('*')].filter(n => n.localName === 'style' && !list.some(e => e.contains(n)));
  const root = doc.root.cloneNode(false);
  for (const a of ['x', 'y', 'id', 'transform', 'preserveAspectRatio']) root.removeAttribute(a);
  root.setAttribute('width', f(b.width)); root.setAttribute('height', f(b.height));
  root.setAttribute('viewBox', [b.x, b.y, b.width, b.height].map(f).join(' '));
  styles.forEach(s => root.appendChild(s.cloneNode(true)));
  if (need.size) { const d = doc.create('defs'); need.forEach(n => d.appendChild(n.cloneNode(true))); root.appendChild(d); }
  for (const e of list) {
    const c = e.cloneNode(true), m = toRoot(doc, e);
    if (m && e.parentNode !== doc.root && e.localName !== 'svg') setMatrix(c, m);
    root.appendChild(c);
  }
  return new XMLSerializer().serializeToString(root);
}
/** วาง SVG จากที่อื่น: เปลี่ยน id ที่ซ้ำ รวม defs แล้วคืนชิ้นที่วาง */
export function pasteDoc(doc, src, parent) {
  const ids = doc.ids(), rename = new Map(), root = src.root;
  for (const n of [...root.getElementsByTagName('*')]) {
    const id = n.getAttribute('id');
    if (!id || !ids.has(id)) continue;
    const mine = doc.byId(id);
    if (!isGraphic(n) && mine && mine.localName === n.localName && mine.isEqualNode(n)) { n.remove(); continue; }
    let k = 2; while (ids.has(`${id}-${k}`)) k++;
    rename.set(id, `${id}-${k}`); ids.add(`${id}-${k}`);
  }
  if (rename.size) {
    const fix = s => s.replace(/(url\(\s*["']?#)([^"')]+)/g, (a, p, id) => rename.has(id) ? p + rename.get(id) : a);
    for (const n of root.getElementsByTagName('*')) {
      for (const a of [...n.attributes]) {
        if (a.localName === 'id' && rename.has(a.value)) a.value = rename.get(a.value);
        else if (a.localName === 'href' && rename.has(a.value.slice(1)) && a.value[0] === '#') a.value = '#' + rename.get(a.value.slice(1));
        else if (a.value.includes('url(')) a.value = fix(a.value);
      }
      if (n.localName === 'style') n.textContent = fix(n.textContent);
    }
  }
  const added = [];
  const styles = new Set([...doc.root.getElementsByTagName('*')].filter(n => n.localName === 'style').map(n => n.textContent));
  for (const n of [...root.children]) {
    if (isGraphic(n)) added.push(n);
    else if (n.localName === 'defs') { if (n.children.length) { const d = doc.defs(); [...n.childNodes].forEach(c => d.appendChild(doc.xml.importNode(c, true))); } }
    else if (n.localName === 'style') { if (!styles.has(n.textContent)) doc.root.insertBefore(doc.xml.importNode(n, true), doc.root.firstChild); }
    else if (/^(linearGradient|radialGradient|pattern|clipPath|mask|filter|marker|symbol)$/.test(n.localName)) doc.defs().appendChild(doc.xml.importNode(n, true));
  }
  // สีที่ตั้งไว้ที่แท็กรากของไฟล์ต้นทาง ต้องตามมาด้วย
  const carry = PAINT_INHERIT.map(p => [p, getDecl(root.getAttribute('style'), p) ?? root.getAttribute(p)]).filter(([p, v]) => v && v !== doc.root.getAttribute(p));
  const out = added.map(n => { const c = doc.xml.importNode(n, true); parent.appendChild(c); return c; });
  for (const c of out) for (const [p, v] of carry) if (!c.hasAttribute(p) && getDecl(c.getAttribute('style'), p) === null) c.setAttribute(p, v);
  doc.flush();
  return out;
}

// ------------------------------------------------------------ ข้อความ
export const LINE = 1.25;
const NBSP = '\u00a0';                // บรรทัดว่าง: tspan เปล่าไม่กินที่ จึงใส่ช่องว่างแบบไม่ตัดคำ
/** คืน {simple, text} หรือ {simple:false, parts:[text node]} */
export function readText(el) {
  const kids = [...el.childNodes].filter(n => (n.nodeType === 1 && !moving(n)) || (n.nodeType === 3 && n.data.trim()));
  if (kids.every(n => n.nodeType === 3)) return {simple: true, text: el.textContent.replace(/\s+/g, ' ').trim()};
  const plain = kids.every(n => n.localName === 'tspan' && !n.children.length &&
    [...n.attributes].every(a => ['x', 'dy', 'y', 'role'].includes(a.localName) || a.prefix));
  if (plain && kids.every(n => n.hasAttribute('x'))) return {simple: true, text: kids.map(n => n.textContent === NBSP ? '' : n.textContent).join('\n')};
  const parts = [];
  const go = n => { for (const c of n.childNodes) if (c.nodeType === 1) go(c); else if (c.nodeType === 3 && c.data.trim()) parts.push(c); };
  go(el);
  return {simple: false, parts};
}
export function writeText(doc, el, text) {
  const lines = text.replace(/\r/g, '').split('\n');
  const x = el.getAttribute('x') || '0', old = [...el.children].filter(c => c.localName === 'tspan');
  if (lines.length === 1 && !old.length) { const keep = [...el.children].filter(moving); el.textContent = text; el.append(...keep); return; }
  // บรรทัดที่มีอยู่แล้ว: เปลี่ยนแค่คำ คงตำแหน่งเดิม
  if (old.length === lines.length) { old.forEach((t, i) => { const l = lines[i] || NBSP; if (t.textContent !== l) t.textContent = l; }); return; }
  const first = old[0];
  if (first && first.hasAttribute('y') && !el.hasAttribute('y')) el.setAttribute('y', first.getAttribute('y'));
  el.replaceChildren(...lines.map((l, i) => {
    const t = doc.create('tspan', {x: first ? first.getAttribute('x') || x : x, dy: i ? LINE + 'em' : null});
    if (!i && first && first.hasAttribute('y')) t.setAttribute('y', first.getAttribute('y'));
    t.textContent = l || NBSP; return t;
  }), ...[...el.children].filter(moving));
}
export {XLINK, isContainer};
