// ตัดและยุบข้อความให้ตรงกับที่เบราว์เซอร์วาด
/** ตัวอักษรที่เบราว์เซอร์นับได้จริงหลังยุบช่องว่าง ต่อหนึ่งท่อนข้อความ */
export function collapse(parts, total, pre) {
  const join = l => l.reduce((n, s) => n + s.length, 0);
  if (pre) { const l = parts.map(s => s.replace(/[\n\t\r]/g, ' ')); return join(l) === total ? l : null; }
  for (const nl of [' ', '']) for (const trim of [true, false]) {
    let gap = true; const out = parts.map(s => { let o = ''; for (const c of s.replace(/\r?\n/g, nl).replace(/\t/g, ' ')) { if (c === ' ') { if (gap) continue; gap = true; } else gap = false; o += c; } return o; });
    if (trim) for (let i = out.length - 1; i >= 0; i--) { if (!out[i]) continue; out[i] = out[i].replace(/ $/, ''); if (out[i]) break; }
    if (join(out) === total) return out;
  }
  return null;
}
/** แบ่งตามอักษรไทย/อื่น เพราะฟอนต์ที่ไม่มีไทย เบราว์เซอร์จะใช้คนละฟอนต์ */
export function byScript(s) {
  const out = []; let cur = null;
  for (const c of s) {
    const k = /[\u0e00-\u0e7f]/.test(c) ? 'th' : /[\p{L}\p{N}]/u.test(c) ? 'x' : null;
    if (cur && (k === null || cur.k === null || cur.k === k)) { cur.s += c; cur.k = cur.k || k; } else out.push(cur = {k, s: c});
  }
  return out.map(o => o.s);
}
