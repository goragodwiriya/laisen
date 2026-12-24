// แผงขวา: คุณสมบัติของชิ้นที่เลือก หน้า สีในรูป และเลเยอร์
import * as G from './geom.js';
import * as E from './edit.js';
import {h, icon, iconBtn, numField, select, check, toast} from './ui.js';
import {pickColor} from './picker.js';
import {parseColor} from './color.js';
import {getProp, setProp, leaves, documentColors, replaceColor, paintId, isGradient, gradientStops, writeStops, ownGradient, newGradient,
  isContainer, graphicChildren, SHAPES} from './doc.js';
import {KINDS, targets, current, setMotion, clearMotion, hasMotion, hasOther} from './motion.js';
import {t} from './i18n.js';

const same = a => a.every(v => v === a[0]) ? a[0] : null;
const NAMES = {g: 'กลุ่ม', svg: 'SVG ซ้อน', a: 'ลิงก์', switch: 'ตัวเลือก', path: 'เส้น', rect: 'สี่เหลี่ยม', circle: 'วงกลม', ellipse: 'วงรี',
  line: 'เส้นตรง', polyline: 'เส้นหลายมุม', polygon: 'หลายเหลี่ยม', text: 'ข้อความ', image: 'รูปภาพ', use: 'สำเนาอ้างอิง', foreignObject: 'HTML'};
export const typeName = el => t(NAMES[el.localName] || el.localName);

export class Panel {
  constructor(app, host) {
    this.app = app; this.host = host; this.tab = 'style'; this.open = new WeakSet();
    this.body = h('div', {class: 'panel-body'}); this.tabs = h('div', {class: 'tabs', role: 'tablist'});
    host.append(this.tabs, this.body);
  }
  get doc() { return this.app.doc; }
  refresh() {
    if (!this.doc) return;
    const f = this.host.contains(document.activeElement) && document.activeElement.dataset.k, top = this.body.scrollTop;
    this.tabs.replaceChildren(...[['style', t('รูปแบบ')], ['layers', t('เลเยอร์')]].map(([id, label]) =>
      h('button', {type: 'button', role: 'tab', 'aria-selected': String(this.tab === id), class: this.tab === id ? 'on' : '', onclick: () => { this.tab = id; this.refresh(); }}, label)));
    this.live = [];
    this.body.replaceChildren(...(this.tab === 'layers' ? this.layers() : this.app.sel.length ? this.selection() : this.page()).flat(9).filter(Boolean));
    this.body.scrollTop = top;
    const n = f && this.body.querySelector(`[data-k="${f}"]`);
    if (n) n.focus();
  }
  /** ระหว่างลาก: เปลี่ยนแค่ตัวเลข ไม่สร้างแผงใหม่ */
  onlive() { if (this.tab === 'style') for (const f of this.live || []) f(); }
  edit(fn, done = true) { fn(); if (done) this.doc.commit(); else this.doc.flush(); this.app.stage.onview(); }

