// ส่งออก PNG / WebP: วาด SVG ที่กรองแล้วลง canvas ตามขนาดจริง แล้วให้ฝั่ง Go เขียนไฟล์
import {h, dialog, numField, check, chips, icon, toast} from './ui.js';
import {pickColor} from './picker.js';
import {pageMatrix} from './doc.js';
import {rootBoxAll} from './edit.js';
import {graphicChildren} from './doc.js';
import * as G from './geom.js';
import {go} from './bridge.js';
import {hasMotion, hasOther} from './motion.js';
import {t} from './i18n.js';

export const MAX_SIDE = 16000, MAX_AREA = 80e6;
const wait = ms => new Promise(r => setTimeout(r, ms));

async function draw(text, w, h) {
  const img = new Image();
  await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('render')); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text); });
  if (img.decode) await img.decode().catch(() => {});
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (!g) throw new Error('canvas');
  g.drawImage(img, 0, 0, w, h);
  if (/data:/.test(text)) {        // WebKit ถอดรูป/ฟอนต์ที่ฝังอยู่ไม่ทันการวาดครั้งแรก
    await wait(120); g.clearRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);
  }
  return c;
}
/** คืน canvas ขนาด w*h ตามส่วนที่เลือก */
export async function render(doc, opt) {
  const c = await draw(doc.renderable(opt), opt.w, opt.h);
  try { c.getContext('2d').getImageData(0, 0, 1, 1); return {canvas: c, noForeign: false}; } catch { /* foreignObject ทำให้บางเครื่องอ่าน canvas ไม่ได้ */ }
  const c2 = await draw(doc.renderable({...opt, noForeign: true}), opt.w, opt.h);
  c2.getContext('2d').getImageData(0, 0, 1, 1);
  return {canvas: c2, noForeign: true};
}
export const toBase64 = canvas => new Promise((ok, no) => canvas.toBlob(b => {
  if (!b) return no(new Error('canvas'));
  const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = no; r.readAsDataURL(b);
}, 'image/png'));
export const bytes = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';

/** พื้นที่ส่งออกในหน่วยของหน้า พร้อมขนาดธรรมชาติเป็นพิกเซล */
export function areas(app) {
  const doc = app.doc, m = pageMatrix(doc), size = b => { const p = G.mapBox(m, b); return {w: p.width, h: p.height}; };
  const out = [{id: 'page', label: t('ทั้งหน้า'), area: null, only: null, w: doc.size.w, h: doc.size.h}];
  const grow = els => {        // getBBox ไม่รวมความหนาเส้น จึงใช้กรอบที่รวมเส้น
    const b = rootBoxAll(doc, els); if (!b) return null;
    let pad = 0; for (const el of els) for (const n of [el, ...el.getElementsByTagName('*')]) {
      const v = doc.v(n); if (!v || !v.isConnected || !v.getScreenCTM) continue;
      const cs = doc.vdoc.defaultView.getComputedStyle(v); if (cs.stroke === 'none' || !cs.stroke) continue;
      const M = v.getScreenCTM(), R = doc.view.getScreenCTM(); if (!M || !R) continue;
      pad = Math.max(pad, parseFloat(cs.strokeWidth) / 2 * Math.sqrt(Math.abs((M.a * M.d - M.b * M.c) / (R.a * R.d - R.b * R.c))));
    }
    return {x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad};
  };
  const add = (id, label, els, only) => { const b = els.length && grow(els); if (b && b.width > 0 && b.height > 0) out.push({id, label, area: b, only, ...size(b)}); };
  add('drawing', t('พอดีรูป'), graphicChildren(doc.root).filter(e => app.visible(e)), null);
  if (app.sel.length) add('selection', t('ชิ้นที่เลือก'), app.sel, [...app.sel]);
  return out;
}

