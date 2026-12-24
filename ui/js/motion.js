// การเคลื่อนไหวสำเร็จรูป เขียนเป็น SMIL (<animate>, <animateTransform>) ในชิ้นนั้นเอง
// additive="sum" ทำต่อจาก transform เดิมโดยไม่แตะค่าของชิ้น ลบแท็กออกก็เหลือไฟล์เดิม
import * as G from './geom.js';
import * as E from './edit.js';
import {SVG, SHAPES, leaves, getProp} from './doc.js';
import {getDecl} from './color.js';

export const MARK = 'data-laisen', LEN = 'data-laisen-length';
export const KINDS = [['spin', 'rotate-cw', 'หมุน'], ['fade', 'blend', 'จาง'], ['move', 'move', 'เลื่อน'], ['bounce', 'arrow-up-down', 'เด้ง'], ['draw', 'pen-line', 'วาดเส้น']];
const ANIM = /^(animate|animateTransform|animateMotion|animateColor|set)$/, N = v => G.fmt(v, 3), EASE = '0.45 0 0.55 1';
export const isAnim = n => n.nodeType === 1 && n.namespaceURI === SVG && ANIM.test(n.localName);
export const ours = el => [...el.children].filter(c => isAnim(c) && c.hasAttribute(MARK));
const find = (el, kind) => ours(el).find(c => c.getAttribute(MARK) === kind) || null;
const all = doc => [...doc.root.getElementsByTagName('*')].filter(isAnim);
export const hasMotion = doc => all(doc).some(a => a.hasAttribute(MARK));
/** มีการเคลื่อนไหวอื่นที่ Laisen ไม่ได้ทำ (ไม่เล่นให้ดู แต่ยังอยู่ในไฟล์) */
export const hasOther = doc => all(doc).some(a => !a.hasAttribute(MARK)) || [...doc.root.getElementsByTagName('style')].some(s => /@(-webkit-)?keyframes/i.test(s.textContent));

export const DEFAULTS = {spin: {dur: 2, rev: false}, fade: {dur: 2, mode: 'blink'}, move: {dur: 2, mode: 'back', dir: 'right', dist: 0}, bounce: {dur: 1, dist: 0}, draw: {dur: 3}};
const DIR = {left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1]};
const linear = (doc, el) => { const m = E.toRoot(doc, el); return m && Math.abs(G.det(m)) > 1e-9 ? [m[0], m[1], m[2], m[3], 0, 0] : null; };

