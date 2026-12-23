// ชิ้นส่วนหน้าจอ: สร้าง DOM, ไอคอน, เมนู, กล่องถาม, ข้อความแจ้ง
import {ICONS} from './icons.js';
import {t} from './i18n.js';

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(9)) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}
export function icon(name, size = 20) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.75, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true'})) s.setAttribute(k, v);
  s.innerHTML = ICONS[name] || '';
  return s;
}
export const iconBtn = (name, label, onclick, extra = {}) =>
  h('button', {type: 'button', class: 'icon-btn', title: label, 'aria-label': label, onclick, ...extra}, icon(name));

let toastTimer;
export function toast(text, kind = '') {
  const el = document.getElementById('toast');
  el.textContent = text; el.className = 'show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, kind === 'error' ? 7000 : 3500);
}

let openPop = null;
export function closePop() { if (openPop) { const p = openPop; openPop = null; p.el.remove(); p.onclose && p.onclose(); return true; } return false; }
/** กล่องลอยข้างปุ่ม */
export function popover(anchor, content, {cls = '', onclose, side = 'below'} = {}) {
  closePop();
  const el = h('div', {class: 'pop ' + cls}, content);
  document.body.append(el);
  const a = anchor.getBoundingClientRect(), b = el.getBoundingClientRect();
  let x = side === 'left' ? a.left - b.width - 10 : a.right - b.width, y = side === 'left' ? a.top - 20 : a.bottom + 6;
  if (side === 'below' && x < 8) x = a.left;
  el.style.left = Math.max(8, Math.min(x, innerWidth - b.width - 8)) + 'px';
  el.style.top = Math.max(8, Math.min(y, innerHeight - b.height - 8)) + 'px';
  openPop = {el, onclose, anchor};
  return el;
}
document.addEventListener('pointerdown', e => {
  if (openPop && !openPop.el.contains(e.target) && !openPop.anchor.contains(e.target)) closePop();
}, true);

export function menu(anchor, items) {
  if (openPop && openPop.anchor === anchor) { closePop(); return; }
  popover(anchor, items.map(it => it === '-' ? h('hr') : h('button', {type: 'button', class: 'item', disabled: it.disabled,
    onclick: () => { closePop(); it.run(); }}, it.icon ? icon(it.icon, 18) : h('span', {class: 'gap'}), h('span', {class: 'grow'}, it.label),
  it.key ? h('kbd', {}, it.key) : null, it.on ? icon('check', 16) : null)), {cls: 'menu'});
}

/** กล่องกลางจอ build(close) คืนเนื้อหา; คืน Promise ของค่าที่ส่งให้ close */
export function dialog(title, build, {wide = false, onkey} = {}) {
  closePop();
  return new Promise(done => {
    const back = document.activeElement;
    const close = v => { removeEventListener('keydown', key, true); el.remove(); if (back && back.focus) back.focus(); done(v); };
    const box = h('div', {class: 'dialog' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title}, h('h2', {}, title));
    const el = h('div', {class: 'shade'}, box);
    const key = e => {
      if (closeOnPop(e)) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(null); }
      else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'TEXTAREA') {
        const b = box.querySelector('button.primary'); if (b) { e.preventDefault(); e.target.blur && e.target.blur(); b.click(); }
        e.stopPropagation();
      } else if (onkey) onkey(e); else if (e.ctrlKey && !['c', 'v', 'x', 'a', 'z'].includes(e.key.toLowerCase())) { e.preventDefault(); e.stopPropagation(); }
    };
    const closeOnPop = e => e.key === 'Escape' && openPop && (closePop(), e.preventDefault(), e.stopPropagation(), true);
    addEventListener('keydown', key, true);
    box.append(...[build(close)].flat());
    document.body.append(el);
    const f = box.querySelector('[autofocus]') || box.querySelector('button.primary');
    if (f) f.focus();
  });
}
export const dialogOpen = () => !!document.querySelector('.shade');
export const ask = (title, text, buttons) => dialog(title, close => [h('p', {}, text), h('div', {class: 'row end'},
  buttons.map(b => h('button', {type: 'button', class: 'btn ' + (b.cls || ''), onclick: () => close(b.id)}, b.label)))]);

/** ช่องตัวเลข: พิมพ์ กดลูกศร หรือหมุนล้อ onchange(ค่า, จบไหม) */
export function numField(label, value, onchange, {min = -Infinity, max = Infinity, step = 1, key, suffix = '', disabled, title} = {}) {
  const show = v => v === null || v === undefined || Number.isNaN(v) ? '' : String(+(+v).toFixed(3));
  const inp = h('input', {type: 'text', inputmode: 'decimal', value: show(value), 'data-k': key, disabled, 'aria-label': title || label, title: title || null, placeholder: value === null ? '–' : null});
  let last = inp.value;
  const read = () => {
    const s = inp.value.replace(',', '.').trim();
    if (!/^[-+*/().\d\s]+$/.test(s)) return NaN;
    const m = /^\s*([-+]?[\d.]+)\s*(?:([-+*/])\s*([-+]?[\d.]+)\s*)?$/.exec(s);    // 100/2, 50+10
    if (!m) return NaN;
    const a = +m[1], b = +m[3];
    const v = !m[2] ? a : m[2] === '+' ? a + b : m[2] === '-' ? a - b : m[2] === '*' ? a * b : a / b;
    return isFinite(v) ? Math.max(min, Math.min(max, v)) : NaN;
  };
  const go = final => { const v = read(); if (Number.isNaN(v)) { inp.value = last; return; } inp.value = show(v); if (inp.value !== last || final === 'force') { last = inp.value; onchange(v, true); } };
  const bump = d => { const v = read(); inp.value = show(Math.max(min, Math.min(max, (Number.isNaN(v) ? 0 : v) + d))); last = inp.value; onchange(+inp.value, false); };
  let dirty = false;
  inp.addEventListener('change', () => { dirty = false; go(); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); dirty = true; bump((e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1)); }
    else if (e.key === 'Enter') { go(); if (dirty) onchange(read(), true); dirty = false; inp.select(); }
    else if (e.key === 'Escape') { inp.value = last; inp.blur(); }
  });
  inp.addEventListener('blur', () => { if (dirty) { dirty = false; const v = read(); if (!Number.isNaN(v)) onchange(v, true); } });
  inp.addEventListener('focus', () => inp.select());
  return h('label', {class: 'num' + (disabled ? ' off' : '')}, h('span', {}, label), inp, suffix ? h('i', {}, suffix) : null);
}
export const select = (label, value, options, onchange, key) => h('label', {class: 'field'}, label ? h('span', {}, label) : null,
  h('div', {class: 'sel'}, h('select', {'data-k': key, 'aria-label': label, onchange: e => onchange(e.target.value)},
    options.map(([v, text]) => h('option', {value: v, selected: v === value}, text))), icon('chevron-down', 16)));
export const check = (label, value, onchange) => h('label', {class: 'check'}, h('input', {type: 'checkbox', checked: value, onchange: e => onchange(e.target.checked)}), h('b', {}, icon('check', 14)), h('span', {}, label));
export const chips = (options, value, onpick) => h('div', {class: 'chips'}, options.map(([v, text]) =>
  h('button', {type: 'button', class: 'chip' + (v === value ? ' on' : ''), onclick: () => onpick(v)}, text)));
export {t};
