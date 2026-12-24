// ลากเส้นขอบของพื้นสีเรียบเป็นเส้นตรงและเส้นโค้งเบซิเยร์ สำหรับโลโก้ ไอคอน และลายเส้น
// ขั้นตอน: แยกชิ้น -> รวมจุดเล็กเข้ากับข้างเคียง -> เส้นขอบละเอียดกว่าพิกเซล -> หามุม -> ปรับเป็นเส้นโค้งน้อยจุด

/** แยกพื้นที่สีเดียวกันที่ติดกัน คืน {id, list:[{label, n, x0, y0, x1, y1}]} */
export function regions(label, w, h) {
  const id = new Int32Array(w * h).fill(-1), list = [], st = [];
  for (let i = 0; i < id.length; i++) {
    if (id[i] >= 0) continue;
    const l = label[i], r = {label: l, n: 0, x0: w, y0: h, x1: 0, y1: 0}, me = list.push(r) - 1; st.push(i); id[i] = me;
    while (st.length) {
      const j = st.pop(), x = j % w, y = (j - x) / w; r.n++; if (x < r.x0) r.x0 = x; if (x > r.x1) r.x1 = x; if (y < r.y0) r.y0 = y; if (y > r.y1) r.y1 = y;
      if (x && id[j - 1] < 0 && label[j - 1] === l) { id[j - 1] = me; st.push(j - 1); } if (x < w - 1 && id[j + 1] < 0 && label[j + 1] === l) { id[j + 1] = me; st.push(j + 1); }
      if (y && id[j - w] < 0 && label[j - w] === l) { id[j - w] = me; st.push(j - w); } if (y < h - 1 && id[j + w] < 0 && label[j + w] === l) { id[j + w] = me; st.push(j + w); }
    }
  }
  return {id, list};
}
/** ชิ้นที่เล็กกว่า min พิกเซล ให้เป็นสีของข้างเคียงที่ติดกันยาวสุด (แก้ label ตรง ๆ) */
export function despeckle(label, w, h, min) {
  for (let pass = 0; pass < 3; pass++) {
    const {id, list} = regions(label, w, h), votes = new Map();
    const vote = (a, b) => { if (list[id[a]].n < min && label[a] !== label[b]) { let m = votes.get(id[a]); if (!m) votes.set(id[a], m = new Map()); m.set(label[b], (m.get(label[b]) || 0) + (list[id[b]].n < min ? 0.01 : 1)); } };
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { if (x < w - 1 && id[i] !== id[i + 1]) { vote(i, i + 1); vote(i + 1, i); } if (y < h - 1 && id[i] !== id[i + w]) { vote(i, i + w); vote(i + w, i); } }
    if (!votes.size) return;
    const to = new Map([...votes].map(([k, m]) => [k, [...m].sort((a, b) => b[1] - a[1])[0][0]]));
    for (let i = 0; i < id.length; i++) { const t = to.get(id[i]); if (t !== undefined) label[i] = t; }
  }
}
/** เส้นขอบที่ค่าครึ่งหนึ่งของหน้ากากที่เบลอเล็กน้อย คืนวงปิดหลายวง หน่วยพิกเซลจากมุมหน้ากาก */
export function loops(mask, w, h, soft) {
  let f = new Float32Array(mask); const c = soft ? 0.5 : 0.75, e = (1 - c) / 2;
  for (let p = 0; p < (soft ? 2 : 1); p++) {
    const g = new Float32Array(w * h), k = new Float32Array(w * h);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) g[i] = f[i] * c + ((x ? f[i - 1] : 0) + (x < w - 1 ? f[i + 1] : 0)) * e;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) k[i] = g[i] * c + ((y ? g[i - w] : 0) + (y < h - 1 ? g[i + w] : 0)) * e;
    f = k;
  }
  const next = new Map(), H = (x, y) => 2 * (y * w + x), V = (x, y) => 2 * (y * w + x) + 1, link = (a, b) => next.set(a, b);
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const i = y * w + x, a = f[i] > 0.5, b = f[i + 1] > 0.5, d = f[i + w] > 0.5, cc = f[i + w + 1] > 0.5, k = (a ? 1 : 0) | (b ? 2 : 0) | (cc ? 4 : 0) | (d ? 8 : 0);
    if (!k || k === 15) continue;
    const T = H(x, y), B = H(x, y + 1), L = V(x, y), R = V(x + 1, y);           // ด้านในอยู่ขวามือเมื่อเดินตามเส้น
    switch (k) {
      case 1: link(L, T); break; case 2: link(T, R); break; case 3: link(L, R); break; case 4: link(R, B); break; case 6: link(T, B); break; case 7: link(L, B); break;
      case 8: link(B, L); break; case 9: link(B, T); break; case 11: link(B, R); break; case 12: link(R, L); break; case 13: link(R, T); break; case 14: link(T, L); break;
      default: { const mid = (f[i] + f[i + 1] + f[i + w] + f[i + w + 1]) / 4 > 0.5; if (k === 5) { if (mid) { link(L, B); link(R, T); } else { link(L, T); link(R, B); } } else if (mid) { link(T, L); link(B, R); } else { link(T, R); link(B, L); } }
    }
  }
  const at = id => { const v = id & 1, i = id >> 1, x = i % w, y = (i - x) / w, p = f[i], q = f[v ? i + w : i + 1], t = (0.5 - p) / (q - p); return v ? {x: x + 0.5, y: y + t + 0.5} : {x: x + t + 0.5, y: y + 0.5}; };
  const out = [];
  for (const s of [...next.keys()]) { if (!next.has(s)) continue; const l = []; let k = s; while (next.has(k)) { l.push(at(k)); const n = next.get(k); next.delete(k); k = n; } if (l.length > 3) out.push(l); }
  return out;
}

