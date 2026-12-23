// เรขาคณิตล้วน ไม่แตะ DOM: เมทริกซ์ [a,b,c,d,e,f] และข้อมูล path
export const ID = [1, 0, 0, 1, 0, 0];
export const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
export const det = m => m[0] * m[3] - m[1] * m[2];
export function inv(m) {
  const d = det(m);
  if (!isFinite(d) || Math.abs(d) < 1e-300) return null;
  return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d,
    (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
}
export const apply = (m, p) => ({x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5]});
export const translate = (x, y) => [1, 0, 0, 1, x, y];
export const scaleAt = (sx, sy, p) => [sx, 0, 0, sy, p.x - sx * p.x, p.y - sy * p.y];
export function rotateAt(deg, p) {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [c, s, -s, c, p.x - c * p.x + s * p.y, p.y - s * p.x - c * p.y];
}
export const fromDOM = m => [m.a, m.b, m.c, m.d, m.e, m.f];

export function fmt(n, dec = 3) {
  if (!isFinite(n)) return '0';
  const r = +n.toFixed(dec);
  return String(Object.is(r, -0) ? 0 : r);
}

// ------------------------------------------------------------ กรอบ
export const corners = b => [{x: b.x, y: b.y}, {x: b.x + b.width, y: b.y},
  {x: b.x + b.width, y: b.y + b.height}, {x: b.x, y: b.y + b.height}];
export function boundsOf(points) {
  if (!points.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of points) {
    if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
  }
  return {x: x0, y: y0, width: x1 - x0, height: y1 - y0};
}
export const mapBox = (m, b) => boundsOf(corners(b).map(p => apply(m, p)));
export const union = boxes => boundsOf(boxes.flatMap(corners));
export const center = b => ({x: b.x + b.width / 2, y: b.y + b.height / 2});

// ------------------------------------------------------------ path
const ARGC = {M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0};

/** แยก d เป็น [[คำสั่ง, ...ตัวเลข]] คงคำสั่งเดิม (ตัวเล็ก/ใหญ่) หยุดตรงที่ผิดเหมือนเบราว์เซอร์ */
export function parseRaw(d) {
  const out = [], n = d.length, re = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
  let i = 0, cmd = null;
  const ws = () => { while (i < n && /[\s,]/.test(d[i])) i++; };
  const num = () => { ws(); re.lastIndex = i; const m = re.exec(d); if (!m) return null; i = re.lastIndex; return +m[0]; };
  const flag = () => { ws(); return d[i] === '0' || d[i] === '1' ? +d[i++] : null; };
  for (;;) {
    ws();
    if (i >= n) break;
    if (/[a-zA-Z]/.test(d[i])) {
      cmd = d[i];
      const up = cmd.toUpperCase();
      if (!(up in ARGC) || (!out.length && up !== 'M')) break;
      i++;
      if (up === 'Z') { out.push([cmd]); cmd = null; continue; }
    } else if (!cmd) break;
    const up = cmd.toUpperCase(), row = [cmd];
    for (let k = 0; k < ARGC[up]; k++) {
      const v = up === 'A' && (k === 3 || k === 4) ? flag() : num();
      if (v === null) return out;
      row.push(v);
    }
    out.push(row);
    if (cmd === 'M') cmd = 'L'; else if (cmd === 'm') cmd = 'l';
  }
  return out;
}

export const rawToD = (raw, dec = 3) => raw.map(([c, ...a]) =>
  c + a.map((v, i) => /a/i.test(c) && (i === 3 || i === 4) ? String(v) : fmt(v, dec)).join(' ')).join('');

/** ย้าย/ย่อขยายตามแกน L=[sx,0,0,sy,tx,ty] โดยคงชนิดคำสั่งเดิม คืน null ถ้ามีส่วนโค้งเอียงที่ทำไม่ได้ */
export function mapRaw(raw, L) {
  const [sx, , , sy, tx, ty] = L, out = [];
  for (let i = 0; i < raw.length; i++) {
    const [c, ...a] = raw[i], up = c.toUpperCase();
    const rel = c !== up && i > 0, ox = rel ? 0 : tx, oy = rel ? 0 : ty;
    if (up === 'Z') out.push([c]);
    else if (up === 'H') out.push([c, a[0] * sx + ox]);
    else if (up === 'V') out.push([c, a[0] * sy + oy]);
    else if (up === 'A') {
      let [rx, ry, rot, big, sweep, x, y] = a;
      const uniform = Math.abs(Math.abs(sx) - Math.abs(sy)) < 1e-9 * Math.abs(sx);
      const r = ((rot % 180) + 180) % 180;
      if (uniform || r === 0 || rx === ry) {
        if (!uniform && rx === ry) rot = 0;
        rx *= Math.abs(sx); ry *= Math.abs(sy);
      } else if (r === 90) { rx *= Math.abs(sy); ry *= Math.abs(sx); } else return null;
      if (sx * sy < 0) { sweep = 1 - sweep; rot = -rot; }
      out.push([c, rx, ry, rot, big, sweep, x * sx + ox, y * sy + oy]);
    } else out.push([c, ...a.map((v, k) => k % 2 ? v * sy + oy : v * sx + ox)]);
  }
  return out;
}