/** ค่าจากชิ้นงานที่การเคลื่อนไหวอิงอยู่ ถ้าเปลี่ยน ต้องเขียนใหม่ */
function context(doc, el, kind, node) {
  if (kind === 'spin') { const b = E.localBox(doc, el); return b && G.center(b); }
  if (kind === 'fade') return {o: parseFloat(getProp(doc, el, 'opacity') || '1')};
  if (kind === 'move' || kind === 'bounce') return {m: linear(doc, el) || G.ID};
  if (node && node.hasAttribute(LEN)) return {len: 100};
  const own = parseFloat(el.getAttribute('pathLength')); if (own > 0) return {len: own};
  try { return {len: doc.v(el).getTotalLength() || 1}; } catch { return {len: 1}; }
}
/** แอตทริบิวต์ของแท็กจากค่าที่ตั้ง */
function render(kind, p, c) {
  const time = {dur: G.fmt(p.dur, 3) + 's', repeatCount: p.count ? String(p.count) : 'indefinite'};
  const shift = (x, y) => { const v = G.apply(G.inv(c.m), {x, y}); return `${N(v.x)} ${N(v.y)}`; };
  const moveBy = {attributeName: 'transform', type: 'translate', additive: 'sum'};
  if (kind === 'spin') { const at = ` ${N(c.x)} ${N(c.y)}`; return {attributeName: 'transform', type: 'rotate', additive: 'sum', values: `0${at};${p.rev ? -360 : 360}${at}`, ...time}; }
  if (kind === 'fade') { const o = N(c.o); return p.mode === 'in' ? {attributeName: 'opacity', values: `0;${o};${o}`, keyTimes: '0;0.7;1', ...time} : {attributeName: 'opacity', values: `${o};0;${o}`, keyTimes: '0;0.5;1', calcMode: 'spline', keySplines: `${EASE};${EASE}`, ...time}; }
  if (kind === 'move') {
    const [x, y] = DIR[p.dir].map(v => v * p.dist);
    return p.mode === 'in' ? {...moveBy, values: `${shift(-x, -y)};0 0;0 0`, keyTimes: '0;0.7;1', calcMode: 'spline', keySplines: '0.2 0.7 0.3 1;0 0 1 1', ...time}
      : {...moveBy, values: `0 0;${shift(x, y)};0 0`, keyTimes: '0;0.5;1', calcMode: 'spline', keySplines: `${EASE};${EASE}`, ...time};
  }
  if (kind === 'bounce') return {...moveBy, values: `0 0;${shift(0, -p.dist)};0 0`, keyTimes: '0;0.5;1', calcMode: 'spline', keySplines: '0.2 0.6 0.4 1;0.6 0 0.8 0.4', ...time};
  const L = N(c.len); return {attributeName: 'stroke-dasharray', values: `0 ${L};${L} ${L};${L} ${L}`, keyTimes: '0;0.8;1', ...time};
}
/** อ่านค่าที่ตั้งไว้จากแท็ก */
function read(doc, el, kind, node) {
  const v = (node.getAttribute('values') || '').split(';').map(s => s.trim().split(/[\s,]+/).map(Number)), n = parseFloat(node.getAttribute('repeatCount'));
  const p = {dur: parseFloat(node.getAttribute('dur')) || 1, count: isFinite(n) ? n : 0};
  if (kind === 'spin') p.rev = (v[1] || [0])[0] < 0;
  if (kind === 'fade') p.mode = (v[0] || [1])[0] === 0 ? 'in' : 'blink';
  if (kind === 'move' || kind === 'bounce') {
    const back = !(v[0] || []).some(Boolean), a = (back ? v[1] : v[0]) || [0, 0], d = G.apply(linear(doc, el) || G.ID, {x: a[0] || 0, y: a[1] || 0}), s = back ? 1 : -1;
    p.mode = back ? 'back' : 'in'; p.dist = +Math.hypot(d.x, d.y).toFixed(2); const x = d.x * s, y = d.y * s; p.dir = Math.abs(x) >= Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down';
  }
  return p;
}
const matches = (node, attrs) => Object.entries(attrs).every(([k, v]) => node.getAttribute(k) === v);
const put = (node, attrs) => { for (const k of ['values', 'keyTimes', 'calcMode', 'keySplines']) if (!(k in attrs)) node.removeAttribute(k); for (const [k, v] of Object.entries(attrs)) if (node.getAttribute(k) !== v) node.setAttribute(k, v); };

/** ชิ้นที่ใส่การเคลื่อนไหวนี้ได้ */
export function targets(doc, sel, kind) {
  if (kind === 'draw') return leaves(sel).filter(e => SHAPES.has(e.localName) && getProp(doc, e, 'stroke') !== 'none' && parseFloat(getProp(doc, e, 'stroke-width')) > 0);
  return sel.filter(e => e.localName !== 'svg');
}
export function current(doc, sel, kind) {
  for (const e of kind === 'draw' ? leaves(sel) : sel) { const n = find(e, kind); if (n) return read(doc, e, kind, n); }
  return null;
}
export function setMotion(doc, el, kind, params) {
  let node = find(el, kind); const was = node ? read(doc, el, kind, node) : {count: 0, ...DEFAULTS[kind]}, p = {...was, ...params};
  if ((kind === 'move' || kind === 'bounce') && !(p.dist > 0)) { const b = E.rootBox(doc, el), page = doc.size.box; p.dist = +G.fmt(kind === 'move' ? page.width * 0.2 : Math.max((b ? b.height : 0) * 0.4, page.height * 0.05), 1) || 1; }
  // transform ใน style ชนะของที่เคลื่อนไหว: ย้ายมาเป็นแอตทริบิวต์ รูปอยู่ที่เดิม
  if (kind !== 'fade' && kind !== 'draw' && getDecl(el.getAttribute('style'), 'transform') !== null) { const m = E.ownMatrix(doc, el); if (m) { E.setMatrix(el, m); doc.flush(); } }
  if (!node) {
    node = doc.create(kind === 'fade' || kind === 'draw' ? 'animate' : 'animateTransform'); node.setAttribute(MARK, kind);
    if (kind === 'draw' && !el.hasAttribute('pathLength') && /^(none|)$/.test(getProp(doc, el, 'stroke-dasharray'))) { el.setAttribute('pathLength', '100'); node.setAttribute(LEN, '100'); }
    // เลื่อนและเด้งมาก่อนหมุน ทิศจึงไม่หมุนตาม
    const spin = kind === 'move' || kind === 'bounce' ? find(el, 'spin') : null; el.insertBefore(node, spin);
  }
  put(node, render(kind, p, context(doc, el, kind, node) || {x: 0, y: 0}));
}
export function clearMotion(el, kind) {
  const n = find(el, kind); if (!n) return;
  if (n.hasAttribute(LEN) && el.getAttribute('pathLength') === n.getAttribute(LEN)) el.removeAttribute('pathLength');
  n.remove();
}