export function exportDialog(app) {
  const doc = app.doc, list = areas(app), s = {format: 'png', scale: 1, transparent: true, bg: '#ffffff', lossless: true, quality: 85, ...app.set.export};
  let cur = list[0], w = 0, hh = 0, timer = 0, seq = 0, est = null, warn = '';
  const fitScale = k => { w = Math.max(1, Math.round(cur.w * k)); hh = Math.max(1, Math.round(cur.h * k)); };
  fitScale(s.scale);
  if (!s.scale) fitScale(1);
  const bad = () => w > MAX_SIDE || hh > MAX_SIDE || w * hh > MAX_AREA;
  return dialog(t('ส่งออกเป็นภาพ'), close => {
    const left = h('div', {class: 'card grow'}), prev = h('div', {class: 'checker preview'}), info = h('p', {class: 'muted'}), btn = h('button', {type: 'button', class: 'btn primary', onclick: () => run(close)}, icon('image-down', 18), t('ส่งออก'));
    const opt = () => ({w, h: hh, area: cur.area, only: cur.only, background: s.transparent ? null : s.bg});
    const refresh = () => {
      const f = document.activeElement && document.activeElement.dataset.k;
      const max = Math.max(cur.w, cur.h), sq = Math.round(cur.w) === Math.round(cur.h);
      const k = w / cur.w;
      left.replaceChildren(...[
        h('h3', {}, t('ชนิดไฟล์')), chips([['png', 'PNG'], ['webp', 'WebP']], s.format, v => { s.format = v; refresh(); }),
        s.format === 'webp' ? h('div', {class: 'row wrap'}, check(t('คมชัดเท่าต้นฉบับ (ไม่บีบทิ้งรายละเอียด)'), s.lossless, v => { s.lossless = v; refresh(); }),
          s.lossless ? null : h('label', {class: 'range'}, h('span', {}, t('คุณภาพ')), h('input', {type: 'range', min: 10, max: 100, value: s.quality, 'data-k': 'q', oninput: e => { s.quality = +e.target.value; e.target.nextSibling.textContent = s.quality; }, onchange: refresh}), h('i', {}, String(s.quality)))) : null,
        list.length > 1 ? [h('h3', {}, t('ส่วนที่ส่งออก')), chips(list.map(a => [a.id, a.label]), cur.id, v => { cur = list.find(a => a.id === v); fitScale(s.scale || 1); refresh(); })] : null,
        h('h3', {}, t('ขนาด (พิกเซล)')),
        h('div', {class: 'row'}, numField(t('กว้าง'), w, v => { w = Math.round(v); hh = Math.max(1, Math.round(w * cur.h / cur.w)); refresh(); }, {min: 1, key: 'w'}), h('span', {class: 'muted'}, '×'),
          numField(t('สูง'), hh, v => { hh = Math.round(v); w = Math.max(1, Math.round(hh * cur.w / cur.h)); refresh(); }, {min: 1, key: 'h'})),
        chips([1, 2, 3, 4].map(n => [n, n + 'x']), [1, 2, 3, 4].find(n => Math.abs(k - n) < 0.001), v => { fitScale(v); refresh(); }),
        chips((max <= 64 ? [32, 64, 128, 256, 512, 1024] : [128, 256, 512, 1024, 2048]).map(n => [n, sq ? String(n) : t('ด้านยาว {n}', {n})]), Math.max(w, hh), v => { fitScale(v / max); refresh(); }),
        h('h3', {}, t('พื้นหลัง')),
        h('div', {class: 'row'}, check(t('โปร่งใส'), s.transparent, v => { s.transparent = v; refresh(); }),
          h('button', {type: 'button', class: 'swatch big', disabled: s.transparent, style: `--c:${s.bg}`, 'aria-label': t('สีพื้นหลัง'), title: t('สีพื้นหลัง'),
            onclick: e => pickColor(e.currentTarget, {hex: s.bg, alpha: false, swatches: app.colors(), onpick: c => { s.bg = c.hex; const b = left.querySelector('.swatch.big'); if (b) b.style.setProperty('--c', c.hex); later(); }})}))].flat(9).filter(Boolean));
      const n = f && left.querySelector(`[data-k="${f}"]`); if (n) n.focus();
      later();
    };
    const later = () => { clearTimeout(timer); est = null; status(); timer = setTimeout(preview, 150); };
    const status = () => {
      btn.disabled = bad();
      info.textContent = bad() ? t('ใหญ่เกินไป ลดขนาดลงหน่อย') : `${w} × ${hh} px` + (est ? ' · ' + bytes(est) : '') + (warn ? ' · ' + warn : '');
      info.classList.toggle('danger', bad());
    };
    const preview = async () => {
      if (bad()) return;
      const my = ++seq, k = Math.min(1, 720 / Math.max(w, hh));
      try {
        const r = await render(doc, {...opt(), w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(hh * k))});
        if (my !== seq) return;
        prev.replaceChildren(r.canvas); warn = r.noForeign ? t('ข้อความแบบ HTML ในไฟล์นี้ส่งออกไม่ได้') : '';
        if (w * hh <= 6e6) { const full = await render(doc, opt()); const n = await go.Estimate(s.format, await toBase64(full.canvas), s.quality, s.lossless); if (my === seq) est = n; }
      } catch { if (my === seq) prev.replaceChildren(h('p', {class: 'muted'}, t('แสดงตัวอย่างไม่ได้'))); }
      if (my === seq) status();
    };
    const run = async done => {
      if (btn.disabled) return;
      btn.disabled = true; seq++;
      try {
        const suffix = cur.id === 'selection' ? '-' + (app.label(cur.only[0]).replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-').slice(0, 30) || 'part') : '';
        const path = await go.ExportDialog(app.base() + suffix, s.format);
        if (!path) { btn.disabled = false; return; }
        const r = await render(doc, opt()), n = await go.Export(path, s.format, await toBase64(r.canvas), s.quality, s.lossless);
        const near = [1, 2, 3, 4].find(x => Math.abs(w / cur.w - x) < 0.001);
        app.set.export = {format: s.format, scale: near || s.scale, transparent: s.transparent, bg: s.bg, lossless: s.lossless, quality: s.quality}; app.saveSettings();
        done(true); toast(t('ส่งออกแล้ว: {name} ({size})', {name: path.split(/[\\/]/).pop(), size: bytes(n)}), 'ok');
      } catch (e) { btn.disabled = false; toast(t('ส่งออกไม่สำเร็จ: {e}', {e: String(e.message || e)}), 'error'); }
    };
    refresh();
    return [h('div', {class: 'split'}, left, h('div', {class: 'card side'}, h('h3', {}, t('ตัวอย่าง')), prev, info)),
      hasMotion(app.doc) || hasOther(app.doc) ? h('p', {class: 'muted'}, t('ขยับเมื่อเปิดไฟล์ SVG ในเบราว์เซอร์ ส่วน PNG และ WebP ที่ส่งออกเป็นภาพนิ่ง')) : '',
      h('div', {class: 'row end'}, h('button', {type: 'button', class: 'btn ghost', style: 'margin-right:auto', onclick: () => { close(null); app.run('favicon'); }}, icon('app-window', 18), t('สร้าง favicon สำหรับเว็บ…')), h('button', {type: 'button', class: 'btn ghost', onclick: () => close(null)}, t('ยกเลิก')), btn)];
  }, {wide: true});
}
