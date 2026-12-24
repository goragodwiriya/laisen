// favicon สำหรับเว็บ: ทุกขนาดวาดใหม่จาก SVG แล้วเขียนครบชุดลงโฟลเดอร์ที่เลือก
import {h, dialog, chips, check, icon, toast, ask} from './ui.js';
import {pickColor} from './picker.js';
import {pageMatrix} from './doc.js';
import {areas, render, toBase64, bytes} from './exporter.js';
import {go, rt} from './bridge.js';
import * as G from './geom.js';
import {t} from './i18n.js';

export const ICO = [16, 32, 48], PHONE = {'apple-touch-icon.png': 180, 'icon-192.png': 192, 'icon-512.png': 512}, MASK = 'icon-maskable-512.png';
/** กรอบจัตุรัสในหน่วยของหน้า รูปอยู่กลางและกว้าง k ของกรอบ */
export function square(doc, cur, k = 1) {
  const b = cur.area ? G.mapBox(pageMatrix(doc), cur.area) : {x: 0, y: 0, width: doc.size.w, height: doc.size.h}, s = Math.max(b.width, b.height) / k;
  return {x: b.x + (b.width - s) / 2, y: b.y + (b.height - s) / 2, width: s, height: s};
}
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** โฟลเดอร์บนเว็บ: "" = ราก, "laisen" = /laisen/ */
export function webPath(s) {
  s = s.trim().replace(/\\/g, '/'); const m = /^https?:\/\/[^/?#]+/i.exec(s), host = m ? m[0] : '';
  const p = s.slice(host.length).replace(/[?#].*$/, '').split('/').filter(Boolean).map(x => { try { x = decodeURIComponent(x); } catch { /* ไม่ได้เข้ารหัสไว้ */ } return encodeURIComponent(x); }).join('/');
  return host + (p ? `/${p}/` : '/');
}
export const snippet = path => ((p => `<link rel="icon" href="${p}favicon.ico" sizes="32x32">
<link rel="icon" href="${p}favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${p}apple-touch-icon.png">
<link rel="manifest" href="${p}site.webmanifest">`)(esc(webPath(path))));
export const manifest = (name, color) => JSON.stringify({name, short_name: name, icons: [
  {src: 'icon-192.png', sizes: '192x192', type: 'image/png'}, {src: 'icon-512.png', sizes: '512x512', type: 'image/png'},
  {src: MASK, sizes: '512x512', type: 'image/png', purpose: 'maskable'}], theme_color: color, background_color: color}, null, 2) + '\n';

export function faviconDialog(app) {
  const doc = app.doc, list = areas(app), sq = a => Math.abs(a.w - a.h) <= 0.02 * Math.max(a.w, a.h);
  const by = id => list.find(a => a.id === id), page = list[0], dr = by('drawing');
  // รูปที่พอดีกรอบเห็นชัดกว่าที่ 16 พิกเซล เว้นแต่หน้าเป็นจัตุรัสแต่รูปไม่ใช่ หรือรูปล้นหน้า
  let cur = by('selection') || (dr && (!sq(page) || (sq(dr) && dr.w <= page.w * 1.001)) ? dr : page);
  const s = {clear: true, bg: '#ffffff', margin: 10, name: app.base()}; let touched = false, seq = 0, timer = 0;
  const opt = (n, k = 1, bg = null) => ({w: n, h: n, area: cur.area, only: cur.only, frame: square(doc, cur, k), background: bg});
  const tab = n => render(doc, opt(n, 1, s.clear ? null : s.bg)), k = () => 1 - s.margin / 50;
  const phone = n => render(doc, opt(n, k(), s.bg)), mask = n => render(doc, opt(n, Math.min(0.8, k()), s.bg));
  /** รูปที่ทึบถึงขอบใช้สีขอบเป็นพื้น ไม่ให้มีกรอบขาว */
  const guess = async () => {
    const c = (await render(doc, opt(48))).canvas.getContext('2d').getImageData(0, 0, 48, 48).data, at = (x, y) => c.slice((y * 48 + x) * 4, (y * 48 + x) * 4 + 4);
    const e = [at(24, 1), at(1, 24), at(46, 24), at(24, 46)]; const full = e.every(p => p[3] > 250);
    s.margin = full ? 0 : 10; s.bg = full ? '#' + [...e[0]].slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('') : '#ffffff';
  };
  return dialog(t('สร้าง favicon สำหรับเว็บ'), close => {
    const left = h('div', {class: 'card grow'}), out = h('div', {class: 'fav'}), note = h('div', {class: 'card'});
    const btn = h('button', {type: 'button', class: 'btn primary', onclick: () => save()}, icon('folder-open', 18), t('เลือกโฟลเดอร์แล้วบันทึก'));
    const texts = () => cur.only ? app.texts(cur.only) : app.texts();
    const later = () => { clearTimeout(timer); timer = setTimeout(preview, 60); };
    const draw = () => {
      left.replaceChildren(...[
        list.length > 1 ? [h('h3', {}, t('ส่วนที่ใช้ทำไอคอน')), chips(list.map(a => [a.id, a.label]), cur.id, async v => { cur = list.find(a => a.id === v); if (!touched) await guess().catch(() => {}); draw(); })] : null,
        h('h3', {}, t('ไอคอนบนแท็บ')), check(t('พื้นโปร่งใส'), s.clear, v => { s.clear = v; later(); }),
        h('h3', {}, t('ไอคอนบนมือถือ')),
        h('div', {class: 'row'}, h('button', {type: 'button', class: 'swatch big', style: `--c:${s.bg}`, 'aria-label': t('สีพื้นหลัง'), title: t('สีพื้นหลัง'),
          onclick: e => { const b = e.currentTarget; pickColor(b, {hex: s.bg, alpha: false, swatches: app.colors(), onpick: c => { touched = true; s.bg = c.hex; b.style.setProperty('--c', c.hex); later(); }}); }}), h('span', {class: 'muted'}, t('สีพื้นหลัง'))),
        h('label', {class: 'range'}, h('span', {}, t('เว้นขอบ')), h('input', {type: 'range', min: 0, max: 30, value: s.margin, 'data-k': 'margin', oninput: e => { touched = true; s.margin = +e.target.value; e.target.nextSibling.textContent = s.margin + '%'; later(); }}), h('i', {}, s.margin + '%')),
        h('label', {class: 'field'}, h('span', {}, t('ชื่อเว็บ (ใช้ใต้ไอคอนบนมือถือ)')), h('input', {type: 'text', value: s.name, maxlength: 60, 'data-k': 'name', oninput: e => { s.name = e.target.value; }}))].flat(9).filter(Boolean));
      note.replaceChildren(...[
        texts().length ? h('div', {class: 'row wrap'}, h('p', {class: 'warn grow'}, t('มีข้อความในรูป เครื่องที่ไม่มีฟอนต์นี้จะเห็น favicon.svg ไม่เหมือนกัน')), h('button', {type: 'button', class: 'btn', onclick: () => close('outline')}, t('แปลงเป็นเส้นก่อน'))) : null,
        !sq(cur) ? h('p', {class: 'muted'}, t('รูปไม่เป็นจัตุรัส จึงวางไว้กลางพื้นที่จัตุรัส')) : null].filter(Boolean));
      later();
    };
    const preview = async () => {
      const my = ++seq;
      try {
        const [a, b, c] = [(await tab(16)).canvas, (await tab(32)).canvas, (await tab(48)).canvas], p = (await phone(180)).canvas, m = (await mask(180)).canvas; if (my !== seq) return;
        const copy = x => { const y = h('canvas', {width: x.width, height: x.height}); y.getContext('2d').drawImage(x, 0, 0); return y; };
        const strip = dark => h('div', {class: 'tabs' + (dark ? ' dark' : '')}, h('div', {class: 'tab'}, copy(a), h('span', {}, s.name || 'Laisen')));
        const one = (el, label) => h('figure', {}, el, h('figcaption', {}, label));
        a.classList.add('zoom');
        out.replaceChildren(h('h3', {}, t('ขนาดจริงบนแท็บ')), strip(false), strip(true),
          h('div', {class: 'row sizes'}, one(copy(a), '16'), one(b, '32'), one(c, '48'), one(a, t('16 ขยาย'))),
          h('h3', {}, t('บนมือถือ')), h('div', {class: 'row sizes'}, one(h('div', {class: 'ios'}, p), 'iPhone'), one(h('div', {class: 'android'}, m), 'Android')));
        btn.disabled = false;
      } catch { if (my === seq) { btn.disabled = true; out.replaceChildren(h('p', {class: 'muted'}, t('แสดงตัวอย่างไม่ได้'))); } }
    };
    const save = async () => {
      if (btn.disabled) return; btn.disabled = true;
      try {
        const dir = await go.FaviconDialog(t('เลือกโฟลเดอร์สำหรับ favicon')); if (!dir) { btn.disabled = false; return; }
        const old = await go.FaviconExisting(dir);
        if (old.length && await ask(t('เขียนทับไฟล์เดิมไหม'), t('โฟลเดอร์นี้มี {names} อยู่แล้ว', {names: old.join(', ')}), [{id: 'no', label: t('ยกเลิก'), cls: 'ghost'}, {id: 'yes', label: t('เขียนทับ'), cls: 'primary'}]) !== 'yes') { btn.disabled = false; return; }
        const set = {ico: [], png: {}, svg: doc.renderable({...opt(64, 1, s.clear ? null : s.bg)}) + '\n', manifest: manifest(s.name.trim() || app.base(), s.bg)};
        for (const n of ICO) set.ico.push(await toBase64((await tab(n)).canvas));
        for (const [f, n] of Object.entries(PHONE)) set.png[f] = await toBase64((await phone(n)).canvas);
        set.png[MASK] = await toBase64((await mask(512)).canvas);
        const files = await go.Favicon(dir, set); close({dir, files, svg: new Blob([set.svg]).size});
      } catch (e) { btn.disabled = false; toast(t('บันทึกไม่สำเร็จ: {e}', {e: String(e && e.message || e)}), 'error'); }
    };
    btn.disabled = true; guess().catch(() => {}).then(draw);
    return [h('div', {class: 'split'}, left, h('div', {class: 'card side'}, out)), note, h('div', {class: 'row end'}, h('button', {type: 'button', class: 'btn ghost', onclick: () => close(null)}, t('ยกเลิก')), btn)];
  }, {wide: true}).then(async r => {
    if (r === 'outline') { await app.outline(cur.only ? app.texts(cur.only) : app.texts()); return faviconDialog(app); }
    if (r) return doneDialog(r);
  });
}

function doneDialog({dir, files, svg}) {
  return dialog(t('บันทึก favicon แล้ว'), close => {
    const code = h('pre', {class: 'snip'}, snippet('')); let path = '';
    const copy = async () => { await rt.ClipboardSetText(snippet(path)); toast(t('คัดลอกโค้ดแล้ว'), 'ok'); };
    return [h('p', {}, t('บันทึก {n} ไฟล์ไว้ที่ {dir}', {n: files.length, dir})), h('p', {class: 'muted'}, files.join(', ')),
      svg > 100 * 1024 ? h('p', {class: 'warn'}, t('favicon.svg ใหญ่ {size} ถ้าในรูปมีภาพถ่ายหรือชิ้นเล็กจำนวนมาก ลองลดลงก่อน', {size: bytes(svg)})) : '',
      h('ol', {class: 'steps'}, h('li', {}, t('อัปโหลดทุกไฟล์ไว้ที่โฟลเดอร์แรกของเว็บ')), h('li', {}, t('วางโค้ดนี้ใน <head> ของทุกหน้า'))),
      h('label', {class: 'field'}, h('span', {}, t('ถ้าวางไฟล์ไว้ในโฟลเดอร์ย่อย ใส่ชื่อโฟลเดอร์ที่นี่')), h('input', {type: 'text', placeholder: '/', 'data-k': 'path', oninput: e => { path = e.target.value; code.textContent = snippet(path); }})),
      code, h('div', {class: 'row end'}, h('button', {type: 'button', class: 'btn ghost', onclick: () => close()}, t('ปิด')), h('button', {type: 'button', class: 'btn primary', onclick: copy}, icon('copy', 18), t('คัดลอกโค้ด')))];
  }, {wide: true});
}
