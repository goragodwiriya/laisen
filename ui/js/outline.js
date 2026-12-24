// แปลงข้อความเป็นเส้น: ฝั่ง Go ให้เส้นขอบอักษร เบราว์เซอร์ให้ตำแหน่ง ผลจึงตรงกับที่เห็นบนจอ
import * as G from './geom.js';
import * as E from './edit.js';
import {getProp, setProp, paintId, isGradient, ownGradient, gradientStops, writeStops} from './doc.js';
import {parseColor, parseStyle, styleText} from './color.js';
import {collapse, byScript} from './text-split.js';
import {go} from './bridge.js';

const TEXT_ONLY = /^(x|y|dx|dy|rotate|textLength|lengthAdjust|font(-.*)?|text-(anchor|align|decoration|indent|transform|rendering).*|letter-spacing|word-spacing|white-space|line-height|writing-mode|direction|dominant-baseline|alignment-baseline|baseline-shift|unicode-bidi|space|role|-inkscape-font.*|shape-(inside|padding|subtract)|inline-size)$/i;
const PAINT = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-miterlimit', 'visibility'];
const FAT = 24;
export class OutlineError extends Error {}

const families = f => (f.match(/"[^"]*"|'[^']*'|[^,]+/g) || []).map(x => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean);

/** คืน {el, exact, fonts, decoration} แทนที่ข้อความด้วยเส้น (ยังไม่ commit) */
export async function outlineText(doc, el) {
  const v = doc.v(el), win = doc.vdoc.defaultView;
  if (!v || !v.isConnected || !v.getClientRects().length) throw new OutlineError('hidden');
  if (v.querySelector('textPath') || /^(vertical|sideways|tb)/.test(win.getComputedStyle(v).writingMode)) throw new OutlineError('path');
  if (/[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/.test(el.textContent)) throw new OutlineError('rtl');
  const nodes = [], walk = n => { for (const c of n.childNodes) if (c.nodeType === 3) nodes.push(c); else if (c.nodeType === 1 && !/^(title|desc)$/.test(c.localName) && win.getComputedStyle(c).display !== 'none') walk(c); };
  walk(v);
  const total = v.getNumberOfChars(), parts = total && collapse(nodes.map(n => n.data), total, /pre/.test(win.getComputedStyle(v).whiteSpace));
  if (!parts) throw new OutlineError(total ? 'layout' : 'hidden');
  const runs = []; let at = 0, deco = false;
  parts.forEach((s, i) => {
    const p = nodes[i].parentNode, cs = win.getComputedStyle(p), size = parseFloat(cs.fontSize), ls = parseFloat(cs.letterSpacing) || 0, ws = parseFloat(cs.wordSpacing) || 0;
    if (/underline|line-through|overline/.test(cs.textDecorationLine || cs.textDecoration || '')) deco = true;
    const tt = cs.textTransform; if (tt && tt !== 'none') throw new OutlineError('layout');
    for (const piece of byScript(s)) {
      const r = piece.trim(), from = at + piece.indexOf(r); at += piece.length;          // ช่องว่างหัวท้ายอาจมาจากอีกฟอนต์ ไม่นำมาวัด
      if (!/[^\s\u00a0\u200b]/.test(r)) continue;
      // บางเบราว์เซอร์ไม่รวม letter-spacing ในความยาว
      const p0 = v.getStartPositionOfChar(from), p1 = ls && r.length > 1 ? v.getStartPositionOfChar(from + 1) : p0, gap = ls && Math.abs(Math.hypot(p1.x - p0.x, p1.y - p0.y) - v.getSubStringLength(from, 1)) > Math.abs(ls) / 2 ? 0 : ls;
      const len = n => n ? Math.max(0, v.getSubStringLength(from, n) - gap * [...r.slice(0, n).replace(/\p{M}/gu, '')].length - ws * (r.slice(0, n).match(/[ \u00a0]/g) || []).length) : 0;
      runs.push({at: from, starts: Array.from({length: Math.min(r.length, 48)}, (_, k) => len(k)), src: doc.v2s.get(p), text: r, families: families(cs.fontFamily), weight: parseInt(cs.fontWeight, 10) || 400, italic: cs.fontStyle !== 'normal', size, width: len(r.length)});
    }
  });
  if (!runs.length) throw new OutlineError('hidden');
  const res = await go.Outline(runs.map(({text, families: f, weight, italic, size, width, starts}) => ({text, families: f, weight, italic, size, width, starts})));
  if (!doc.root.contains(el) || doc.v(el) !== v) throw new OutlineError('layout');
  // บางเบราว์เซอร์บอกตำแหน่งโดยไม่รวม dominant-baseline: วัดระยะจากขอบบนของช่องอักษรแทน
  const shift = new Map(), BL = /^(auto|baseline|alphabetic|0|0px|0%|)$/;
  if (runs.some(r => { const cs = win.getComputedStyle(doc.v(r.src)); return !BL.test(cs.dominantBaseline) || !BL.test(cs.alignmentBaseline || '') || !BL.test(cs.baselineShift || ''); })) {
    const c = v.cloneNode(true); for (const e of [c, ...c.querySelectorAll('*')]) for (const p of ['dominant-baseline', 'alignment-baseline', 'baseline-shift']) e.style.setProperty(p, p === 'baseline-shift' ? '0' : 'auto', 'important');
    v.after(c); try { for (const r of runs) { const i = r.at; if (!v.getRotationOfChar(i)) shift.set(r, (v.getExtentOfChar(i).y - c.getExtentOfChar(i).y) - (v.getStartPositionOfChar(i).y - c.getStartPositionOfChar(i).y)); } } finally { c.remove(); }
  }
  // รวมท่อนที่มาจากแท็กเดียวกันเป็นเส้นเดียว
  const groups = [];
  runs.forEach((r, i) => {
    let d = '';
    for (const c of res[i].clusters || []) {
      const p = v.getStartPositionOfChar(r.at + c.i), rot = v.getRotationOfChar(r.at + c.i) || 0;
      // ตัวหนาที่เบราว์เซอร์ทำเอง (FreeType) ขยายไปทางขวาและบน ฐานและขอบซ้ายอยู่ที่เดิม
      const fat = res[i].bold ? r.size / FAT / 2 : 0;
      let m = G.translate(p.x + fat, p.y + (shift.get(r) || 0) - fat);
      if (rot) m = G.mul(m, G.rotateAt(rot, {x: 0, y: 0}));
      if (res[i].italic) m = G.mul(m, [1, 0, -0.25, 1, 0, 0]);
      d += G.segsToD(G.mapSegs(G.toSegs(G.parseRaw(c.d)), m), doc.dec + 1);
    }
    if (!d) return;
    let g = groups.find(x => x.src === r.src && x.bold === res[i].bold);
    if (!g) groups.push(g = {src: r.src, d: '', bold: res[i].bold, size: r.size, paint: PAINT.map(p => getProp(doc, r.src, p))});
    g.d += d;
  });
  if (!groups.length) throw new OutlineError('hidden');
  const box = E.localBox(doc, el), label = el.textContent.replace(/\s+/g, ' ').trim();
  const carry = (from, to, skip = []) => {
    for (const a of from.attributes) {
      if (a.prefix === 'xmlns' || TEXT_ONLY.test(a.localName) || skip.includes(a.name)) continue;
      if (a.name === 'style') { const s = styleText(parseStyle(a.value).filter(([k]) => !TEXT_ONLY.test(k))); if (s) to.setAttribute('style', s); } else to.setAttributeNS(a.namespaceURI, a.name, a.value);
    }
  };
  let out, paths;
  if (groups.length === 1) { out = doc.create('path', {d: groups[0].d}); carry(el, out); if (groups[0].src !== el) carry(groups[0].src, out, ['id']); paths = [out]; }
  else {
    out = doc.create('g'); carry(el, out);
    paths = groups.map(g => { const p = doc.create('path', {d: g.d}); if (g.src !== el) carry(g.src, p); out.appendChild(p); return p; });
  }
  out.append(...[...el.children].filter(c => /^(animate|set$)/.test(c.localName)));       // การเคลื่อนไหวตามไปด้วย
  out.setAttribute('aria-label', label);
  el.replaceWith(out); doc.flush();
  // CSS ที่เจาะจงแท็ก text/tspan ไม่โดน path แล้ว: เติมค่าที่หายไป
  const value = x => { const id = paintId(x); if (id) return `url(#${id})`; const c = /^rgb/.test(x) ? parseColor(x) : null; return c ? c.hex + (c.a < 1 ? Math.round(c.a * 255).toString(16).padStart(2, '0') : '') : x; };
  groups.forEach((g, k) => {
    PAINT.forEach((p, i) => { if (g.paint[i] && getProp(doc, paths[k], p) !== g.paint[i]) { setProp(doc, paths[k], p, value(g.paint[i])); doc.flush(); } });
    if (getProp(doc, paths[k], 'fill-rule') === 'evenodd') setProp(doc, paths[k], 'fill-rule', 'nonzero');
    for (const prop of ['fill', 'stroke']) pinGradient(doc, paths[k], prop, box);
    if (g.bold && getProp(doc, paths[k], 'stroke') === 'none') {
      setProp(doc, paths[k], 'stroke', value(getProp(doc, paths[k], 'fill')));
      setProp(doc, paths[k], 'stroke-width', G.fmt(g.size / FAT, 3));
    }
  });
  doc.flush();
  return {el: out, exact: res.every(r => r.exact), fonts: [...new Set(res.map(r => r.font))], decoration: deco};
}
/** เฉดสีของข้อความยึดกรอบตัวอักษร ซึ่งต่างจากกรอบของเส้น: ตรึงเป็นพิกัดเดิมให้สีเหมือนเดิม */
function pinGradient(doc, el, prop, box) {
  const g0 = doc.byId(paintId(getProp(doc, el, prop)));
  if (!box || !isGradient(g0) || !box.width || !box.height) return;
  const stops = gradientStops(doc, g0), n0 = ownGradient(doc, el, prop);
  if (!n0 || n0.getAttribute('gradientUnits') === 'userSpaceOnUse') return;
  // ownGradient อาจคืนตัวเดิมถ้าใช้ที่เดียว แก้ที่ตัวนั้นได้เลย
  const num = (a, d) => { const x = n0.getAttribute(a); return x === null ? d : parseFloat(x) / (x.includes('%') ? 100 : 1); };
  const f = x => G.fmt(x, 5), lin = n0.localName === 'linearGradient';
  for (const [a, x] of lin ? [['x1', num('x1', 0)], ['y1', num('y1', 0)], ['x2', num('x2', 1)], ['y2', num('y2', 0)]] : [['cx', num('cx', 0.5)], ['cy', num('cy', 0.5)], ['r', num('r', 0.5)], ['fx', num('fx', num('cx', 0.5))], ['fy', num('fy', num('cy', 0.5))]]) n0.setAttribute(a, f(x));
  n0.setAttribute('gradientUnits', 'userSpaceOnUse');
  n0.setAttribute('gradientTransform', `translate(${f(box.x)} ${f(box.y)}) scale(${f(box.width)} ${f(box.height)}) ${n0.getAttribute('gradientTransform') || ''}`.trim());
  if (![...n0.children].some(c => c.localName === 'stop')) writeStops(doc, n0, stops);
  doc.flush();
}
