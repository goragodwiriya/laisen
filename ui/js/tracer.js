// แปลงรูปภาพ (PNG JPEG WebP GIF) เป็นเส้น SVG ในเครื่อง ไม่ต่อเน็ต: ลดเป็นไม่กี่สีเรียบ แล้วลากขอบด้วย contour.js
import * as G from './geom.js';
import {h, dialog, chips, check, icon} from './ui.js';
import {SVG} from './doc.js';
import {outline} from './contour.js';
import {bytes} from './exporter.js';
import {t} from './i18n.js';

const PHOTO = 1000;                  // ด้านยาวสุดของภาพถ่าย ใหญ่กว่านี้ช้าและได้ชิ้นเล็กเกินจำเป็น
const FLAT = 1600;                   // โลโก้และลายเส้น ขยายรูปเล็กก่อน ได้ขอบเรียบกว่า
export const loadImage = uri => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error(t('ไฟล์รูปเสีย'))); im.src = uri; });

/** เกณฑ์ขาวดำอัตโนมัติ (Otsu) จากความสว่าง */
export function otsu(gray) {
  const hist = new Array(256).fill(0); for (const g of gray) hist[g]++;
  let sum = 0; hist.forEach((n, i) => { sum += n * i; });
  let wb = 0, sb = 0, best = -1, at = 127;
  for (let i = 0; i < 256; i++) {
    wb += hist[i]; if (!wb) continue;
    const wf = gray.length - wb; if (!wf) break;
    sb += i * hist[i];
    const v = wb * wf * (sb / wb - (sum - sb) / wf) ** 2;
    if (v > best) { best = v; at = i; }
  }
  return at + 1;
}
const DIR = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
/** แยกเป็นไม่กี่สีเรียบ คืน {pal, label (-1 โปร่งใส), alt, frac}
 *  พิกเซลที่เบลอตรงขอบจำไว้ด้วยว่ามีสีข้างเคียง (พิกเซล alt) ปนอยู่เท่าไร (frac) แนวขอบจึงละเอียดกว่าพิกเซล และไม่เกิดเส้นสีผสม */