  // ---------------------------------------------------------- หน้า
  page() {
    const doc = this.doc, {w, h: hh, box} = doc.size, app = this.app;
    const resize = (nw, nh) => this.edit(() => {
      // เปลี่ยนขนาดที่แสดง รูปย่อขยายตาม
      const r = doc.root; if (!doc.size.hasViewBox) r.setAttribute('viewBox', `0 0 ${G.fmt(w, 4)} ${G.fmt(hh, 4)}`);
      r.setAttribute('width', G.fmt(nw, 3)); r.setAttribute('height', G.fmt(nh, 3));
    });
    const canvas = b => this.edit(() => {
      const r = doc.root, kx = w / box.width, ky = hh / box.height;
      r.setAttribute('viewBox', [b.x, b.y, b.width, b.height].map(n => G.fmt(n, 4)).join(' '));
      if (!/%/.test(r.getAttribute('width') || '%') || !/%/.test(r.getAttribute('height') || '%')) { r.setAttribute('width', G.fmt(b.width * kx, 3)); r.setAttribute('height', G.fmt(b.height * ky, 3)); }
      app.stage.fitted = true; requestAnimationFrame(() => app.stage.fit());
    });
    const k = w / hh, cs = documentColors(doc);
    return [
      h('section', {}, h('h3', {}, t('ขนาดภาพ')), h('div', {class: 'grid2'},
        numField(t('กว้าง'), w, v => resize(v, v / k), {min: 0.01, key: 'pw'}), numField(t('สูง'), hh, v => resize(v * k, v), {min: 0.01, key: 'ph'})),
      h('p', {class: 'muted'}, t('รูปย่อขยายตามขนาดนี้'))),
      h('section', {}, h('h3', {}, t('พื้นที่วาด')), h('div', {class: 'grid2'},
        numField('X', box.x, v => canvas({...box, x: v}), {key: 'vx'}), numField('Y', box.y, v => canvas({...box, y: v}), {key: 'vy'}),
        numField(t('กว้าง'), box.width, v => canvas({...box, width: v}), {min: 0.001, key: 'vw'}), numField(t('สูง'), box.height, v => canvas({...box, height: v}), {min: 0.001, key: 'vh'})),
      h('button', {type: 'button', class: 'btn full', onclick: () => {
        const a = app.areas().find(x => x.id === 'drawing'); if (!a) { toast(t('ยังไม่มีรูปในหน้า')); return; }
        canvas(a.area);
      }}, icon('maximize', 18), t('ตัดขอบให้พอดีรูป'))),
      app.texts().length ? h('section', {}, h('h3', {}, t('ข้อความ')), h('p', {class: 'muted'}, t('แปลงเป็นเส้นแล้ว เครื่องที่ไม่มีฟอนต์ก็เห็นเหมือนกัน แต่จะแก้คำไม่ได้อีก')),
        h('button', {type: 'button', class: 'btn full', onclick: () => app.run('outlineall')}, icon('type-outline', 18), t('แปลงข้อความเป็นเส้น ({n})', {n: app.texts().length}))) : null,
      cs.length ? h('section', {}, h('h3', {}, t('สีในรูป')), h('p', {class: 'muted'}, t('กดที่สีเพื่อเปลี่ยนทุกที่ที่ใช้สีนั้น')),
        h('div', {class: 'swatches wide'}, cs.slice(0, 40).map(c => this.docColor(c)))) : null,
      hasMotion(doc) || hasOther(doc) ? h('section', {}, h('h3', {}, t('การเคลื่อนไหว')), hasOther(doc) ? h('p', {class: 'muted'}, t('ไฟล์นี้มีการเคลื่อนไหวจากโปรแกรมอื่น ที่นี่ไม่เล่นให้ดู แต่ยังอยู่ครบเมื่อบันทึก')) : null, this.stills()) : null,
      this.unsafe(),
      h('section', {class: 'help'}, h('h3', {}, t('วิธีใช้')), [t('คลิกเลือก ลากเพื่อย้าย ลากมุมเพื่อย่อขยาย'), t('ดับเบิลคลิก: เข้ากลุ่ม แก้จุด หรือแก้ข้อความ'),
        t('Ctrl+คลิก: เลือกชิ้นข้างในกลุ่มทันที'), t('ล้อเมาส์: ซูม · ปุ่มกลางหรือ Space+ลาก: เลื่อน'), t('Alt ระหว่างลาก: ไม่จับเส้น')].map(x => h('p', {class: 'muted'}, x)))];
  }
  unsafe() {
    const u = this.doc.unsafe;
    if (!u.scripts && !u.external) return null;
    return h('section', {class: 'note'}, icon('info', 18), h('div', {}, u.external ? h('p', {}, t('ไฟล์นี้อ้างถึงรูปหรือฟอนต์จากภายนอก {n} จุด โปรแกรมไม่โหลดให้ และจะไม่ติดไปในภาพที่ส่งออก', {n: u.external})) : null,
      u.scripts ? h('p', {}, t('ไฟล์นี้มีสคริปต์ โปรแกรมไม่เรียกใช้')) : null, h('p', {class: 'muted'}, t('ของเดิมในไฟล์ยังอยู่ครบเมื่อบันทึก'))));
  }
  docColor(c) {
    const now = c.hex === 'currentColor' ? '#000000' : c.hex;
    return h('button', {type: 'button', class: 'swatch big', style: `--c:${now}`, title: `${c.hex} · ${t('ใช้ {n} ที่', {n: c.n})}`, 'aria-label': c.hex, onclick: e => {
      const el = e.currentTarget; this.doc.commit();
      pickColor(el, {hex: now, alpha: false, swatches: this.app.colors(), onpick: p => {
        this.doc.rollback(); replaceColor(this.doc, c.hex, p.hex); this.doc.flush(); el.style.setProperty('--c', p.hex); this.app.stage.onview();
      }, onclose: () => { this.doc.commit(); this.refresh(); }});
    }});
  }