// ------------------------------------------------------------ ตามชิ้นงานที่ถูกแก้
const known = new WeakMap();
/** เรียกก่อนบันทึกขั้น: ถ้าชิ้นย้ายหรือเปลี่ยนรูป ให้จุดหมุน ทิศ และความยาวตามไปด้วย (เฉพาะค่าที่ยังเป็นแบบที่โปรแกรมเขียน) */
export function follow(doc, quiet = false) {
  for (const node of all(doc)) {
    const kind = node.getAttribute(MARK), el = node.parentNode; if (!DEFAULTS[kind] || !doc.v(el)) continue;
    const now = context(doc, el, kind, node); if (!now) continue;
    const was = known.get(node); known.set(node, now);
    if (quiet || !was || JSON.stringify(was) === JSON.stringify(now)) continue;
    const p = read(doc, el, kind, node); if (was.m) { const v = (kind === 'move' && p.mode === 'in' ? 0 : 1), a = node.getAttribute('values').split(';')[v].trim().split(/\s+/).map(Number), d = G.apply(was.m, {x: a[0], y: a[1]}), s = v ? 1 : -1, x = d.x * s, y = d.y * s; p.dist = +Math.hypot(x, y).toFixed(2); p.dir = Math.abs(x) >= Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down'; }
    const old = render(kind, p, was), a = old.values.split(/[\s;]+/).map(Number), b = (node.getAttribute('values') || '').trim().split(/[\s;]+/).map(Number);
    if (a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= 0.02 + Math.abs(x) * 0.002)) node.setAttribute('values', render(kind, p, now).values);
  }
}

// ------------------------------------------------------------ เล่นให้ดู: สร้างแท็กใหม่จากค่าที่ผ่านการตรวจเท่านั้น
const NUM = '[+-]?(?:\\d+\\.?\\d*|\\.\\d+)(?:e[+-]?\\d+)?', LIST = new RegExp(`^\\s*${NUM}(?:[\\s,;]+${NUM})*\\s*;?\\s*$`, 'i');
const OK = {type: /^(rotate|translate)$/, additive: /^sum$/, values: LIST, keyTimes: LIST, keySplines: LIST, calcMode: /^(spline|linear)$/, dur: /^\d*\.?\d+s$/, repeatCount: /^(indefinite|\d+)$/};
export function safeMotion(src, d) {
  const name = src.getAttribute('attributeName'), move = src.localName === 'animateTransform';
  if (!isAnim(src) || !DEFAULTS[src.getAttribute(MARK)] || (move ? name !== 'transform' : src.localName !== 'animate' || !/^(opacity|stroke-dasharray)$/.test(name))) return null;
  const el = d.createElementNS(SVG, src.localName); el.setAttribute('attributeName', name);
  for (const [k, re] of Object.entries(OK)) { const v = src.getAttribute(k); if (v !== null && v.length < 500 && re.test(v)) el.setAttribute(k, v); }
  return el;
}