function arcToCubics(x1, y1, rx, ry, rot, big, sweep, x2, y2) {
  rx = Math.abs(rx); ry = Math.abs(ry);
  if (x1 === x2 && y1 === y2) return [];
  if (!rx || !ry) return [{c: 'L', x: x2, y: y2}];
  const ph = rot * Math.PI / 180, cp = Math.cos(ph), sp = Math.sin(ph);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const xp = cp * dx + sp * dy, yp = -sp * dx + cp * dy;
  const lam = xp * xp / (rx * rx) + yp * yp / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp;
  const co = (big === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / (rx * rx * yp * yp + ry * ry * xp * xp)));
  const cxp = co * rx * yp / ry, cyp = -co * ry * xp / rx;
  const cx = cp * cxp - sp * cyp + (x1 + x2) / 2, cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
  const t1 = Math.atan2((yp - cyp) / ry, (xp - cxp) / rx);
  let dt = Math.atan2((-yp - cyp) / ry, (-xp - cxp) / rx) - t1;
  if (sweep && dt < 0) dt += 2 * Math.PI;
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  const k = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9)), st = dt / k;
  const h = 4 / 3 * Math.tan(st / 4), out = [];
  const at = (u, v) => ({x: cx + cp * rx * u - sp * ry * v, y: cy + sp * rx * u + cp * ry * v});
  for (let i = 0; i < k; i++) {
    const a = t1 + i * st, b = a + st;
    const p1 = at(Math.cos(a) - h * Math.sin(a), Math.sin(a) + h * Math.cos(a));
    const p2 = at(Math.cos(b) + h * Math.sin(b), Math.sin(b) - h * Math.cos(b));
    const p = i === k - 1 ? {x: x2, y: y2} : at(Math.cos(b), Math.sin(b));
    out.push({c: 'C', x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, x: p.x, y: p.y});
  }
  return out;
}

/** แปลงเป็นช่วงสัมบูรณ์ที่มีแค่ M L C Z */
export function toSegs(raw) {
  const out = [];
  let x = 0, y = 0, mx = 0, my = 0, px = null, py = null, prev = '', closed = false;
  for (const [c, ...a] of raw) {
    const up = c.toUpperCase(), rel = c !== up, bx = rel ? x : 0, by = rel ? y : 0;
    if (closed && up !== 'M' && up !== 'Z') out.push({c: 'M', x, y});
    closed = false;
    if (up === 'M') { x = bx + a[0]; y = by + a[1]; mx = x; my = y; out.push({c: 'M', x, y}); }
    else if (up === 'L') { x = bx + a[0]; y = by + a[1]; out.push({c: 'L', x, y}); }
    else if (up === 'H') { x = bx + a[0]; out.push({c: 'L', x, y}); }
    else if (up === 'V') { y = by + a[0]; out.push({c: 'L', x, y}); }
    else if (up === 'C' || up === 'S') {
      const s = up === 'S', o = s ? 0 : 2;
      const x1 = s ? (/[CS]/.test(prev) ? 2 * x - px : x) : bx + a[0];
      const y1 = s ? (/[CS]/.test(prev) ? 2 * y - py : y) : by + a[1];
      px = bx + a[o]; py = by + a[o + 1]; x = bx + a[o + 2]; y = by + a[o + 3];
      out.push({c: 'C', x1, y1, x2: px, y2: py, x, y});
    } else if (up === 'Q' || up === 'T') {
      const t = up === 'T';
      const qx = t ? (/[QT]/.test(prev) ? 2 * x - px : x) : bx + a[0];
      const qy = t ? (/[QT]/.test(prev) ? 2 * y - py : y) : by + a[1];
      const ex = bx + a[t ? 0 : 2], ey = by + a[t ? 1 : 3];
      out.push({c: 'C', x1: x + 2 / 3 * (qx - x), y1: y + 2 / 3 * (qy - y),
        x2: ex + 2 / 3 * (qx - ex), y2: ey + 2 / 3 * (qy - ey), x: ex, y: ey});
      px = qx; py = qy; x = ex; y = ey;
    } else if (up === 'A') {
      const ex = bx + a[5], ey = by + a[6];
      out.push(...arcToCubics(x, y, a[0], a[1], a[2], a[3], a[4], ex, ey));
      x = ex; y = ey;
    } else if (up === 'Z') { out.push({c: 'Z'}); x = mx; y = my; closed = true; }
    prev = up;
  }
  return out;
}