  // ---------------------------------------------------------- ชิ้นที่เลือก
  selection() {
    const {doc, app} = this, sel = app.sel, one = sel.length === 1 ? sel[0] : null, ls = leaves(sel);
    const shapes = ls.filter(e => SHAPES.has(e.localName) || e.localName === 'text' || e.localName === 'use');
    const edit = app.tools.name === 'node' && app.tools.edit;
    return [
      h('section', {class: 'title'}, h('h3', {}, one ? app.label(one) : t('เลือก {n} ชิ้น', {n: sel.length})), one ? h('small', {}, typeName(one)) : null),
      edit ? this.nodes(edit) : null,
      one && one.localName === 'text' ? this.text(one) : null,
      one && one.localName === 'image' ? h('section', {}, h('button', {type: 'button', class: 'btn full', onclick: () => app.run('traceimage')}, icon('image-up', 18), t('แปลงรูปนี้เป็นเส้น…'))) : null,
      this.geometry(sel, one),
      shapes.length ? this.paint('fill', t('สีพื้น'), shapes) : null,
      shapes.length ? this.paint('stroke', t('เส้นขอบ'), shapes) : null,
      this.effects(sel, one),
      edit ? null : this.motion(sel),
      sel.length > 1 || (one && !edit) ? this.arrange(sel) : null];
  }
  geometry(sel, one) {
    const {doc, app} = this, box = () => E.rootBoxAll(doc, sel), b = box(); if (!b) return null;
    const move = (dx, dy, done) => this.edit(() => sel.forEach(e => E.transformBy(doc, e, G.translate(dx, dy))), done);
    const size = (axis, v, done) => {
      const n = box(), s = v / (axis === 'x' ? n.width : n.height); if (!isFinite(s) || s <= 0) return;
      const lock = app.set.lockRatio, D = G.scaleAt(axis === 'x' || lock ? s : 1, axis === 'y' || lock ? s : 1, {x: n.x, y: n.y});
      this.edit(() => {
        let els = sel;
        if (!lock && one && one.localName === 'circle') { els = [E.circleToEllipse(doc, one)]; app.sel = els; }
        els.forEach(e => E.transformBy(doc, e, D, {keepStroke: !app.set.scaleStroke}));
      }, done);
    };
    const f = [numField('X', b.x, (v, d) => move(v - box().x, 0, d), {key: 'x'}), numField('Y', b.y, (v, d) => move(0, v - box().y, d), {key: 'y'}),
      numField(t('กว้าง'), b.width, (v, d) => size('x', v, d), {min: 0, key: 'w', disabled: !b.width}), numField(t('สูง'), b.height, (v, d) => size('y', v, d), {min: 0, key: 'h', disabled: !b.height}),
      numField(t('หมุน'), app.angle(), (v, d) => { const n = box(), a = v - app.angle(); this.edit(() => sel.forEach(e => E.transformBy(doc, e, G.rotateAt(a, G.center(n)))), d); }, {key: 'r', suffix: '°', disabled: sel.some(e => e.localName === 'svg')})];
    this.live.push(() => { const n = box(); if (n) [n.x, n.y, n.width, n.height, app.angle()].forEach((v, i) => { f[i].querySelector('input').value = String(+v.toFixed(3)); }); });
    const rect = one && one.localName === 'rect' ? numField(t('มุมมน'), doc.v(one).rx.baseVal.value || doc.v(one).ry.baseVal.value, (v, d) => this.edit(() => { for (const a of ['rx', 'ry']) if (v > 0) { if (a === 'rx' || one.hasAttribute('ry')) one.setAttribute(a, G.fmt(v, 3)); } else one.removeAttribute(a); }, d), {min: 0, key: 'rx'}) : null;
    return h('section', {}, h('h3', {}, t('ตำแหน่งและขนาด')), h('div', {class: 'grid2'}, f, rect),
      h('div', {class: 'row wrap'}, check(t('คงสัดส่วน'), app.set.lockRatio, v => { app.set.lockRatio = v; app.saveSettings(); }),
        check(t('ย่อขยายความหนาเส้นด้วย'), app.set.scaleStroke, v => { app.set.scaleStroke = v; app.saveSettings(); })));
  }
  /** อ่านสีของชิ้นแรก และบอกว่าทุกชิ้นเหมือนกันไหม */
  paintOf(prop, els) {
    const vals = els.map(e => getProp(this.doc, e, prop)), first = vals.find(v => v && v !== 'none') || vals[0], id = paintId(first), g = id && this.doc.byId(id);
    const kind = !first || first === 'none' ? 'none' : isGradient(g) ? (g.localName === 'linearGradient' ? 'linear' : 'radial') : id ? 'other' : 'solid';
    const c = kind === 'solid' ? parseColor(first) : null, o = parseFloat(getProp(this.doc, els[vals.indexOf(first)], prop + '-opacity') || '1');
    return {kind, mixed: vals.some(v => v !== first), g, hex: c ? c.hex : '#000000', a: c ? +(c.a * o).toFixed(3) : 1};
  }
  setSolid(prop, els, c, all) {
    const list = all ? els : els.filter(e => getProp(this.doc, e, prop) !== 'none');
    for (const e of list.length ? list : els) {
      setProp(this.doc, e, prop, c.hex);
      if (c.a < 1 || parseFloat(getProp(this.doc, e, prop + '-opacity')) !== 1) setProp(this.doc, e, prop + '-opacity', c.a < 1 ? G.fmt(c.a, 3) : '1');
    }
  }
  paint(prop, title, els) {
    const {doc, app} = this, p = this.paintOf(prop, els), group = els.length > 1;
    const remember = c => { app.set[prop] = c; if (prop === 'stroke' && c !== 'none') app.set.lastStroke = c; app.saveSettings(); };
    const kinds = [['none', t('ไม่มี')], ['solid', t('สีเดียว')], ['linear', t('ไล่สีแนวตรง')], ['radial', t('ไล่สีวงกลม')]];
    if (p.kind === 'other') kinds.push(['other', t('ลวดลาย')]);
    const change = k => this.edit(() => {
      if (k === 'other') return;
      if (k === 'none') { els.forEach(e => setProp(doc, e, prop, 'none')); return; }
      if (k === 'solid') { const s = p.g ? gradientStops(doc, p.g)[0] : null, c = s ? {hex: s.hex, a: s.a} : {hex: prop === 'stroke' ? app.set.lastStroke || '#1c2230' : app.set.fill !== 'none' ? app.set.fill : '#2563eb', a: 1}; this.setSolid(prop, els, c, true); }
      else {
        let stops = p.g ? gradientStops(doc, p.g) : [];
        if (stops.length < 2) { const base = p.kind === 'solid' ? p.hex : '#2563eb'; stops = [{hex: base, a: 1, off: 0}, {hex: base === '#ffffff' ? '#93c5fd' : '#ffffff', a: 1, off: 1}]; }
        const g = newGradient(doc, els[0], prop, k, stops); els.slice(1).forEach(e => setProp(doc, e, prop, `url(#${g.getAttribute('id')})`));
      }
      if (prop === 'stroke') els.forEach(e => { if (!(parseFloat(getProp(doc, e, 'stroke-width')) > 0)) setProp(doc, e, 'stroke-width', G.fmt(app.strokeSize(), 3)); });
    });
    const rows = [select('', p.kind, kinds, change, prop + 'kind')];
    if (p.kind === 'solid') rows.unshift(this.colorBtn(p, (c, done) => { doc.rollback(); this.setSolid(prop, els, c, false); doc.flush(); app.stage.onview(); if (done && !group && c.a === 1) remember(c.hex); }));
    const more = [];
    if (p.kind === 'linear' || p.kind === 'radial') more.push(this.gradient(prop, els, p.g));
    if (prop === 'stroke' && p.kind !== 'none') {
      const on = els.filter(e => getProp(doc, e, 'stroke') !== 'none'), get = q => same(on.map(e => getProp(doc, e, q))), set = (q, v, d) => this.edit(() => on.forEach(e => setProp(doc, e, q, v)), d);
      const w = get('stroke-width'), sw = parseFloat(w) || 1, dash = get('stroke-dasharray'), dk = !dash || dash === 'none' ? 'none' : 'keep';
      const ends = get('stroke-linecap') === 'round' && get('stroke-linejoin') === 'round' ? 'round' : 'sharp';
      more.push(h('div', {class: 'grid2'}, numField(t('หนา'), w === null ? null : parseFloat(w), (v, d) => { set('stroke-width', G.fmt(v, 3), d); }, {min: 0, step: sw < 4 ? 0.25 : 1, key: 'sw'}),
        select(t('ปลายเส้น'), ends, [['sharp', t('เหลี่ยม')], ['round', t('มน')]], v => this.edit(() => on.forEach(e => { setProp(doc, e, 'stroke-linecap', v === 'round' ? 'round' : 'butt'); setProp(doc, e, 'stroke-linejoin', v === 'round' ? 'round' : 'miter'); })), 'cap'),
        select(t('แบบเส้น'), dk, [['none', t('ทึบ')], ['dash', t('เส้นประ')], ['dot', t('จุด')], ...(dk === 'keep' ? [['keep', t('ประ (เดิม)')]] : [])], v => { if (v !== 'keep') this.edit(() => on.forEach(e => {
          const s = parseFloat(getProp(doc, e, 'stroke-width')) || 1; setProp(doc, e, 'stroke-dasharray', v === 'none' ? 'none' : v === 'dash' ? `${G.fmt(s * 3, 3)} ${G.fmt(s * 2, 3)}` : `0 ${G.fmt(s * 2, 3)}`);
          if (v === 'dot') setProp(doc, e, 'stroke-linecap', 'round'); })); }, 'dash')));
    }
    return h('section', {}, h('h3', {}, title, p.mixed ? h('small', {}, t('หลายแบบ')) : null), h('div', {class: 'row'}, rows), more);
  }
  colorBtn(p, onpick, label = '') {
    const b = h('button', {type: 'button', class: 'swatch big', style: `--c:${p.hex};--a:${p.a}`, 'aria-label': label || t('เปลี่ยนสี'), title: p.hex, onclick: () => {
      this.doc.commit();
      pickColor(b, {hex: p.hex, a: p.a, swatches: this.app.colors(), onpick: (c, done) => { onpick(c, done); b.style.setProperty('--c', c.hex); b.style.setProperty('--a', c.a); },
        onclose: () => { this.doc.commit(); this.refresh(); }});
    }});
    return b;
  }
  gradient(prop, els, g) {
    const doc = this.doc, stops = gradientStops(doc, g), unit = g.getAttribute('gradientUnits') !== 'userSpaceOnUse' && !g.hasAttribute('gradientTransform');
    // แก้ที่ชิ้นแรก ถ้าใช้เฉดร่วมกับชิ้นนอกการเลือก จะแยกออกมาให้เอง
    const lead = els.find(e => paintId(getProp(doc, e, prop)) === g.getAttribute('id')) || els[0];
    const own = () => { const n = ownGradient(doc, lead, prop); els.forEach(e => { if (paintId(getProp(doc, e, prop)) === g.getAttribute('id')) setProp(doc, e, prop, `url(#${n.getAttribute('id')})`); }); return n; };
    const write = s => writeStops(doc, own(), s);
    const num = (a, d) => { const v = g.getAttribute(a); return v === null ? d : parseFloat(v) / (v.includes('%') ? 100 : 1); };
    const angle = Math.round(Math.atan2(num('y2', 0) - num('y1', 0), num('x2', 1) - num('x1', 0)) * 180 / Math.PI);
    return h('div', {class: 'stops'}, h('div', {class: 'ramp', style: `background:linear-gradient(90deg,${stops.map(s => `${s.hex}${Math.round(s.a * 255).toString(16).padStart(2, '0')} ${s.off * 100}%`).join(',')})`}),
      stops.map((s, i) => h('div', {class: 'row'}, this.colorBtn(s, c => { doc.rollback(); const n = stops.map(x => ({...x})); Object.assign(n[i], c); write(n); doc.flush(); this.app.stage.onview(); }, t('สีที่ {n}', {n: i + 1})),
        numField(t('ตำแหน่ง'), Math.round(s.off * 1000) / 10, (v, d) => { const n = stops.map(x => ({...x})); n[i].off = v / 100; this.edit(() => write(n.sort((a, b) => a.off - b.off)), d); }, {min: 0, max: 100, suffix: '%', key: prop + 'st' + i}),
        stops.length > 2 ? iconBtn('x', t('ลบสีนี้'), () => this.edit(() => write(stops.filter((_, k) => k !== i)))) : null)),
      h('div', {class: 'row'}, h('button', {type: 'button', class: 'btn small', onclick: () => this.edit(() => {
        let k = 0, gap = -1; for (let i = 0; i + 1 < stops.length; i++) if (stops[i + 1].off - stops[i].off > gap) { gap = stops[i + 1].off - stops[i].off; k = i; }
        const a = stops[k], b = stops[k + 1] || a, mixc = i => Math.round((parseInt(a.hex.slice(i, i + 2), 16) + parseInt(b.hex.slice(i, i + 2), 16)) / 2).toString(16).padStart(2, '0');
        const n = [...stops]; n.splice(k + 1, 0, {hex: '#' + mixc(1) + mixc(3) + mixc(5), a: (a.a + b.a) / 2, off: (a.off + b.off) / 2}); write(n);
      })}, icon('plus', 16), t('เพิ่มสี')),
      g.localName === 'linearGradient' ? numField(t('มุม'), unit ? angle : null, (v, d) => this.edit(() => {
        const n = own(), r = v * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), k = 0.5 / Math.max(Math.abs(c), Math.abs(s));
        n.removeAttribute('gradientUnits'); n.removeAttribute('gradientTransform');
        for (const [a, x] of [['x1', 0.5 - c * k], ['y1', 0.5 - s * k], ['x2', 0.5 + c * k], ['y2', 0.5 + s * k]]) n.setAttribute(a, G.fmt(x, 4));
      }, d), {suffix: '°', step: 15, key: prop + 'ang'}) : null));
  }
  effects(sel) {
    const v = parseFloat(getProp(this.doc, sel[0], 'opacity') || '1');
    const out = h('i', {}, Math.round(v * 100) + '%');
    return h('section', {}, h('label', {class: 'range'}, h('span', {}, t('ความทึบ')), h('input', {type: 'range', min: 0, max: 100, value: Math.round(v * 100), 'data-k': 'op',
      oninput: e => { out.textContent = e.target.value + '%'; this.doc.rollback(); sel.forEach(x => setProp(this.doc, x, 'opacity', e.target.value === '100' ? null : G.fmt(e.target.value / 100, 2))); this.doc.flush(); },
      onchange: () => this.doc.commit()}), out));
  }
  stills() { return h('p', {class: 'muted'}, t('ขยับเมื่อเปิดไฟล์ SVG ในเบราว์เซอร์ ส่วน PNG และ WebP ที่ส่งออกเป็นภาพนิ่ง')); }
  motion(sel) {
    const {doc, app} = this, rows = [];
    const put = (kind, p, done = true) => { this.edit(() => { for (const e of targets(doc, sel, kind)) { setMotion(doc, e, kind, p); doc.flush(); } }, done); if (done) app.play(); };
    const toggle = (kind, on) => {
      if (on) { const was = app.stage.player; this.edit(() => leaves(sel).concat(sel).forEach(e => clearMotion(e, kind))); if (was && hasMotion(doc)) app.play(); return; }
      if (!targets(doc, sel, kind).length) { toast(kind === 'draw' ? t('วาดเส้นใช้ได้กับชิ้นที่มีเส้นขอบ ใส่เส้นขอบก่อน') : t('ชิ้นนี้ใส่การเคลื่อนไหวไม่ได้')); return; }
      put(kind, {});
    };
    const have = KINDS.map(([k, ic, label]) => [k, ic, label, current(doc, sel, k)]);
    for (const [k, , label, p] of have) if (p) {
      const pair = (key, opts) => select('', String(p[key]), opts, v => put(k, {[key]: key === 'rev' ? v === 'true' : v}), 'm' + k + key), counts = [[0, t('ไม่หยุด')], ...[1, 2, 3, 5, 10].map(n => [n, String(n)])];
      if (!counts.some(c => c[0] === p.count)) counts.push([p.count, String(p.count)]);
      rows.push(h('div', {class: 'card motion'}, h('h4', {}, t(label)),
        k === 'spin' ? pair('rev', [['false', t('ตามเข็ม')], ['true', t('ทวนเข็ม')]]) : k === 'fade' ? pair('mode', [['blink', t('จางแล้วกลับมา')], ['in', t('ค่อย ๆ ปรากฏ')]]) : null,
        k === 'move' ? h('div', {class: 'grid2'}, pair('mode', [['back', t('ไปแล้วกลับ')], ['in', t('เลื่อนเข้ามา')]]), pair('dir', [['right', t('ไปทางขวา')], ['left', t('ไปทางซ้าย')], ['up', t('ขึ้น')], ['down', t('ลง')]])) : null,
        h('div', {class: 'grid2'}, numField(t('รอบละ (วินาที)'), p.dur, (v, d) => put(k, {dur: v}, d), {min: 0.1, max: 600, step: 0.5, key: 'm' + k + 'dur'}), select(t('จำนวนรอบ'), String(p.count), counts.map(([v, x]) => [String(v), x]), v => put(k, {count: +v}), 'm' + k + 'n'),
          p.dist !== undefined ? numField(k === 'bounce' ? t('ความสูง') : t('ระยะ'), p.dist, (v, d) => put(k, {dist: v}, d), {min: 0.01, key: 'm' + k + 'dist'}) : null)));
    }
    return h('section', {}, h('h3', {}, t('การเคลื่อนไหว')), h('div', {class: 'chips'}, have.map(([k, ic, label, p]) => h('button', {type: 'button', class: 'chip' + (p ? ' on' : ''), 'aria-pressed': String(!!p), 'data-motion': k, onclick: () => toggle(k, !!p)}, icon(ic, 15), t(label)))), rows,
      rows.length ? this.stills() : null);
  }
  arrange(sel) {
    const {doc, app} = this, many = sel.length > 1, al = (n, label, how) => iconBtn(n, label, () => this.edit(() => E.align(doc, sel, how)));
    return h('section', {}, h('h3', {}, many ? t('จัดแนวระหว่างกัน') : t('จัดแนวกับหน้า')), h('div', {class: 'row wrap tight'},
      al('align-start-vertical', t('ชิดซ้าย'), 'left'), al('align-center-vertical', t('กลางแนวนอน'), 'hcenter'), al('align-end-vertical', t('ชิดขวา'), 'right'),
      al('align-start-horizontal', t('ชิดบน'), 'top'), al('align-center-horizontal', t('กลางแนวตั้ง'), 'vcenter'), al('align-end-horizontal', t('ชิดล่าง'), 'bottom'),
      sel.length > 2 ? [iconBtn('align-horizontal-distribute-center', t('เว้นระยะแนวนอนเท่ากัน'), () => this.edit(() => E.distribute(doc, sel, 'x'))),
        iconBtn('align-vertical-distribute-center', t('เว้นระยะแนวตั้งเท่ากัน'), () => this.edit(() => E.distribute(doc, sel, 'y')))] : null),
    many ? null : h('div', {class: 'row wrap tight'}, iconBtn('arrow-up', t('ขึ้นหนึ่งชั้น') + ' (Ctrl+])', () => app.run('up')), iconBtn('arrow-down', t('ลงหนึ่งชั้น') + ' (Ctrl+[)', () => app.run('down')),
      iconBtn('bring-to-front', t('หน้าสุด') + ' (Ctrl+Shift+])', () => app.run('front')), iconBtn('send-to-back', t('หลังสุด') + ' (Ctrl+Shift+[)', () => app.run('back'))));
  }
  nodes(ed) {
    const T = this.app.tools, n = ed.sel.size, total = ed.subs.reduce((s, x) => s + x.nodes.length, 0);
    return h('section', {}, h('h3', {}, t('แก้จุด')), h('p', {class: 'muted'}, t('{n} จุด · เลือก {k}', {n: total, k: n})), h('div', {class: 'row wrap'},
      h('button', {type: 'button', class: 'btn small', disabled: !n, onclick: () => T.smoothNodes()}, icon('spline', 16), t('โค้ง/มุม')),
      h('button', {type: 'button', class: 'btn small', disabled: n < 2, onclick: () => T.addNodes()}, icon('plus', 16), t('เพิ่มจุดกลาง')),
      h('button', {type: 'button', class: 'btn small', disabled: !n, onclick: () => T.deleteNodes()}, icon('trash-2', 16), t('ลบจุด')),
      h('button', {type: 'button', class: 'btn small', onclick: () => T.toggleClosed()}, icon('link', 16), t('ปิด/เปิดเส้น'))),
    h('p', {class: 'muted'}, t('ดับเบิลคลิกบนเส้นเพื่อเพิ่มจุด ดับเบิลคลิกที่จุดเพื่อสลับโค้งกับมุม')));
  }
  text(el) {
    const {doc, app} = this, info = E.readText(el), fam = (getProp(doc, el, 'font-family') || '').split(',')[0].trim().replace(/^["']|["']$/g, '');
    const size = parseFloat(getProp(doc, el, 'font-size')), bold = +getProp(doc, el, 'font-weight') >= 600, ital = getProp(doc, el, 'font-style') !== 'normal', anchor = getProp(doc, el, 'text-anchor');
    const parts = [el, ...el.getElementsByTagName('*')];
    // ตั้งที่ชิ้นข้อความ และที่ท่อนย่อยเฉพาะเมื่อมันมีค่าของตัวเองเท่ากับเดิม
    const put = (p, v) => { const was = getProp(doc, el, p), list = parts.filter(e => e === el || (getProp(doc, e, p) === was && (e.hasAttribute(p) || (e.getAttribute('style') || '').includes(p)))); list.forEach(e => setProp(doc, e, p, v)); };
    const generic = ['sans-serif', 'serif', 'monospace', 'cursive', 'system-ui'], missing = app.fonts.length && fam && !generic.includes(fam.toLowerCase()) && !app.fonts.some(f => f.toLowerCase() === fam.toLowerCase());
    const area = info.simple ? h('textarea', {rows: Math.min(6, info.text.split('\n').length + 1), 'data-k': 'text', 'aria-label': t('ข้อความ'), oninput: e => { doc.rollback(); E.writeText(doc, el, e.target.value); doc.flush(); app.stage.onview(); }, onchange: () => doc.commit()}, info.text)
      : info.parts.map((n, i) => h('input', {type: 'text', class: 'line', value: n.data, 'data-k': 'text' + (i || ''), 'aria-label': t('ท่อนที่ {n}', {n: i + 1}), oninput: e => { doc.rollback(); n.data = e.target.value; doc.flush(); app.stage.onview(); }, onchange: () => doc.commit()}));
    const inp = h('input', {type: 'text', class: 'line', value: fam, list: 'fonts', 'data-k': 'font', 'aria-label': t('ฟอนต์'), onchange: e => { const v = e.target.value.trim(); if (v && v !== fam) this.edit(() => put('font-family', generic.includes(v) ? v : `'${v.replace(/['"\\;<>]/g, '')}', sans-serif`)); }});
    return h('section', {}, h('h3', {}, t('ข้อความ')), area,
      h('label', {class: 'field'}, h('span', {}, t('ฟอนต์')), inp), h('datalist', {id: 'fonts'}, [...generic.slice(0, 3), ...app.fonts].map(f => h('option', {value: f}))),
      missing ? h('p', {class: 'warn'}, icon('triangle-alert', 16), t('เครื่องนี้ไม่มีฟอนต์ {f} จึงแสดงและส่งออกด้วยฟอนต์อื่น', {f: fam})) : null,
      h('div', {class: 'row'}, numField(t('ขนาดอักษร'), size, (v, d) => this.edit(() => put('font-size', G.fmt(v, 3) + (/px/.test(el.getAttribute('style') || '') ? 'px' : '')), d), {min: 0.1, key: 'fs'}),
        iconBtn('bold', t('ตัวหนา'), () => this.edit(() => put('font-weight', bold ? '400' : '700')), {class: 'icon-btn' + (bold ? ' on' : '')}),
        iconBtn('italic', t('ตัวเอียง'), () => this.edit(() => put('font-style', ital ? 'normal' : 'italic')), {class: 'icon-btn' + (ital ? ' on' : '')})),
      h('div', {class: 'row tight'}, [['start', 'text-align-start', t('ชิดซ้าย')], ['middle', 'text-align-center', t('กึ่งกลาง')], ['end', 'text-align-end', t('ชิดขวา')]].map(([v, ic, label]) =>
        iconBtn(ic, label, () => this.edit(() => {
          const b = E.rootBox(doc, el); put('text-anchor', v); doc.flush();
          const n = E.rootBox(doc, el); if (b && n) E.transformBy(doc, el, G.translate(b.x - n.x, 0));     // คงที่เดิมบนหน้า
        }), {class: 'icon-btn' + (anchor === v ? ' on' : '')}))),
      h('button', {type: 'button', class: 'btn small', title: t('แปลงเป็นเส้นแล้ว เครื่องที่ไม่มีฟอนต์ก็เห็นเหมือนกัน แต่จะแก้คำไม่ได้อีก'), onclick: () => app.run('outline')}, icon('type-outline', 16), t('แปลงเป็นเส้น')));
  }

  // ---------------------------------------------------------- เลเยอร์
  layers() {
    const app = this.app, out = [], cap = 400;
    for (const s of app.sel) for (let p = s.parentNode; p && p !== this.doc.root && p.nodeType === 1; p = p.parentNode) this.open.add(p);
    const row = (el, depth) => {
      const kids = isContainer(el) ? graphicChildren(el) : [], open = this.open.has(el), vis = app.visible(el), lock = app.stage.locked.has(el);
      out.push(h('div', {class: 'layer' + (app.sel.includes(el) ? ' on' : '') + (vis ? '' : ' hidden'), style: `--d:${depth}`},
        kids.length ? h('button', {type: 'button', class: 'mini', 'aria-label': open ? t('หุบ') : t('กาง'), onclick: () => { if (open) this.open.delete(el); else this.open.add(el); this.refresh(); }}, icon(open ? 'chevron-down' : 'chevron-right', 16)) : h('span', {class: 'mini'}),
        h('button', {type: 'button', class: 'name', onclick: e => { app.scope = el.parentNode; app.select(e.shiftKey || e.ctrlKey ? (app.sel.includes(el) ? app.sel.filter(x => x !== el) : [...app.sel.filter(x => x.parentNode === el.parentNode), el]) : [el]); if (app.tools.name !== 'select') app.tools.set('select'); }},
          h('span', {class: 'dot', style: `--c:${this.dotColor(el)}`}), app.label(el)),
        h('button', {type: 'button', class: 'mini' + (lock ? ' keep' : ''), title: lock ? t('ปลดล็อก') : t('ล็อก'), 'aria-label': lock ? t('ปลดล็อก') : t('ล็อก'), onclick: () => { if (lock) app.stage.locked.delete(el); else { app.stage.locked.add(el); app.select(app.sel.filter(x => x !== el)); } this.refresh(); app.stage.onview(); }}, icon(lock ? 'lock' : 'lock-open', 16)),
        h('button', {type: 'button', class: 'mini' + (vis ? '' : ' keep'), title: vis ? t('ซ่อน') : t('แสดง'), 'aria-label': vis ? t('ซ่อน') : t('แสดง'), onclick: () => app.toggleVisible(el)}, icon(vis ? 'eye' : 'eye-off', 16))));
      if (open) many(kids, depth + 1);
    };
    const many = (els, depth) => { const l = [...els].reverse(); l.slice(0, cap).forEach(e => row(e, depth)); if (l.length > cap) out.push(h('p', {class: 'muted'}, t('และอีก {n} ชิ้น', {n: l.length - cap}))); };
    const home = graphicChildren(this.doc.root);
    if (home.length === 1 && isContainer(home[0]) && !this.seenHome) { this.open.add(home[0]); }
    this.seenHome = true;
    many(home, 0);
    if (!out.length) out.push(h('p', {class: 'muted pad'}, t('ยังไม่มีรูปในหน้า')));
    return [h('div', {class: 'layer-list'}, out)];
  }
  dotColor(el) {
    const l = leaves([el])[0]; if (!l) return 'transparent';
    for (const p of ['fill', 'stroke']) { const c = parseColor(getProp(this.doc, l, p)); if (c && c.a) return c.hex; const g = this.doc.byId(paintId(getProp(this.doc, l, p))); if (isGradient(g)) { const s = gradientStops(this.doc, g)[0]; if (s) return s.hex; } }
    return 'transparent';
  }
}