export function flatten(data, w, hh, colors, photo = false) {
  const n = w * hh, D = (i, j) => Math.max(Math.abs(data[i] - data[j]), Math.abs(data[i + 1] - data[j + 1]), Math.abs(data[i + 2] - data[j + 2]));
  const label = new Int16Array(n).fill(-2), alt = new Int32Array(n).fill(-1), frac = new Float32Array(n), bins = new Map();       // -2 ยังไม่รู้
  for (let y = 0, i = 0; y < hh; y++) for (let x = 0; x < w; x++, i++) {
    const p = i * 4; if (data[p + 3] < 128) { label[i] = -1; continue; }
    const l = x && data[p - 1] >= 128 ? p - 4 : p, r = x < w - 1 && data[p + 7] >= 128 ? p + 4 : p, u = y && data[p - w * 4 + 3] >= 128 ? p - w * 4 : p, d = y < hh - 1 && data[p + w * 4 + 3] >= 128 ? p + w * 4 : p;
    if (D(l, r) > 24 || D(u, d) > 24) continue;                                      // กลางเส้นบางยังนับว่าเรียบ เพราะสองข้างเท่ากัน
    const k = (data[p] >> 3) << 10 | (data[p + 1] >> 3) << 5 | data[p + 2] >> 3, b = bins.get(k) || [0, 0, 0, 0]; b[0]++; b[1] += data[p]; b[2] += data[p + 1]; b[3] += data[p + 2]; bins.set(k, b); label[i] = -3;
  }
  let list = [...bins.values()].map(b => ({n: b[0], c: [b[1] / b[0], b[2] / b[0], b[3] / b[0]]})).sort((a, b) => b.n - a.n); if (!list.length) list = [{n: 1, c: [0, 0, 0]}];
  const all = list.reduce((s, b) => s + b.n, 0), big = list.filter(b => b.n >= all * (photo ? 0.00003 : 0.0004)); if (big.length) list = big;
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), near = (c, P) => { let k = 0, m = 1e9; P.forEach((q, i) => { const e = far(c, q); if (e < m) { m = e; k = i; } }); return [k, m]; };
  let pal = [list[0].c];
  while (pal.length < colors) { let best = null, score = 0; for (const b of list) { const m = near(b.c, pal)[1], v = m * m * Math.sqrt(b.n); if (m > (photo ? 12 : 28) && v > score) { score = v; best = b; } } if (!best) break; pal.push(best.c); }
  for (let it = 0; it < 4; it++) {
    const sum = pal.map(() => [0, 0, 0, 0, null]); for (const b of list) { const s = sum[near(b.c, pal)[0]]; s[0] += b.n; for (let i = 0; i < 3; i++) s[i + 1] += b.c[i] * b.n; if (!s[4] || b.n > s[4].n) s[4] = b; }
    pal = sum.map((s, i) => !s[0] ? pal[i] : it === 3 && !photo ? s[4].c : [s[1] / s[0], s[2] / s[0], s[3] / s[0]]);       // รอบสุดท้ายใช้สีที่พบมากสุดจริง ไม่ใช่ค่าเฉลี่ย
  }
  pal = pal.map(c => c.map(Math.round));
  const px = i => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]], cache = new Map();
  const pick = i => { const c = px(i), k = c[0] << 16 | c[1] << 8 | c[2]; let v = cache.get(k); if (v === undefined) cache.set(k, v = near(c, pal)); return v; };
  const blur = []; for (let i = 0; i < n; i++) if (label[i] === -3) { const [k, e] = pick(i); if (e < 48) label[i] = k; else { label[i] = -2; blur.push(i); } } else if (label[i] === -2) blur.push(i);
  const set = [];
  for (const i of blur) {
    const x = i % w, y = (i - x) / w, c = px(i), cand = new Map();
    for (const [dx, dy] of DIR) for (let r = 1; r <= 8; r++) { const a = x + dx * r, b = y + dy * r; if (a < 0 || b < 0 || a >= w || b >= hh) break; const j = b * w + a, l = label[j]; if (l < 0) continue; if (!cand.has(l)) cand.set(l, j); break; }
    const C = [...cand]; let best = null, m = 1e9;
    for (let p = 0; p < C.length; p++) { const A = pal[C[p][0]], e0 = far(c, A) + 6; if (e0 < m) { m = e0; best = [C[p][0], -1, 0]; }
      for (let q = p + 1; q < C.length; q++) { const B = pal[C[q][0]], v = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], t = Math.min(1, Math.max(0, ((c[0] - A[0]) * v[0] + (c[1] - A[1]) * v[1] + (c[2] - A[2]) * v[2]) / (v[0] ** 2 + v[1] ** 2 + v[2] ** 2 || 1))), e = far(c, [A[0] + v[0] * t, A[1] + v[1] * t, A[2] + v[2] * t]); if (e < m) { m = e; best = t <= 0.5 ? [C[p][0], C[q][1], t] : [C[q][0], C[p][1], 1 - t]; } } }
    const own = pick(i); if (!best || (m > 54 && own[1] < m * 0.6)) best = [own[0], -1, 0];     // เส้นบางที่ไม่มีพื้นเรียบ ใช้สีของตัวเอง
    set.push([i, ...best]);
  }
  for (const [i, k, j, t] of set) { label[i] = k; alt[i] = j; frac[i] = t; }
  // ขอบโปร่งใส: ใช้ค่าความทึบเป็นสัดส่วน
  for (let i = 0; i < n; i++) { const a = data[i * 4 + 3]; if (a === 0 || a === 255) continue; const x = i % w, y = (i - x) / w; let to = -1; for (let r = 1; r <= 8 && to < 0; r++) for (const [dx, dy] of DIR) { const X = x + dx * r, Y = y + dy * r; if (X >= 0 && Y >= 0 && X < w && Y < hh && (label[Y * w + X] < 0) !== (label[i] < 0)) { to = Y * w + X; break; } } alt[i] = to; frac[i] = to < 0 ? 0 : a < 128 ? a / 255 : 1 - a / 255; }
  return {pal, label, alt, frac};
}
/** สีพื้นที่ต่อเนื่องจากขอบภาพ ให้โปร่งใส (สีเดียวกันที่อยู่ข้างในไม่ถูกแตะ) */
export function cutout(label, w, hh) {
  const edge = [], votes = new Map(); for (let x = 0; x < w; x++) edge.push(x, (hh - 1) * w + x); for (let y = 0; y < hh; y++) edge.push(y * w, y * w + w - 1);
  for (const i of edge) if (label[i] >= 0) votes.set(label[i], (votes.get(label[i]) || 0) + 1);
  const top = [...votes].sort((a, b) => b[1] - a[1])[0]; if (!top || top[1] < edge.length * 0.25) return;       // ขอบภาพไม่ใช่สีพื้นเรียบ
  const st = edge.filter(i => label[i] === top[0]); for (const i of st) label[i] = -1;
  while (st.length) { const i = st.pop(), x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < label.length && label[j] === top[0]) { label[j] = -1; st.push(j); } }
}
/** คืน {paths:[{d, fill}], w, h} ในหน่วยพิกเซลของรูปต้นฉบับ */
export async function trace(img, {kind = 'logo', colors = 8, detail = 1, cut = false, invert = false}) {
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height, long = Math.max(W, H), k = kind === 'photo' ? Math.min(1, PHOTO / long) : Math.min(4, FLAT / long);
  const w = Math.max(1, Math.round(W * k)), hh = Math.max(1, Math.round(H * k)), c = document.createElement('canvas'); c.width = w; c.height = hh;
  const g = c.getContext('2d', {willReadFrequently: true}); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, hh);
  const r = convert(g.getImageData(0, 0, w, hh).data, w, hh, k, {kind, colors, detail, cut, invert}), dec = long > 200 ? 2 : 3;
  return {paths: r.map(o => ({d: G.segsToD(G.mapSegs(o.segs, [W / w, 0, 0, H / hh, 0, 0]), dec), fill: o.fill})), w: W, h: H};
}
/** พิกเซล RGBA ที่ย่อขยายแล้ว k เท่า -> [{segs, fill}] เรียงจากล่างขึ้นบน */
export function convert(px, w, hh, k, {kind, colors, detail, cut, invert}) {
  const photo = kind === 'photo'; if (photo) { smooth(px, w, hh); smooth(px, w, hh); }
  const f = kind === 'line' ? inkOf(px, w, hh, invert) : flatten(px, w, hh, colors, photo); if (cut && kind !== 'line') cutout(f.label, w, hh); if (photo) for (let i = 0; i < 3; i++) settle(f, w, hh);
  const min = photo ? [80, 30, 10][detail] : [14, 3, 1][detail] * Math.max(1, k * k), tol = photo ? [1.4, 0.9, 0.6][detail] : [1.1, 0.6, 0.4][detail] * Math.max(1.4, k * 0.4);
  return outline(f, w, hh, {min, tol, k: photo ? 2 : Math.max(1, k), under: photo ? 4 : 2}).map(o => ({segs: o.segs, fill: '#' + f.pal[o.label].map(v => v.toString(16).padStart(2, '0')).join('')}));
}
/** ให้แต่ละพิกเซลเป็นสีที่มากสุดใน 3x3 รอบตัว ขอบของภาพถ่ายจึงไม่เป็นฟันปลา */
function settle(f, w, hh) {
  const a = f.label.slice(), seen = new Int16Array(9), num = new Int8Array(9);
  for (let y = 1; y < hh - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; let m = 0, best = 0;
    for (let dy = -w; dy <= w; dy += w) for (let dx = -1; dx <= 1; dx++) { const l = a[i + dy + dx]; let k = 0; while (k < m && seen[k] !== l) k++; if (k === m) { seen[m] = l; num[m++] = 0; } if (++num[k] > num[best]) best = k; }
    if (num[best] > 4 && seen[best] !== a[i]) { f.label[i] = seen[best]; f.alt[i] = -1; }
  }
}
/** เบลอ 3x3 ลดจุดรบกวนของภาพถ่าย */
function smooth(px, w, hh) {
  const a = Float32Array.from(px);
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, l = x ? i - 4 : i, r = x < w - 1 ? i + 4 : i; for (let c = 0; c < 3; c++) a[i + c] = (px[l + c] + 2 * px[i + c] + px[r + c]) / 4; }
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, u = y ? i - w * 4 : i, d = y < hh - 1 ? i + w * 4 : i; for (let c = 0; c < 3; c++) px[i + c] = (a[u + c] + 2 * a[i + c] + a[d + c]) / 4; }
}
/** หมึกดำบนพื้นใส ตามเกณฑ์อัตโนมัติ */
export function inkOf(px, w, hh, invert) {
  const n = w * hh, gray = new Float32Array(n); for (let i = 0; i < n; i++) { const a = px[i * 4 + 3] / 255; gray[i] = 255 * (1 - a) + a * (0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]); }
  const th = otsu(gray.map(Math.round)), label = new Int16Array(n), alt = new Int32Array(n).fill(-1), frac = new Float32Array(n);
  let lo = 0, hi = 0, a = 0, b = 0; for (const v of gray) if (v < th) { lo += v; a++; } else { hi += v; b++; } lo = a ? lo / a : 0; hi = b ? hi / b : 255;
  for (let i = 0; i < n; i++) label[i] = (gray[i] < th) !== invert ? 0 : -1;
  for (let i = 0; i < n; i++) { const ink = gray[i] < th, t = 0.5 - Math.abs(gray[i] - th) / (hi - lo || 1); if (t <= 0.02) continue; const x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && gray[j] < th !== ink) { alt[i] = j; frac[i] = t; break; } }
  return {pal: [[0, 0, 0]], label, alt, frac};
}
export const traceSvg = r => `<svg xmlns="${SVG}" width="${r.w}" height="${r.h}" viewBox="0 0 ${r.w} ${r.h}">\n` + r.paths.map(p => `  <path fill="${/^#[0-9a-f]{6}$/.test(p.fill) ? p.fill : '#000000'}" d="${p.d}"/>`).join('\n') + '\n</svg>\n';