export function mapSegs(segs, m) {
  return segs.map(s => {
    if (s.c === 'Z') return {c: 'Z'};
    const p = apply(m, s), o = {c: s.c, x: p.x, y: p.y};
    if (s.c === 'C') {
      const a = apply(m, {x: s.x1, y: s.y1}), b = apply(m, {x: s.x2, y: s.y2});
      o.x1 = a.x; o.y1 = a.y; o.x2 = b.x; o.y2 = b.y;
    }
    return o;
  });
}

export const segsToD = (segs, dec = 3) => segs.map(s => {
  const f = v => fmt(v, dec);
  if (s.c === 'Z') return 'Z';
  if (s.c === 'C') return `C${f(s.x1)} ${f(s.y1)} ${f(s.x2)} ${f(s.y2)} ${f(s.x)} ${f(s.y)}`;
  return `${s.c}${f(s.x)} ${f(s.y)}`;
}).join('');

// ------------------------------------------------------------ จุด (สำหรับเครื่องมือแก้จุด)
const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) <= 1e-6 * (1 + Math.abs(a.x) + Math.abs(a.y));

/** [{closed, nodes:[{x,y,i:{x,y}|null,o:{x,y}|null}]}] i = แขนขาเข้า, o = แขนขาออก */
export function toNodes(segs) {
  const subs = [];
  let cur = null;
  for (const s of segs) {
    if (s.c === 'M') { cur = {closed: false, nodes: [{x: s.x, y: s.y, i: null, o: null}]}; subs.push(cur); }
    else if (!cur) continue;
    else if (s.c === 'Z') {
      cur.closed = true;
      const f = cur.nodes[0], l = cur.nodes[cur.nodes.length - 1];
      if (cur.nodes.length > 1 && near(f, l)) { f.i = l.i; cur.nodes.pop(); }
    } else {
      const last = cur.nodes[cur.nodes.length - 1], nd = {x: s.x, y: s.y, i: null, o: null};
      if (s.c === 'C') {
        const a = {x: s.x1, y: s.y1}, b = {x: s.x2, y: s.y2};
        if (!near(a, last)) last.o = a;
        if (!near(b, nd)) nd.i = b;
      }
      cur.nodes.push(nd);
    }
  }
  return subs;
}

export function nodesToSegs(subs) {
  const out = [];
  for (const {closed, nodes} of subs) {
    if (!nodes.length) continue;
    out.push({c: 'M', x: nodes[0].x, y: nodes[0].y});
    const join = (a, b, last) => {
      if (a.o || b.i) {
        const p = a.o || a, q = b.i || b;
        out.push({c: 'C', x1: p.x, y1: p.y, x2: q.x, y2: q.y, x: b.x, y: b.y});
      } else if (!last) out.push({c: 'L', x: b.x, y: b.y});
    };
    for (let k = 1; k < nodes.length; k++) join(nodes[k - 1], nodes[k], false);
    if (closed) { if (nodes.length > 1) join(nodes[nodes.length - 1], nodes[0], true); out.push({c: 'Z'}); }
  }
  return out;
}
export const nodesToD = (subs, dec) => segsToD(nodesToSegs(subs), dec);

