// ข้อความต้นฉบับของไฟล์: จำว่าแต่ละแท็กเขียนไว้อย่างไร แล้วเขียนกลับแบบเดิม ต่างเฉพาะที่แก้จริง
// บันทึกของแต่ละโหนด (RAW) ไม่ถูกแก้ มีแต่เปลี่ยนทั้งก้อน จึงย้อนกลับได้เหมือนการแก้อื่น
const XMLNS = 'http://www.w3.org/2000/xmlns/';
export const RAW = new WeakMap();
const NAME = '[^\\s=/<>"\']+', ATTR = new RegExp(`(\\s*)(${NAME})(\\s*=\\s*)("[^"]*"|'[^']*')`, 'y');

/** จับคู่ข้อความกับต้นไม้ XML คืนตำแหน่งจบของแท็กราก หรือ -1 ถ้าจับคู่ไม่ได้ (จะเขียนแบบมาตรฐานแทน) */
export function learn(text, start, root) {
  const recs = []; let i = start, cur = null, next = root; const stack = [];
  const fail = -1, put = (n, r) => recs.push([n, r]);
  for (;;) {
    if (i >= text.length) return fail;
    if (text[i] !== '<') {
      if (!cur) return fail;
      const e = text.indexOf('<', i); if (e < 0 || !next || next.nodeType !== 3) return fail;
      const a = next; next = next.nextSibling;
      if (next && next.nodeType === 3) { while (next && next.nodeType === 3) next = next.nextSibling; } else put(a, {raw: text.slice(i, e), data: a.data});   // ข้อความยาวที่ถูกแบ่งหลายโหนด เขียนใหม่ได้
      i = e; continue;
    }
    if (text.startsWith('</', i)) {
      const e = text.indexOf('>', i); if (e < 0 || !cur || next) return fail;
      cur.rec.end = text.slice(i, e + 1); i = e + 1; next = cur.el.nextSibling; cur = stack.pop() || null;
      if (!cur) break; continue;
    }
    const special = text.startsWith('<!--', i) ? ['-->', 8] : text.startsWith('<![CDATA[', i) ? [']]>', 4] : text.startsWith('<?', i) ? ['?>', 7] : null;
    if (special) {
      const e = text.indexOf(special[0], i + 2); if (e < 0 || !cur || !next || next.nodeType !== special[1]) return fail;
      put(next, {raw: text.slice(i, e + special[0].length), data: next.data}); i = e + special[0].length; next = next.nextSibling; continue;
    }
    const m = new RegExp(`<(${NAME})`, 'y'); m.lastIndex = i; const t = m.exec(text);
    if (!t || !next || next.nodeType !== 1 || next.nodeName !== t[1]) return fail;
    const el = next, attrs = []; let j = m.lastIndex, a;
    for (ATTR.lastIndex = j; (a = ATTR.exec(text)); j = ATTR.lastIndex) { const at = el.getAttributeNode(a[2]); if (!at) return fail; attrs.push({lead: a[1], name: a[2], eq: a[3], raw: a[4], value: at.value}); }
    const z = /\s*(\/?)>/y; z.lastIndex = j; const q = z.exec(text); if (!q) return fail;
    const known = new Set(attrs.map(x => x.name)), implied = [...el.attributes].filter(x => !known.has(x.name)).map(x => [x.name, x.value]);     // ค่าที่ DTD เติมให้
    const rec = {name: t[1], attrs, tail: text.slice(j, z.lastIndex - q[1].length - 1), empty: !!q[1], end: '', implied: implied.length ? new Map(implied) : null};
    put(el, rec); i = z.lastIndex;
    if (rec.empty) { if (el.firstChild) return fail; next = el.nextSibling; if (!cur) break; }
    else { if (cur) stack.push(cur); cur = {el, rec}; next = el.firstChild; }
  }
  for (const [n, r] of recs) { if (r.attrs) r.key = r.attrs.map(x => x.lead + x.name + x.eq + x.raw).join('') + r.tail + (r.empty ? '/' : '') + r.end; RAW.set(n, r); }
  return i;
}
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&#160;');
const escAttr = (s, q) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/[\t\n\r]/g, c => `&#${c.charCodeAt(0)};`).replace(q === "'" ? /'/g : /"/g, q === "'" ? '&#39;' : '&quot;');

/** เขียนโหนดเป็นข้อความ spans (Map) ถ้าให้มา จะเก็บช่วงของแต่ละแท็ก */
export function write(root, {crlf = false, base = 0, spans = null} = {}) {
  const out = []; let n = base; const put = s => { out.push(s); n += s.length; }, nl = s => crlf ? s.replace(/\r?\n/g, '\r\n') : s;
  const lookup = (el, p) => { const up = el.parentNode; return up && up.nodeType === 1 ? up.lookupNamespaceURI(p) : null; };
  const node = el => {
    const r = RAW.get(el);
    if (el.nodeType === 3) { put(r && r.data === el.data ? r.raw : nl(esc(el.data))); return; }
    if (el.nodeType !== 1) {
      if (r && r.data === el.data) put(r.raw); else if (el.nodeType === 8) put(nl(`<!--${el.data}-->`)); else if (el.nodeType === 4) put(nl(`<![CDATA[${el.data}]]>`)); else if (el.nodeType === 7) put(`<?${el.target}${el.data ? ' ' + nl(el.data) : ''}?>`);
      return;
    }
    const start = n, rec = r && r.name === el.nodeName ? r : null, done = new Set(); let lead = ' ';
    put('<' + el.nodeName);
    if (rec) for (const a of rec.attrs) {
      done.add(a.name); const v = el.getAttributeNode(a.name); if (!v) continue;
      put(v.value === a.value ? a.lead + a.name + a.eq + a.raw : a.lead + a.name + a.eq + a.raw[0] + escAttr(v.value, a.raw[0]) + a.raw[0]);
      if (/\n/.test(a.lead)) lead = a.lead;
    }
    // ชื่อย่อ namespace ที่แท็กนี้ใช้แต่ยังไม่มีใครประกาศ
    const own = p => el.getAttributeNS(XMLNS, p || 'xmlns');
    if (own(el.prefix) === null && (lookup(el, el.prefix) || null) !== (el.namespaceURI || null)) put(` xmlns${el.prefix ? ':' + el.prefix : ''}="${escAttr(el.namespaceURI || '', '"')}"`);
    const declared = new Set();
    for (const a of el.attributes) {
      if (done.has(a.name) || (rec && rec.implied && rec.implied.get(a.name) === a.value)) continue;
      if (a.prefix && a.prefix !== 'xml' && a.prefix !== 'xmlns' && a.prefix !== el.prefix && own(a.prefix) === null && lookup(el, a.prefix) !== a.namespaceURI && !declared.has(a.prefix)) { declared.add(a.prefix); put(` xmlns:${a.prefix}="${escAttr(a.namespaceURI, '"')}"`); }
      put(`${lead}${a.name}="${escAttr(a.value, '"')}"`);
    }
    if (rec) put(rec.tail);
    if (!el.firstChild && (!rec || rec.empty)) put('/>');
    else { put('>'); for (let c = el.firstChild; c; c = c.nextSibling) node(c); put(rec && rec.end || `</${el.nodeName}>`); }
    if (spans) spans.set(el, [start, n]);
  };
  node(root); return out.join('');
}

// ------------------------------------------------------------ เปลี่ยนต้นไม้เดิมให้เหมือนต้นไม้ใหม่ โดยเก็บโหนดเดิมไว้มากที่สุด
const kin = (a, b) => a.nodeType === b.nodeType && (a.nodeType !== 1 || (a.nodeName === b.nodeName && a.namespaceURI === b.namespaceURI)) && (a.nodeType !== 7 || a.target === b.target);
/** คะแนนความเหมือน 0 = คนละชิ้น */
function likeness(a, b) {
  if (!kin(a, b)) return 0;
  if (a.nodeType !== 1) return a.data === b.data ? 3 : 1;
  const x = a.getAttribute('id'), y = b.getAttribute('id'); if (x && y && x !== y) return 0.5;
  return x && x === y ? 6 : a.isEqualNode(b) ? 5 : 2;
}
/** จับคู่ลูก: หัวและท้ายที่เหมือนกันก่อน แล้วหาคู่ที่ดีที่สุดตรงกลาง */
function pairs(A, B) {
  const m = new Map(); let s = 0, e = 0; const top = Math.min(A.length, B.length);
  while (s < top && likeness(A[s], B[s]) >= 3) { m.set(B[s], A[s]); s++; }
  while (e < top - s && likeness(A[A.length - 1 - e], B[B.length - 1 - e]) >= 3) { m.set(B[B.length - 1 - e], A[A.length - 1 - e]); e++; }
  const a = A.slice(s, A.length - e), b = B.slice(s, B.length - e); if (!a.length || !b.length) return m;
  if (a.length * b.length > 4000) { let i = 0; for (const n of b) { let j = i; while (j < a.length && j < i + 30 && !kin(a[j], n)) j++; if (j < a.length && kin(a[j], n)) { m.set(n, a[j]); i = j + 1; } } return m; }
  const W = b.length + 1, T = new Float32Array((a.length + 1) * W), L = (i, j) => likeness(a[i], b[j]), l = new Float32Array(a.length * b.length);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) { const k = l[i * b.length + j] = L(i, j); T[i * W + j] = Math.max(T[(i + 1) * W + j], T[i * W + j + 1], k ? k + T[(i + 1) * W + j + 1] : 0); }
  for (let i = 0, j = 0; i < a.length && j < b.length;) { const k = l[i * b.length + j]; if (k && T[i * W + j] === k + T[(i + 1) * W + j + 1]) { m.set(b[j++], a[i++]); } else if (T[(i + 1) * W + j] >= T[i * W + j + 1]) i++; else j++; }
  return m;
}
const same = (x, y) => x === y || (!!x && !!y && (x.attrs ? x.key === y.key : x.raw === y.raw && x.data === y.data));
/** note(โหนด, บันทึกเดิม, บันทึกใหม่) ถูกเรียกเมื่อวิธีเขียนเปลี่ยน */
export function morph(a, b, note) {
  const x = RAW.get(a), y = RAW.get(b); if (!same(x, y)) note(a, x, y);
  if (a.nodeType !== 1) { if (a.data !== b.data) a.data = b.data; return; }
  for (const at of [...a.attributes]) if (!b.hasAttributeNS(at.namespaceURI, at.localName)) a.removeAttributeNS(at.namespaceURI, at.localName);
  for (const at of b.attributes) { const o = a.getAttributeNodeNS(at.namespaceURI, at.localName); if (!o || o.value !== at.value) a.setAttributeNS(at.namespaceURI, at.name, at.value); }
  const B = [...b.childNodes], m = pairs([...a.childNodes], B), keep = new Set(m.values());
  for (const c of [...a.childNodes]) if (!keep.has(c)) c.remove();
  let at = a.firstChild;
  for (const c of B) { const o = m.get(c); if (o) { morph(o, c, note); at = o.nextSibling; } else a.insertBefore(c, at); }
}