/** กล่องแปลงรูป คืนผล หรือ null */
export async function traceDialog(uri, mode) {
  const img = await loadImage(uri), o = {kind: 'logo', colors: 8, detail: 1, cut: false, invert: false};
  let res = null, seq = 0, timer = 0;
  return dialog(t('แปลงรูปเป็น SVG'), close => {
    const left = h('div', {class: 'card grow'}), after = h('div', {class: 'checker preview'}), info = h('p', {class: 'muted'});
    const btn = h('button', {type: 'button', class: 'btn primary', onclick: () => res && close(res)}, icon('check', 18), {open: t('เปิดเป็นไฟล์ใหม่'), insert: t('ใส่ในภาพ'), replace: t('แทนที่รูปเดิม')}[mode]);
    const run = async () => {
      const my = ++seq; btn.disabled = true; info.className = 'muted'; info.textContent = t('กำลังแปลง…');
      await new Promise(r => setTimeout(r, 40));            // ให้จอวาดข้อความก่อน เพราะงานลากเส้นใช้เครื่องเต็มที่
      if (my !== seq) return;
      try {
        const r = await trace(img, o); if (my !== seq) return;
        res = r.paths.length ? r : null; const svg = traceSvg(r), im = h('img', {alt: t('ตัวอย่าง'), src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)});
        after.replaceChildren(im); btn.disabled = !res;
        info.textContent = res ? t('{n} ชิ้น · {size}', {n: r.paths.length, size: bytes(svg.length)}) + (r.paths.length > 800 ? ' · ' + t('ชิ้นเยอะ แก้ต่อยาก ลองลดสีหรือรายละเอียด') : '') : t('ไม่พบรูปให้แปลง ลองตัวเลือกอื่น');
        info.classList.toggle('warn', r.paths.length > 800);
      } catch (e) { if (my === seq) { res = null; info.textContent = t('แปลงรูปนี้ไม่ได้'); console.warn(e); } }
    };
    const later = () => { clearTimeout(timer); timer = setTimeout(run, 120); };
    const draw = () => {
      left.replaceChildren(...[h('h3', {}, t('ชนิดรูป')), chips([['logo', t('โลโก้/ไอคอน')], ['line', t('ลายเส้นขาวดำ')], ['photo', t('ภาพถ่าย')]], o.kind, v => { o.kind = v; o.colors = v === 'photo' ? 32 : 8; draw(); }),
        o.kind === 'photo' ? h('p', {class: 'warn'}, icon('triangle-alert', 16), t('ภาพถ่ายจะแตกเป็นชิ้นเล็กจำนวนมาก แก้ต่อยาก เหมาะกับโลโก้ ไอคอน และลายเส้นมากกว่า')) : null,
        o.kind !== 'line' ? [h('h3', {}, t('จำนวนสี')), chips((o.kind === 'photo' ? [16, 32, 64] : [2, 3, 4, 6, 8, 12, 24]).map(n => [n, String(n)]), o.colors, v => { o.colors = v; draw(); })] : null,
        h('h3', {}, t('รายละเอียด')), chips([[0, t('เรียบง่าย')], [1, t('ปานกลาง')], [2, t('ละเอียด')]], o.detail, v => { o.detail = v; draw(); }),
        o.kind === 'line' ? check(t('กลับขาวเป็นดำ'), o.invert, v => { o.invert = v; later(); }) : check(t('ตัดสีพื้นหลังออก'), o.cut, v => { o.cut = v; later(); }),
        h('h3', {}, t('รูปเดิม')), h('div', {class: 'checker preview small'}, h('img', {alt: t('รูปเดิม'), src: uri})),
        h('p', {class: 'muted'}, t('แปลงในเครื่องนี้ ไม่ส่งรูปออกเน็ต'))].flat(9).filter(Boolean));
      later();
    };
    draw();
    return [h('div', {class: 'split'}, left, h('div', {class: 'card side'}, h('h3', {}, t('ตัวอย่าง')), after, info)),
      h('div', {class: 'row end'}, h('button', {type: 'button', class: 'btn ghost', onclick: () => close(null)}, t('ยกเลิก')), btn)];
  }, {wide: true}).finally(() => { seq++; clearTimeout(timer); });
}
