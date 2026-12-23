// กล่องเลือกสี: ช่องสี+ความสด แถบเฉด ความทึบ รหัสสี และสีที่มีในรูป
import {h, popover} from './ui.js';
import {hexToHsv, hsvToHex, parseColor} from './color.js';
import {t} from './i18n.js';

const BASE = ['#000000', '#ffffff', '#6b7280', '#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899', '#92400e'];

/** onpick({hex, a}, จบไหม) เรียกทุกครั้งที่เปลี่ยน, onclose เมื่อปิด */
export function pickColor(anchor, {hex, a = 1, alpha = true, swatches = [], onpick, onclose}) {
  let hsv = hexToHsv(hex), cur = hex;
  const sv = h('div', {class: 'sv'}, h('i')), hue = h('div', {class: 'bar hue'}, h('i')), al = h('div', {class: 'bar alpha'}, h('i'));
  const inp = h('input', {type: 'text', spellcheck: 'false', 'aria-label': t('รหัสสี'), autofocus: true});
  const paint = () => {
    sv.style.setProperty('--h', hsvToHex({h: hsv.h, s: 1, v: 1}));
    sv.firstChild.style.left = hsv.s * 100 + '%'; sv.firstChild.style.top = (1 - hsv.v) * 100 + '%'; sv.firstChild.style.background = cur;
    hue.firstChild.style.left = hsv.h / 3.6 + '%'; al.firstChild.style.left = a * 100 + '%'; al.style.setProperty('--c', cur);
    if (document.activeElement !== inp) inp.value = cur;
  };
  const emit = done => { cur = hsvToHex(hsv); paint(); onpick({hex: cur, a}, done); };
  const drag = (el, move) => el.addEventListener('pointerdown', e => {
    e.preventDefault(); inp.blur(); el.setPointerCapture(e.pointerId);
    const go = (ev, done) => { const r = el.getBoundingClientRect(), c = v => Math.max(0, Math.min(1, v)); move(c((ev.clientX - r.left) / r.width), c((ev.clientY - r.top) / r.height)); emit(done); };
    const mv = ev => go(ev, false), up = ev => { go(ev, true); el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); go(e, false);
  });
  drag(sv, (x, y) => { hsv.s = x; hsv.v = 1 - y; });
  drag(hue, x => { hsv.h = x * 359.99; });
  drag(al, x => { a = Math.round(x * 100) / 100; });
  const setHex = (c, done) => { hsv = {...hexToHsv(c.hex)}; cur = c.hex; if (c.a < 1) a = c.a; paint(); onpick({hex: cur, a}, done); };
  inp.addEventListener('input', () => { const s = inp.value.trim(), c = parseColor(/^[0-9a-f]{6}$/i.test(s) ? '#' + s : s); if (c && (s.length > 3 || !s.startsWith('#'))) setHex(c, false); });
  inp.addEventListener('change', () => { const s = inp.value.trim(), c = parseColor(/^[0-9a-f]{3,8}$/i.test(s) ? '#' + s : s); if (c) setHex(c, true); inp.value = cur; });
  const sw = c => h('button', {type: 'button', class: 'swatch', title: c, 'aria-label': c, style: `--c:${c}`, onclick: () => { const p = parseColor(c); inp.blur(); setHex({hex: p.hex, a: 1}, true); }});
  const drop = window.EyeDropper ? h('button', {type: 'button', class: 'btn small', title: t('ดูดสีจากจอ'), onclick: async () => {
    try { const r = await new window.EyeDropper().open(); setHex(parseColor(r.sRGBHex), true); } catch { /* ยกเลิก */ }
  }}, t('ดูดสี')) : null;
  popover(anchor, [sv, hue, alpha ? al : null, h('div', {class: 'row'}, inp, drop),
    swatches.length ? [h('small', {}, t('สีในรูป')), h('div', {class: 'swatches'}, swatches.slice(0, 16).map(sw))] : null,
    h('small', {}, t('สีพื้นฐาน')), h('div', {class: 'swatches'}, BASE.map(sw))], {cls: 'picker', side: 'left', onclose});
  paint(); inp.focus(); inp.select();
}