const sub = (a, b) => ({x: a.x - b.x, y: a.y - b.y}), add = (a, b, k = 1) => ({x: a.x + b.x * k, y: a.y + b.y * k}), dot = (a, b) => a.x * b.x + a.y * b.y, len = a => Math.hypot(a.x, a.y), unit = a => { const l = len(a) || 1; return {x: a.x / l, y: a.y / l}; };
/** จุดห่างเท่ากันรอบวง */
function even(l, step = 1) {
  const n0 = l.length, cum = [0]; for (let i = 1; i <= n0; i++) cum.push(cum[i - 1] + len(sub(l[i % n0], l[i - 1])));
  const all = cum[n0], n = Math.max(8, Math.round(all / step)), out = []; for (let i = 0, j = 0; i < n; i++) { const d = all * i / n; while (cum[j + 1] < d) j++; const t = (d - cum[j]) / (cum[j + 1] - cum[j] || 1); out.push(add(l[j], sub(l[(j + 1) % n0], l[j]), t)); }
  return out;
}
const lineDev = (p, a, b) => { const d = sub(b, a), L = len(d); let m = 0; for (const q of p) { const v = L < 1e-6 ? len(sub(q, a)) : Math.abs(d.x * (q.y - a.y) - d.y * (q.x - a.x)) / L; if (v > m) m = v; } return m; };
/** มุมจริงของวง: เลี้ยวแรงในระยะสั้น ไม่ใช่โค้งรัศมีเล็ก */
function corners(p, k) {
  const n = p.length, S = Math.round(3.4 + 0.7 * k); if (n < S * 5) return [];
  const g = i => p[(i % n + n) % n], turn = (i, s) => { const a = sub(g(i), g(i - s)), b = sub(g(i + s), g(i)); return Math.abs(Math.atan2(a.x * b.y - a.y * b.x, dot(a, b))); };
  const a = p.map((_, i) => turn(i, S)), found = [];
  for (let i = 0; i < n; i++) {
    if (a[i] < 0.5) continue; let top = true; for (let d = 1; d < S; d++) if (a[(i + d) % n] > a[i] || a[(i - d + n) % n] >= a[i]) { top = false; break; }
    if (top && turn(i, Math.round(S * 1.8)) < a[i] * 1.4) found.push(i);
  }
  return found.map((i, j) => {
    // มุมที่เบลอมนไป: ต่อแนวสองข้างให้ชนกัน
    const m = found.length, gap = d => m < 2 ? n : d > 0 ? (found[(j + 1) % m] - i + n) % n : (i - found[(j - 1 + m) % m] + n) % n, r = d => Math.min(S * 2.5 | 0, Math.max(S, gap(d) - 3)), a1 = g(i - r(-1)), a2 = g(i - S + 2), b1 = g(i + r(1)), b2 = g(i + S - 2), u = sub(a2, a1), v = sub(b2, b1), x = u.x * v.y - u.y * v.x; let c = g(i);
    if (Math.abs(x) > 0.05 * len(u) * len(v)) { const t = ((b1.x - a1.x) * v.y - (b1.y - a1.y) * v.x) / x, q = add(a1, u, t); if (len(sub(q, c)) < S) c = q; }
    return {i, c};
  });
}
// ---- ปรับเส้นโค้งเข้ากับจุด (Schneider, Graphics Gems 1990)
const bez = (b, t) => { const s = 1 - t, w = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]; return {x: b[0].x * w[0] + b[1].x * w[1] + b[2].x * w[2] + b[3].x * w[3], y: b[0].y * w[0] + b[1].y * w[1] + b[2].y * w[2] + b[3].y * w[3]}; };
function fit(p, t1, t2, tol, k, out, depth = 0) {
  const n = p.length, a = p[0], z = p[n - 1], chord = len(sub(z, a));
  if (n < 3) { out.push([a, add(a, t1, chord / 3), add(z, t2, chord / 3), z]); return; }
  let u = [0]; for (let i = 1; i < n; i++) u.push(u[i - 1] + len(sub(p[i], p[i - 1]))); u = u.map(x => x / u[n - 1]);
  let b, worst = 0, at = n >> 1;
  for (let it = 0; it < 8; it++) {
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
    for (let i = 0; i < n; i++) { const t = u[i], s = 1 - t, b1 = 3 * s * s * t, b2 = 3 * s * t * t, A = {x: t1.x * b1, y: t1.y * b1}, B = {x: t2.x * b2, y: t2.y * b2}, k0 = s * s * s + b1, k1 = b2 + t * t * t, d = {x: p[i].x - a.x * k0 - z.x * k1, y: p[i].y - a.y * k0 - z.y * k1}; c00 += dot(A, A); c01 += dot(A, B); c11 += dot(B, B); x0 += dot(A, d); x1 += dot(B, d); }
    const det = c00 * c11 - c01 * c01; let l = det ? (x0 * c11 - x1 * c01) / det : 0, r = det ? (c00 * x1 - c01 * x0) / det : 0;
    if (!(l > chord * 0.01) || !(r > chord * 0.01) || l > u.length * 4 || r > u.length * 4) l = r = chord / 3;
    b = [a, add(a, t1, l), add(z, t2, r), z]; worst = 0;
    for (let i = 1; i < n - 1; i++) { const e = len(sub(bez(b, u[i]), p[i])); if (e > worst) { worst = e; at = i; } }
    if (worst <= tol) { out.push(b); return; }
    if (worst > tol * 5) break;
    for (let i = 1; i < n - 1; i++) {                         // Newton-Raphson
      const t = u[i], s = 1 - t, d = sub(bez(b, t), p[i]), q1 = {x: 3 * (s * s * (b[1].x - b[0].x) + 2 * s * t * (b[2].x - b[1].x) + t * t * (b[3].x - b[2].x)), y: 3 * (s * s * (b[1].y - b[0].y) + 2 * s * t * (b[2].y - b[1].y) + t * t * (b[3].y - b[2].y))},
        q2 = {x: 6 * (s * (b[2].x - 2 * b[1].x + b[0].x) + t * (b[3].x - 2 * b[2].x + b[1].x)), y: 6 * (s * (b[2].y - 2 * b[1].y + b[0].y) + t * (b[3].y - 2 * b[2].y + b[1].y))}, den = dot(q1, q1) + dot(d, q2);
      if (den) u[i] = Math.min(1, Math.max(0, t - dot(d, q1) / den));
    }
  }
  if (depth > 40) { out.push(b); return; }
  at = Math.min(n - 2, Math.max(1, at)); const r = Math.min(4 + 2 * k | 0, at, n - 1 - at), m = unit(sub(p[at - r], p[at + r]));
  fit(p.slice(0, at + 1), t1, m, tol, k, out, depth + 1); fit(p.slice(at), {x: -m.x, y: -m.y}, t2, tol, k, out, depth + 1);
}
/** ช่วงระหว่างสองมุม: ท่อนยาวที่ตรงเป็นเส้นตรง ที่เหลือเป็นเส้นโค้งที่ต่อกันเรียบ */
function section(p, tol, k, t0 = null, t9 = null) {
  const n = p.length, runs = [], RUN = 60; let i = 0;
  while (i + RUN < n) {
    if (lineDev(p.slice(i, i + RUN), p[i], p[i + RUN - 1]) > 0.45) { i += 4; continue; }
    let j = i + RUN; while (j < n && lineDev(p.slice(i, Math.min(n, j + 12)), p[i], p[Math.min(n, j + 12) - 1]) <= 0.45) j = Math.min(n, j + 12) + (j + 12 >= n ? 1 : 0);
    runs.push([i, Math.min(n - 1, j - 1)]); i = Math.min(n - 1, j - 1);
  }
  const out = [], s = Math.min(4 + k | 0, n - 1), dir = r => unit(sub(p[r[1]], p[r[0]])); let at = 0, t = t0 || unit(sub(p[s], p[0]));
  const curveTo = (e, t2) => { if (e <= at) return; const l = []; fit(p.slice(at, e + 1), t, t2, tol, k, l); for (const b of l) out.push({c: 'C', x1: b[1].x, y1: b[1].y, x2: b[2].x, y2: b[2].y, x: b[3].x, y: b[3].y}); };
  for (const r of runs) { const d = dir(r); curveTo(r[0], {x: -d.x, y: -d.y}); out.push({c: 'L', x: p[r[1]].x, y: p[r[1]].y}); at = r[1]; t = d; }
  curveTo(n - 1, t9 || unit(sub(p[n - 1 - s], p[n - 1]))); return out;
}
/** วงจุดปิด -> ลำดับคำสั่ง M L C Z */
export function curve(loop, tol, k = 1) {
  const p = even(loop), n = p.length, cs = corners(p, k), drop = Math.round(2 + k), out = [], g = i => p[(i % n + n) % n];
  if (!cs.length) {
    const r = 3 + k | 0, t = unit(sub(g(r), g(-r))); out.push({c: 'M', x: p[0].x, y: p[0].y}, ...section([...p, p[0]], tol, k, t, {x: -t.x, y: -t.y}));
  } else {
    out.push({c: 'M', x: cs[0].c.x, y: cs[0].c.y});
    cs.forEach((c, j) => {
      const d = cs[(j + 1) % cs.length], end = j + 1 < cs.length ? d.i : d.i + n, mid = []; for (let i = c.i + drop; i <= end - drop; i++) mid.push(g(i));
      if (mid.length < 2 || lineDev(mid, c.c, d.c) <= Math.max(0.6, tol * 1.5)) { out.push({c: 'L', x: d.c.x, y: d.c.y}); return; }
      out.push(...section([c.c, ...mid, d.c], tol, k));
    });
  }
  out.push({c: 'Z'}); return out;
}
/** พื้นที่สี -> ชิ้นเรียงจากล่างขึ้นบน [{label, segs}] ชิ้นล่างลอดใต้ชิ้นบนเล็กน้อย จึงไม่มีรอยต่อ */
export function outline({label, alt, frac}, w, h, {min = 12, tol = 0.6, k = 1, under = 2} = {}) {
  despeckle(label, w, h, min);
  const {id, list} = regions(label, w, h), order = list.map((r, i) => ({...r, i, area: (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1)})).filter(r => r.label >= 0 && r.n >= min).sort((a, b) => b.area - a.area || b.n - a.n), rank = new Int32Array(list.length).fill(-1);
  order.forEach((r, k) => { rank[r.i] = k; });
  const P = under + 1, out = [];
  for (const r of order) {
    const W = r.x1 - r.x0 + 1 + P * 2, H = r.y1 - r.y0 + 1 + P * 2, m = new Uint8Array(W * H), me = rank[r.i], src = (x, y) => { const X = x + r.x0 - P, Y = y + r.y0 - P; return X < 0 || Y < 0 || X >= w || Y >= h ? -1 : id[Y * w + X]; };
    for (let y = P; y < H - P; y++) for (let x = P; x < W - P; x++) if (src(x, y) === r.i) m[y * W + x] = 1;
    // ช่องข้างในที่มีชิ้นอื่นทับ ให้เต็มไว้ (ช่องโปร่งใสยังเป็นช่อง)
    const seen = new Uint8Array(W * H), st = [0]; seen[0] = 1;
    while (st.length) { const j = st.pop(), x = j % W; for (const q of [x ? j - 1 : -1, x < W - 1 ? j + 1 : -1, j - W, j + W]) if (q >= 0 && q < seen.length && !seen[q] && !m[q]) { seen[q] = 1; st.push(q); } }
    for (let i = 0; i < m.length; i++) if (!seen[i] && !m[i]) { const s = src(i % W, (i / W) | 0); if (s >= 0 && list[s].label >= 0) m[i] = 1; }
    for (let k = 0; k < under; k++) {                          // ลอดใต้ชิ้นที่อยู่บนกว่าเล็กน้อย
      const grow = []; for (let i = W; i < m.length - W; i++) if (!m[i] && (m[i - 1] || m[i + 1] || m[i - W] || m[i + W])) { const s = src(i % W, (i / W) | 0); if (s >= 0 && rank[s] > me) grow.push(i); } for (const i of grow) m[i] = 1;
    }
    // ขอบที่เบลอ: ค่าระหว่างศูนย์ถึงหนึ่งตามสัดส่วนสีที่ปน
    const field = new Float32Array(m), hit = (x, y) => x >= 0 && y >= 0 && x < W && y < H ? m[y * W + x] : 0;
    for (let y = P - 1; y <= H - P; y++) for (let x = P - 1; x <= W - P; x++) { const X = x + r.x0 - P, Y = y + r.y0 - P; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X, q = alt[j]; if (q < 0) continue; const qx = q % w; field[y * W + x] = m[y * W + x] * (1 - frac[j]) + hit(qx - r.x0 + P, (q - qx) / w - r.y0 + P) * frac[j]; }
    const segs = []; for (const l of loops(field, W, H, k > 1.5)) segs.push(...curve(l, tol, k).map(s => { const o = {...s}; for (const k of ['x', 'x1', 'x2']) if (k in o) o[k] = Math.min(w, Math.max(0, o[k] + r.x0 - P)); for (const k of ['y', 'y1', 'y2']) if (k in o) o[k] = Math.min(h, Math.max(0, o[k] + r.y0 - P)); return o; }));
    if (segs.length) out.push({label: r.label, segs});
  }
  return out;
}
