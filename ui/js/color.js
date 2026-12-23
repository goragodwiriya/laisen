// สี: อ่านค่าสี CSS, แปลง hex / hsv, และแก้ข้อความ style โดยไม่แตะส่วนอื่น
const NAMED = {black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00',
  gray: '#808080', grey: '#808080', silver: '#c0c0c0', maroon: '#800000', olive: '#808000', lime: '#00ff00',
  aqua: '#00ffff', cyan: '#00ffff', teal: '#008080', navy: '#000080', fuchsia: '#ff00ff', magenta: '#ff00ff',
  purple: '#800080', orange: '#ffa500', pink: '#ffc0cb', brown: '#a52a2a', gold: '#ffd700'};
const hex2 = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
export const toHex = (r, g, b) => '#' + hex2(r) + hex2(g) + hex2(b);

let probe = null;
/** คืน {hex:'#rrggbb', a:0..1} หรือ null ถ้าไม่ใช่สี (none, url, currentColor) */
export function parseColor(s) {
  if (!s) return null;
  s = s.trim().toLowerCase();
  if (NAMED[s]) return {hex: NAMED[s], a: 1};
  if (s === 'transparent') return {hex: '#000000', a: 0};
  let m = /^#([0-9a-f]{3,8})$/.exec(s);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map(c => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    return {hex: '#' + h.slice(0, 6), a: h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1};
  }
  m = /^rgba?\(\s*([\d.]+)(%?)[\s,]+([\d.]+)%?[\s,]+([\d.]+)%?(?:[\s,/]+([\d.]+)(%?))?\s*\)$/.exec(s);
  if (m) {
    const k = m[2] ? 2.55 : 1;
    return {hex: toHex(m[1] * k, m[3] * k, m[4] * k), a: m[5] === undefined ? 1 : +m[5] / (m[6] ? 100 : 1)};
  }
  if (/^(none|inherit|initial|unset|currentcolor|context-)/.test(s) || s.includes('url(') || typeof document === 'undefined') return null;
  probe = probe || document.createElement('canvas').getContext('2d');   // ชื่อสีอื่นและ hsl() ให้เบราว์เซอร์แปลง
  probe.fillStyle = '#010203'; probe.fillStyle = s;
  const r = probe.fillStyle;
  return r === '#010203' ? null : parseColor(r);
}

export function hexToHsv(hex) {
  const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return {h: h * 60, s: mx ? d / mx : 0, v: mx};
}
export function hsvToHex({h, s, v}) {
  const f = n => { const k = (n + h / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))); };
  return toHex(f(5), f(3), f(1));
}

// ------------------------------------------------------------ style="..."
/** แยกประกาศใน style คำนึงถึงวงเล็บและเครื่องหมายคำพูด (url(data:...;base64,...)) */
export function parseStyle(text) {
  const out = [];
  let depth = 0, q = '', start = 0;
  const push = end => {
    const part = text.slice(start, end), k = part.indexOf(':');
    if (k > 0) out.push([part.slice(0, k).trim(), part.slice(k + 1).trim()]);
    start = end + 1;
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') { i++; continue; }
    if (q) { if (c === q) q = ''; }
    else if (c === '"' || c === "'") q = c;
    else if (c === '(') depth++;
    else if (c === ')') depth = Math.max(0, depth - 1);
    else if (c === ';' && !depth) push(i);
  }
  push(text.length);
  return out;
}
export const styleText = decls => decls.map(([k, v]) => `${k}:${v}`).join(';');
export const getDecl = (text, prop) => {
  const d = parseStyle(text || '').filter(([k]) => k.toLowerCase() === prop).pop();
  return d ? d[1].replace(/\s*!important$/i, '') : null;
};
/** คืนข้อความ style ใหม่ (value = null คือลบ) */
export function setDecl(text, prop, value) {
  const d = parseStyle(text || ''), k = d.findIndex(([n]) => n.toLowerCase() === prop);
  const rest = d.filter(([n], i) => n.toLowerCase() !== prop || i === k);
  if (value === null) return styleText(rest.filter(([n]) => n.toLowerCase() !== prop));
  if (k < 0) rest.push([prop, value]); else rest.find(([n]) => n.toLowerCase() === prop)[1] = value;
  return styleText(rest);
}