const lerp = (a, b, t) => ({x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t});
export const segmentCount = s => s.closed && s.nodes.length > 1 ? s.nodes.length : s.nodes.length - 1;
export function pointOn(sub, k, t) {
  const a = sub.nodes[k], b = sub.nodes[(k + 1) % sub.nodes.length];
  if (!a.o && !b.i) return lerp(a, b, t);
  const p = a.o || a, q = b.i || b;
  const ab = lerp(a, p, t), bc = lerp(p, q, t), cd = lerp(q, b, t);
  return lerp(lerp(ab, bc, t), lerp(bc, cd, t), t);
}
/** แทรกจุดโดยรูปไม่เปลี่ยน คืนลำดับจุดใหม่ */
export function insertNode(sub, k, t) {
  const a = sub.nodes[k], b = sub.nodes[(k + 1) % sub.nodes.length];
  let nd;
  if (!a.o && !b.i) nd = {...lerp(a, b, t), i: null, o: null};
  else {
    const p = a.o || a, q = b.i || b;
    const ab = lerp(a, p, t), bc = lerp(p, q, t), cd = lerp(q, b, t);
    const l = lerp(ab, bc, t), r = lerp(bc, cd, t);
    nd = {...lerp(l, r, t), i: l, o: r};
    a.o = ab; b.i = cd;
  }
  sub.nodes.splice(k + 1, 0, nd);
  return k + 1;
}
export function nearestOn(subs, p) {
  let best = null;
  subs.forEach((s, si) => {
    for (let k = 0; k < segmentCount(s); k++) {
      const n = 24, d2 = t => { const q = pointOn(s, k, t); return (q.x - p.x) ** 2 + (q.y - p.y) ** 2; };
      let bt = 0, bd = Infinity;
      for (let j = 0; j <= n; j++) { const d = d2(j / n); if (d < bd) { bd = d; bt = j / n; } }
      for (let st = 1 / n; st > 1e-4; st /= 2)
        for (const t of [bt - st, bt + st]) if (t >= 0 && t <= 1 && d2(t) < bd) { bd = d2(t); bt = t; }
      if (!best || bd < best.d2) best = {si, k, t: bt, d2: bd};
    }
  });
  return best;
}
export function isSmooth(n) {
  if (!n.i || !n.o) return false;
  const ax = n.x - n.i.x, ay = n.y - n.i.y, bx = n.o.x - n.x, by = n.o.y - n.y;
  const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
  return la > 0 && lb > 0 && Math.abs(ax * by - ay * bx) / (la * lb) < 0.02 && ax * bx + ay * by > 0;
}
/** สลับจุดโค้ง/มุม */
export function toggleSmooth(sub, k) {
  const n = sub.nodes[k], len = sub.nodes.length;
  if (n.i || n.o) { n.i = n.o = null; return; }
  const p = sub.nodes[k - 1] || (sub.closed ? sub.nodes[len - 1] : null);
  const q = sub.nodes[k + 1] || (sub.closed ? sub.nodes[0] : null);
  const a = p || n, b = q || n, d = Math.hypot(b.x - a.x, b.y - a.y);
  if (!d) return;
  const u = {x: (b.x - a.x) / d, y: (b.y - a.y) / d};
  if (p) { const l = Math.hypot(n.x - p.x, n.y - p.y) / 3; n.i = {x: n.x - u.x * l, y: n.y - u.y * l}; }
  if (q) { const l = Math.hypot(q.x - n.x, q.y - n.y) / 3; n.o = {x: n.x + u.x * l, y: n.y + u.y * l}; }
}

// ------------------------------------------------------------ รูปทรงพื้นฐานเป็น path
export function rectRaw(x, y, w, h, rx = 0, ry = 0) {
  rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
  if (!(rx > 0 && ry > 0)) return [['M', x, y], ['H', x + w], ['V', y + h], ['H', x], ['Z']];
  const A = (px, py) => ['A', rx, ry, 0, 0, 1, px, py];
  return [['M', x + rx, y], ['H', x + w - rx], A(x + w, y + ry), ['V', y + h - ry], A(x + w - rx, y + h),
    ['H', x + rx], A(x, y + h - ry), ['V', y + ry], A(x + rx, y), ['Z']];
}
export const ellipseRaw = (cx, cy, rx, ry) => [['M', cx - rx, cy], ['A', rx, ry, 0, 0, 1, cx, cy - ry],
  ['A', rx, ry, 0, 0, 1, cx + rx, cy], ['A', rx, ry, 0, 0, 1, cx, cy + ry], ['A', rx, ry, 0, 0, 1, cx - rx, cy], ['Z']];
export const parsePoints = s => {
  const n = (s.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) || []).map(Number), out = [];
  for (let i = 0; i + 1 < n.length; i += 2) out.push({x: n[i], y: n[i + 1]});
  return out;
};
