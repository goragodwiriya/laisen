// ทดสอบหน้าจอจริงในเครื่องเบราว์เซอร์ (WebKitGTK = Linux, Chromium = แบบเดียวกับ WebView2 บน Windows)
const out = [], sleep = ms => new Promise(r => setTimeout(r, ms));
const ok = (c, name, extra = '') => out.push([!!c, name, c ? '' : String(extra)]);
const eq = (a, b, name) => ok(Object.is(a, b) || JSON.stringify(a) === JSON.stringify(b), name, `ได้ ${JSON.stringify(a)} อยากได้ ${JSON.stringify(b)}`);
const close = (a, b, name, tol = 0.6) => ok(Math.abs(a - b) <= tol, name, `ได้ ${a} อยากได้ ${b}`);
const $ = id => app.doc.byId(id);
let pad;
const ev = (type, p, o = {}) => { const r = app.stage.host.getBoundingClientRect(); pad.dispatchEvent(new (type === 'dblclick' ? MouseEvent : PointerEvent)(type, {clientX: r.left + p.x, clientY: r.top + p.y, button: 0, pointerId: 1, bubbles: true, cancelable: true, ...o})); };
const S = (x, y) => app.stage.toScreen({x, y});
const drag = (a, b, o = {}) => { ev('pointerdown', a, o); ev('pointermove', {x: (a.x + b.x) / 2, y: (a.y + b.y) / 2}, o); ev('pointermove', b, o); ev('pointerup', b, o); };
const click = (p, o) => { ev('pointerdown', p, o); ev('pointerup', p, o); };
const key = (code, o = {}) => dispatchEvent(new KeyboardEvent('keydown', {code, key: o.key || code.replace(/^Key/, '').toLowerCase(), bubbles: true, cancelable: true, ...o}));
const E = await import('/js/edit.js'), G = await import('/js/geom.js'), D = await import('/js/doc.js'), X = await import('/js/exporter.js');
const box = id => E.rootBox(app.doc, $(id));
const open = (text, name = '/x/a.svg') => { mock.files[name] = text; mock.mtime = 1; app.doc && (app.doc.savedTop = app.doc.undoStack[app.doc.undoStack.length - 1] || null); return app.openPath(name); };
const px = (c, x, y) => [...c.getContext('2d').getImageData(x, y, 1, 1).data];

async function run() {
  for (let i = 0; i < 100 && !document.body.classList.contains('ready'); i++) await sleep(30);
  pad = app.stage.pad; pad.setPointerCapture = () => {};
  app.set.snap = false;
  const src = await (await fetch('/tests/fixtures/complex.svg')).text();
  ok(document.body.classList.contains('empty'), 'หน้าเริ่มต้นแสดงเมื่อยังไม่เปิดไฟล์'); ok(!/null|undefined|\[object/.test(document.body.innerText), 'หน้าเริ่มต้นไม่มีข้อความหลุด');

  // ---- เปิด ความปลอดภัย การเก็บรักษา
  await open(src); await sleep(300);
  ok(app.doc, 'เปิดไฟล์ได้');
  ok(window.HACKED === undefined, 'สคริปต์ในไฟล์ไม่ทำงาน', window.HACKED);
  const view = app.doc.view;
  eq(view.querySelectorAll('script').length, 0, 'ไม่มี script ในภาพที่แสดง');
  ok(!view.outerHTML.includes('127.0.0.1') && !view.outerHTML.includes('javascript:'), 'ไม่มีลิงก์ภายนอกในภาพที่แสดง');
  eq(performance.getEntriesByType('resource').filter(r => r.name.includes('127.0.0.1:1/')).length, 0, 'ไม่โหลดของจากภายนอก');
  eq(app.stage.frame.getAttribute('sandbox'), 'allow-same-origin', 'ภาพอยู่ใน sandbox ที่ห้ามสคริปต์');
  ok(app.doc.unsafe.scripts >= 2 && app.doc.unsafe.external >= 2, 'นับสิ่งที่ไม่โหลดเพื่อบอกผู้ใช้', JSON.stringify(app.doc.unsafe));
  const s0 = app.doc.serialize();
  for (const w of ['<!DOCTYPE svg PUBLIC', '<!ENTITY ns_extend', '<!-- ทำด้วย Inkscape -->', '<!-- ท้ายไฟล์ -->', 'inkscape:label="ชั้นหลัก"', 'x:custom foo="bar"', 'window.top.HACKED = 2', '<![CDATA[', 'http://127.0.0.1:1/secret.png', 'unknown:thing', 'standalone="no"', 'inkscape:connector-curvature="0"']) ok(s0.includes(w), 'บันทึกแล้วยังอยู่: ' + w);
  const re = new DOMParser().parseFromString(s0, 'image/svg+xml'), or = new DOMParser().parseFromString(src, 'image/svg+xml');
  ok(re.documentElement.isEqualNode(or.documentElement), 'เปิดแล้วบันทึกโดยไม่แก้ เนื้อหาเหมือนเดิมทุกจุด');
  eq(app.doc.dirty, false, 'ยังไม่แก้ = ไม่ dirty');

  // ---- เลือกและย้าย
  const C = (id) => { const b = box(id); return S(b.x + b.width / 2, b.y + b.height / 2); };
  click(C('box')); eq(app.sel.map(e => e.id), ['layer1'], 'คลิกเลือกกลุ่ม');
  ev('dblclick', C('box')); eq(app.sel.map(e => e.id), ['box'], 'ดับเบิลคลิกเข้ากลุ่มแล้วเลือกชิ้น');
  let b0 = box('box');
  drag(C('box'), {x: C('box').x + 40 * app.stage.z, y: C('box').y + 20 * app.stage.z});
  close(box('box').x, b0.x + 40, 'ลากย้าย x'); close(box('box').y, b0.y + 20, 'ลากย้าย y');
  ok(!$('box').hasAttribute('transform') && +$('box').getAttribute('x') > 45, 'ย้ายสี่เหลี่ยมโดยแก้ x y ไม่เพิ่ม transform', $('box').outerHTML);
  eq(app.doc.undoStack.length, 1, 'ลากหนึ่งครั้ง = ย้อนหนึ่งขั้น');
  app.run('undo'); close(box('box').x, b0.x, 'ย้อนแล้วกลับที่เดิม', 0.001);
  eq(app.doc.serialize(), s0, 'ย้อนแล้วไฟล์เหมือนเดิมทุกตัวอักษร');
  app.run('redo'); close(box('box').x, b0.x + 40, 'ทำซ้ำ'); app.run('undo');
  // path คงชนิดคำสั่ง
  app.scope = $('wave').parentNode; app.select([$('wave')]); b0 = box('wave');
  key('ArrowRight', {shiftKey: true, key: 'ArrowRight'}); close(box('wave').x, b0.x + 10, 'ลูกศร + Shift ขยับ 10', 0.01);
  ok(/^m20 100/.test($('wave').getAttribute('d')) && /a20 10/.test($('wave').getAttribute('d')), 'ย้ายเส้นแล้วคงคำสั่งเดิมและส่วนโค้ง', $('wave').getAttribute('d'));
  app.run('undo');
  // ชิ้นในกลุ่มที่หมุน
  app.scope = $('inner'); app.select([$('sq')]); b0 = box('sq');
  E.transformBy(app.doc, $('sq'), G.translate(15, -7)); app.doc.commit();
  close(box('sq').x, b0.x + 15, 'ย้ายชิ้นในกลุ่มที่หมุน x', 0.05); close(box('sq').y, b0.y - 7, 'ย้ายชิ้นในกลุ่มที่หมุน y', 0.05); app.run('undo');
  // เฉดสี userSpaceOnUse ต้องตามไปด้วย
  E.transformBy(app.doc, $('grad'), G.translate(30, 0)); app.doc.commit();
  ok($('grad').hasAttribute('transform') && $('grad').getAttribute('x') === '200', 'ชิ้นที่ใช้เฉดผูกพิกัด ใช้ transform', $('grad').outerHTML); app.run('undo');

  // ---- ย่อขยาย หมุน
  app.scope = $('box').parentNode; app.select([$('box')]); app.set.lockRatio = false;
  let hs = app.tools.handles(), h = hs.find(q => q.fx === 1 && q.fy === 1);
  b0 = box('box'); drag(h.p, {x: h.p.x + 20 * app.stage.z, y: h.p.y + 10 * app.stage.z});
  close(box('box').width, b0.width + 20, 'ลากมุมขยายกว้าง'); close(box('box').height, b0.height + 10, 'ลากมุมขยายสูง'); close(box('box').x, b0.x, 'มุมตรงข้ามอยู่กับที่', 0.01);
  app.run('undo');
  app.select([$('dot')]); h = app.tools.handles().find(q => q.fx === 1 && q.fy === 0.5); b0 = box('dot');
  drag(h.p, {x: h.p.x + 30 * app.stage.z, y: h.p.y});
  eq(app.sel[0].localName, 'ellipse', 'ยืดวงกลมเป็นวงรี'); close(E.rootBox(app.doc, app.sel[0]).width, b0.width + 30, 'วงรีกว้างขึ้น');
  eq(app.sel[0].getAttribute('fill'), 'url(#sky)', 'วงรีเก็บเฉดสีเดิม'); app.run('undo'); eq($('dot').localName, 'circle', 'ย้อนกลับเป็นวงกลม');
  app.select([$('dot')]); h = app.tools.handles().find(q => q.kind === 'rotate');
  const ce = S(box('dot').x + 20, box('dot').y + 20); drag(h.p, {x: ce.x + 80, y: ce.y});
  close(app.angle(), 90, 'หมุน 90°', 0.01); app.run('undo');
  app.select([$('wave')]); b0 = box('wave'); app.run('flipx'); close(box('wave').x, b0.x, 'กลับด้านแล้วกรอบเท่าเดิม', 0.05); app.run('undo');

  // ---- กลุ่ม
  app.scope = app.doc.root; app.select([$('layer1')]);
  const before = ['box', 'dot', 'wave'].map(i => box(i)); app.run('ungroup');
  ['box', 'dot', 'wave'].forEach((i, k) => close(box(i).x, before[k].x, 'แยกกลุ่มแล้วอยู่ที่เดิม: ' + i, 0.01));
  app.run('undo');
  app.select([$('inner')]); const tri = box('tri'), fill = D.getProp(app.doc, $('tri'), 'fill'); app.run('ungroup');
  close(box('tri').x, tri.x, 'แยกกลุ่มที่หมุน อยู่ที่เดิม', 0.05); eq(D.getProp(app.doc, $('tri'), 'fill'), fill, 'แยกกลุ่มแล้วสียังเหมือนเดิม'); eq(D.getProp(app.doc, $('tri'), 'opacity'), '0.8', 'ความทึบของกลุ่มตามมา');
  app.run('undo'); app.scope = $('box').parentNode; app.select([$('box'), $('dot')]); app.run('group'); eq(app.sel[0].children.length, 2, 'รวมกลุ่ม'); app.run('undo');
  eq(app.doc.serialize(), s0, 'ย้อนจนหมด ไฟล์เหมือนเดิม');

  // ---- สี
  D.setProp(app.doc, $('box'), 'fill', '#00ff00'); app.doc.flush(); eq(D.getProp(app.doc, $('box'), 'fill'), 'rgb(0, 255, 0)', 'เปลี่ยนสีชิ้นที่ CSS class กำหนดสีไว้ได้จริง'); app.doc.commit(); app.run('undo');
  D.setProp(app.doc, $('wave'), 'stroke', '#ff0000'); app.doc.flush(); ok($('wave').getAttribute('style').includes('stroke:#ff0000') && !$('wave').hasAttribute('stroke'), 'แก้สีใน style ที่เดิม'); app.doc.commit(); app.run('undo');
  D.replaceColor(app.doc, '#e11d48', '#123456'); app.doc.commit(); eq(D.getProp(app.doc, $('box'), 'fill'), 'rgb(18, 52, 86)', 'เปลี่ยนสีทั้งรูป รวมสีใน <style>');
  ok(app.doc.serialize().includes('<![CDATA['), 'CDATA ใน style ยังอยู่หลังเปลี่ยนสี'); app.run('undo');
  const g2 = D.ownGradient(app.doc, $('dot'), 'fill'); eq(g2.getAttribute('id'), 'sky', 'เฉดที่ใช้ชิ้นเดียวแก้ตัวเดิม');

  // ---- วาด
  app.scope = app.doc.root; app.tools.set('rect'); drag(S(20, 250), S(60, 280)); eq(app.sel[0].localName, 'rect', 'วาดสี่เหลี่ยม'); eq(['x', 'y', 'width', 'height'].map(a => +app.sel[0].getAttribute(a)), [20, 250, 40, 30], 'ขนาดตามที่ลาก');
  eq(app.tools.name, 'select', 'วาดเสร็จกลับไปเครื่องมือเลือก');
  app.tools.set('ellipse'); drag(S(100, 250), S(130, 280)); eq(app.sel[0].localName, 'circle', 'วาดวงกลม');
  app.tools.set('pen'); click(S(20, 200)); click(S(60, 200)); drag(S(60, 230), S(40, 240)); click(S(20, 200)); eq(app.sel[0].localName, 'path', 'ปากกาวาดเส้นปิด'); ok(/Z$/.test(app.sel[0].getAttribute('d')), 'ปิดเส้น', app.sel[0].getAttribute('d'));
  const pen = app.sel[0];
  // ---- แก้จุด
  app.tools.set('node'); eq(app.tools.edit.subs[0].nodes.length, 3, 'เห็นจุดของเส้น');
  drag(S(20, 200), S(30, 190)); ok(/^M30 190/.test(pen.getAttribute('d')), 'ลากจุด', pen.getAttribute('d'));
  ev('dblclick', S(45, 195)); eq(app.tools.edit.subs[0].nodes.length, 4, 'ดับเบิลคลิกบนเส้นเพิ่มจุด'); key('Delete', {key: 'Delete'}); eq(app.tools.edit.subs[0].nodes.length, 3, 'ลบจุด');
  app.run('undo'); app.run('undo'); app.run('undo'); ok(/^M20 200/.test(pen.getAttribute('d')), 'ย้อนการแก้จุด', pen.getAttribute('d'));
  app.tools.set('select');
  // จุดบนรูปทรงพื้นฐาน: แปลงเป็น path เมื่อแก้
  app.scope = $('box').parentNode; app.select([$('box')]); app.tools.set('node'); eq($('box').localName, 'rect', 'เข้าแก้จุดยังไม่เปลี่ยนไฟล์');
  const nd = app.tools.edit.subs[0].nodes[0], M = app.stage.matrixOf($('box')), p0 = G.apply(M, nd); drag(p0, {x: p0.x - 20, y: p0.y - 20}); eq($('box').localName, 'path', 'แก้จุดแล้วกลายเป็น path'); eq($('box').getAttribute('class'), 'red', 'คง class เดิม'); app.run('undo'); eq($('box').localName, 'rect', 'ย้อนกลับเป็นสี่เหลี่ยม');
  app.tools.set('select');

  // ---- รวมรูปทรง
  await open('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect id="a" x="10" y="10" width="40" height="40" fill="#f00"/><circle id="b" cx="50" cy="50" r="20"/></svg>');
  for (const op of ['unite', 'subtract', 'intersect']) { app.select([$('a'), $('b')]); app.run(op); eq([app.sel.length, app.sel[0] && app.sel[0].localName, app.sel[0] && app.sel[0].getAttribute('fill')], [1, 'path', '#f00'], 'รวมรูปทรง ' + op); const bb = E.rootBox(app.doc, app.sel[0]); close(bb.width, {unite: 60, subtract: 40, intersect: 20}[op], op + ' ได้ขนาดถูก', 0.1); app.run('undo'); }
  // ไอคอนไม่ระบุสี
  await open('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M4 4h16v16H4z"/></svg>');
  eq(app.colors(), ['#000000'], 'ไอคอนไม่ระบุสี = มีสีดำให้เปลี่ยน'); D.replaceColor(app.doc, '#000000', '#ff0000'); app.doc.commit(); eq(app.doc.root.getAttribute('fill'), '#ff0000', 'เปลี่ยนสีไอคอนที่ไม่ระบุสี');
  eq([app.doc.size.w, app.doc.size.h], [24, 24], 'ขนาดจาก viewBox');

  // ---- คัดลอกวาง ข้ามไฟล์
  await open(src); app.scope = $('dot').parentNode; app.select([$('dot')]); app.run('copy'); ok(mock.clip.includes('id="sky"') && mock.clip.startsWith('<svg'), 'คัดลอกพร้อมเฉดสี');
  await open('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="sky"><stop stop-color="#fff"/></linearGradient></defs></svg>');
  app.run('paste'); await sleep(50); eq(app.sel.length, 1, 'วางได้'); eq(app.sel[0].getAttribute('fill'), 'url(#sky-2)', 'id ซ้ำถูกเปลี่ยนชื่อ'); ok(app.doc.byId('sky-2'), 'เฉดสีตามมา');
  mock.clip = 'M0 0L50 0L50 50Z'; app.run('paste'); await sleep(50); eq(app.sel[0].localName, 'path', 'วางข้อมูล path');
  mock.clip = '<svg xmlns="http://www.w3.org/2000/svg"><script>window.top.HACKED=9<\/script><rect width="5" height="5" onclick="window.top.HACKED=9"/></svg>'; app.run('paste'); await sleep(50); ok(window.HACKED === undefined, 'วาง SVG ที่มีสคริปต์ ไม่ทำงาน');

  // ---- ข้อความ
  await open(src); app.select([$('thai')]); let ta = document.querySelector('[data-k=text]'); eq(ta.value, 'น้ำใจที่ปั๊มกู้', 'อ่านข้อความไทย');
  ta.value = 'บรรทัดหนึ่ง\n\nบรรทัดสาม'; ta.dispatchEvent(new Event('input')); ta.dispatchEvent(new Event('change')); eq($('thai').children.length, 3, 'หลายบรรทัดเป็น tspan'); eq(document.querySelector('[data-k=text]').value, 'บรรทัดหนึ่ง\n\nบรรทัดสาม', 'อ่านหลายบรรทัดกลับได้');
  app.run('undo'); eq($('thai').textContent, 'น้ำใจที่ปั๊มกู้', 'ย้อนข้อความ');

  // ---- บันทึก
  app.select([$('grad')]); app.run('delete'); eq(app.doc.dirty, true, 'แก้แล้ว dirty'); await app.save(); eq(app.doc.dirty, false, 'บันทึกแล้วไม่ dirty'); ok(!mock.saved['/x/a.svg'].includes('id="grad"') && mock.saved['/x/a.svg'].includes('unknown:thing'), 'ไฟล์ที่บันทึกถูกต้อง');
  app.run('undo'); eq(app.doc.dirty, true, 'ย้อนหลังบันทึก = มีการแก้');
  mock.mtime = 99; const sv = app.save(); await sleep(80); ok(document.querySelector('.dialog'), 'ไฟล์ถูกแก้จากที่อื่น ถามก่อนทับ'); document.querySelector('.dialog .btn.primary').click(); eq(await sv, false, 'กดยกเลิกแล้วไม่ทับ');
  mock.events['close-request'](); await sleep(80); ok(document.querySelector('.dialog .danger') && !mock.quit, 'ปิดโปรแกรมตอนมีงานค้าง ถามก่อน'); document.querySelector('.dialog .danger').click(); await sleep(80); eq(mock.quit, true, 'เลือกไม่บันทึกแล้วปิดได้');

  // ---- ส่งออก
  await open(src); await sleep(50);
  let r = await X.render(app.doc, {w: 400, h: 300}); eq(px(r.canvas, 395, 5), [0, 0, 0, 0], 'พื้นที่ว่างโปร่งใส');
  const red = px(r.canvas, 60, 50); eq(red, [225, 29, 72, 255], 'สีจาก CSS class ถูกต้อง');
  const use = px(r.canvas, 340, 220); eq(use, [124, 58, 237, 255], 'ชิ้นอ้างอิง (use/symbol) ออกมา');
  eq(px(r.canvas, 303, 33)[3], 0, 'หน้ากาก (clipPath) ทำงาน'); eq(px(r.canvas, 330, 60), [220, 38, 38, 255], 'ในหน้ากากเห็นสี');
  const t0 = r.canvas.getContext('2d').getImageData(195, 200, 150, 40).data; let ink = 0; for (let i = 3; i < t0.length; i += 4) if (t0[i] > 128) ink++; ok(ink > 300, 'ข้อความไทยถูกวาด', ink);
  window.thaiPNG = (await X.render(app.doc, {w: 1200, h: 900, background: '#ffffff'})).canvas.toDataURL();
  r = await X.render(app.doc, {w: 800, h: 600, background: '#ffff00'}); eq(px(r.canvas, 790, 10), [255, 255, 0, 255], 'พื้นหลังสี'); eq([r.canvas.width, r.canvas.height], [800, 600], 'ขนาด 2x');
  app.scope = $('box').parentNode; app.select([$('box')]); const a = X.areas(app).find(q => q.id === 'selection'); close(a.w, 80, 'ส่งออกเฉพาะชิ้น: ขนาด', 0.01);
  r = await X.render(app.doc, {w: 80, h: 40, area: a.area, only: a.only}); eq(px(r.canvas, 40, 20), [225, 29, 72, 255], 'ส่งออกเฉพาะชิ้น: สี'); eq(px(r.canvas, 0, 0)[3] < 60, true, 'มุมมนโปร่งใส');
  app.select([$('dot')]); const ad = X.areas(app).find(q => q.id === 'selection'); close(ad.w, 44, 'กรอบรวมความหนาเส้น', 0.01);
  ok(window.HACKED === undefined, 'ส่งออกแล้วสคริปต์ไม่ทำงาน');
  mock.next = '/x/out.webp'; app.set.export = {format: 'webp'}; app.run('export'); await sleep(900); ok(document.querySelector('.preview canvas'), 'กล่องส่งออกมีตัวอย่าง'); ok(!/\[object|undefined|NaN|null/.test(document.body.innerText), 'ไม่มีข้อความหลุดบนจอ', document.body.innerText.slice(0, 200)); window.shot && await window.shot('export');
  document.querySelector('.dialog .btn.primary').click(); await sleep(700); ok(mock.exported && mock.exported.f === 'webp' && atob(mock.exported.b).startsWith('\x89PNG'), 'ส่งข้อมูลภาพให้ฝั่ง Go'); ok(!document.querySelector('.dialog'), 'ส่งออกเสร็จปิดกล่อง');
  // รูปและฟอนต์ที่ฝังในไฟล์ + foreignObject
  const cv = document.createElement('canvas'); cv.width = cv.height = 4; const cx = cv.getContext('2d'); cx.fillStyle = '#0000ff'; cx.fillRect(0, 0, 4, 4);
  await open(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><image href="${cv.toDataURL()}" width="40" height="40"/><foreignObject width="20" height="20"><div xmlns="http://www.w3.org/1999/xhtml" onclick="1">hi<iframe src="http://127.0.0.1:1/"/></div></foreignObject></svg>`);
  r = await X.render(app.doc, {w: 40, h: 40}); eq(px(r.canvas, 30, 30), [0, 0, 255, 255], 'รูปที่ฝังในไฟล์ออกมา (foreignObject ' + (r.noForeign ? 'ถูกตัด' : 'อยู่') + ')');
  eq(app.stage.frame.contentDocument.querySelectorAll('iframe').length, 0, 'iframe ในไฟล์ถูกตัด');
  app.run('new'); await sleep(50); document.querySelector('.dialog .btn.primary').click(); await sleep(50); eq([app.doc.size.w, app.doc.size.h, app.file], [512, 512, null], 'ไฟล์ใหม่');
  // ไฟล์แปลก
  const keep = app.doc; app.load('<svg xmlns="http://www.w3.org/2000/svg"><g></svg>', null); eq(app.doc, keep, 'ไฟล์เสียไม่ทำให้งานเดิมหาย'); app.load('<html/>', null); eq(app.doc, keep, 'ไฟล์ที่ไม่ใช่ SVG ถูกปฏิเสธ');
  app.load('<svg width="10mm" height="5mm"><rect width="5" height="5"/></svg>', null); close(app.doc.size.w, 37.8, 'หน่วย mm และเติม xmlns ที่ขาด', 0.1); eq(app.doc.view.querySelectorAll('rect').length, 1, 'ไฟล์ไม่มี xmlns แสดงได้');
  app.load('<svg:svg xmlns:svg="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><svg:rect width="5" height="5"/></svg:svg>', null); app.tools.set('rect'); drag(S(1, 1), S(4, 4)); ok(app.doc.serialize().includes('<svg:rect x="1"'), 'ไฟล์ที่ใช้คำนำหน้า', app.doc.serialize());
  // ความเร็ว: 3000 ชิ้น
  let big = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><g>'; for (let i = 0; i < 3000; i++) big += `<path d="M${i % 60 * 16} ${(i / 60 | 0) * 16}h10v10h-10z" fill="hsl(${i % 360} 80% 50%)"/>`;
  let t1 = performance.now(); app.load(big + '</g></svg>', null); const tl = performance.now() - t1; app.select([app.scope.children[100]]); t1 = performance.now(); const q = C2(app.sel[0]); drag(q, {x: q.x + 50, y: q.y + 50}); const td = performance.now() - t1;
  ok(tl < 3000 && td < 1500, `3000 ชิ้น: เปิด ${tl | 0} ms ลาก ${td | 0} ms`); out.push([true, `เวลา: เปิด ${tl | 0} ms ลาก ${td | 0} ms`, '']);
}
// WebKitGTK ปรับขอบอักษรตามพิกเซล และ Chromium ทำตัวหนาซ้ำบนฟอนต์สำรองที่หนาอยู่แล้ว ค่าที่ยอมจึงไม่ใช่ศูนย์
// ---- ความสามารถชุด 0.2: แปลงข้อความ แปลงรูป AI
const paint = async (o = {}) => { const s = app.doc.size, r = await X.render(app.doc, {w: Math.round(s.w * 2), h: Math.round(s.h * 2), background: '#ffffff', ...o}); return r.canvas; };
/** สัดส่วนหมึกที่ต่างกัน (ยอมให้ขอบเหลื่อมสองพิกเซลที่ขยาย 2 เท่า) */
const differ = (a, b) => {
  const w = a.width, hh = a.height, A = a.getContext('2d').getImageData(0, 0, w, hh).data, B = b.getContext('2d').getImageData(0, 0, w, hh).data; let ink = 0, bad = 0;
  const lost = (P, Q) => { for (let y = 2; y < hh - 2; y++) for (let x = 2; x < w - 2; x++) { const i = (y * w + x) * 4; if (Math.min(P[i], P[i + 1], P[i + 2]) > 128) continue; ink++; let hit = false;
    for (let dy = -2; dy <= 2 && !hit; dy++) for (let dx = -2; dx <= 2; dx++) { const j = i + (dy * w + dx) * 4; if (Math.max(Math.abs(P[i] - Q[j]), Math.abs(P[i + 1] - Q[j + 1]), Math.abs(P[i + 2] - Q[j + 2])) < 70) { hit = true; break; } } if (!hit) bad++; } };
  lost(A, B); lost(B, A); return {ink, bad, ratio: ink ? bad / ink : 1};
};
async function run2() {
  const SV = 'xmlns="http://www.w3.org/2000/svg" width="400" height="160" viewBox="0 0 400 160"';
  const cases = {
    'ไทย ฟอนต์ Loma': '<text x="20" y="80" font-family="Loma" font-size="48">น้ำใจที่ปั๊มกู้ ญุฐู</text>',
    'ไทยปนอังกฤษ sans-serif': '<text x="20" y="80" font-family="sans-serif" font-size="36">Laisen ลายเส้น 2.0</text>',
    'serif ตัวหนา': '<text x="20" y="80" font-family="serif" font-weight="700" font-size="40">Bold ตัวหนา</text>',
    'กึ่งกลางและหมุน': '<text x="200" y="80" font-family="Loma" font-size="34" text-anchor="middle" transform="rotate(-8 200 80)">กึ่งกลางหมุน</text>',
    'ระยะห่างอักษร': '<text x="20" y="80" font-family="Loma" font-size="30" letter-spacing="6">ลาย ABC</text>',
    'สองบรรทัดสองสี': '<text x="20" y="50" font-family="Loma" font-size="30" fill="#0f766e">หนึ่ง<tspan fill="#be123c" font-size="44"> ใหญ่</tspan><tspan x="20" dy="1.6em">บรรทัดสอง</tspan></text>',
    'สีจาก CSS': '<style>text{fill:#7c3aed;stroke:#111827;stroke-width:1}</style><text x="20" y="90" font-family="Loma" font-size="60">สีจากกฎ</text>',
    'ไล่สี': '<defs><linearGradient id="g"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f"/></linearGradient></defs><text x="20" y="90" font-family="Loma" font-size="60" fill="url(#g)">ไล่สีสวย</text>',
    'เส้นฐานกลาง': '<text x="20" y="80" font-family="Loma" font-size="40" dominant-baseline="middle">กลางแนวตั้ง</text>',
    'ช่องว่างและขึ้นบรรทัดในโค้ด': '<text x="20" y="80" font-family="Loma" font-size="30">\n   คำแรก   \n  <tspan>คำสอง</tspan>\n </text>',
  };
  for (const [name, body] of Object.entries(cases)) {
    await open(`<svg ${SV}>${body}</svg>`); const a = await paint(); app.run('outlineall'); for (let i = 0; i < 200 && (app.busyOutline || app.texts().length); i++) { await sleep(20); if (!app.busyOutline) break; }
    const left = app.texts().length, b = await paint(), d = differ(a, b), tip = document.getElementById('toast').textContent;
    ok(!left && d.ink > 300 && d.ratio < (name.includes('หนา') ? 0.04 : 0.025), 'ข้อความเป็นเส้น: ' + name, `เหลือ ${left} หมึก ${d.ink} ต่าง ${(d.ratio * 100).toFixed(1)}% ${tip}`);
    out.push([true, `ข้อมูล: ${name} ต่างจากเดิม ${(d.ratio * 100).toFixed(2)}%${/ไม่ตรงกับเดิม/.test(tip) ? ' (ฟอนต์ไม่แน่ใจ)' : ''}`, '']);
    if (name.startsWith('ไทยปน')) { window.thaiPNG = b.toDataURL(); const e = app.doc.root.querySelector('[aria-label]'); eq(e && e.getAttribute('aria-label'), 'Laisen ลายเส้น 2.0', 'เก็บคำเดิมไว้ใน aria-label'); }
    app.run('undo'); ok(app.texts().length === 1, 'ย้อนกลับเป็นข้อความ: ' + name);
  }
  await open(`<svg ${SV}><defs><path id="p" d="M0 50h300"/></defs><text><textPath href="#p">ตามเส้น</textPath></text></svg>`); app.run('outlineall'); await sleep(200); eq(app.texts().length, 1, 'ข้อความตามเส้นไม่ถูกแตะ'); ok(/ตามเส้น/.test(document.getElementById('toast').textContent), 'บอกเหตุผลที่ไม่แปลง');

  // แปลงรูป
  const T = await import('/js/tracer.js'), cv = document.createElement('canvas'); cv.width = 240; cv.height = 160; const c = cv.getContext('2d');
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, 240, 160); c.fillStyle = '#dc2626'; c.beginPath(); c.arc(70, 80, 45, 0, 7); c.fill(); c.fillStyle = '#1d4ed8'; c.fillRect(140, 40, 70, 80); c.fillStyle = '#ffffff'; c.fillRect(160, 60, 30, 40);
  const uri = cv.toDataURL(), img = await T.loadImage(uri), svgOf = r => new Promise((k, no) => { const im = new Image(); im.onload = () => { const q = document.createElement('canvas'); q.width = r.w; q.height = r.h; const g = q.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, r.w, r.h); g.drawImage(im, 0, 0); k(q); }; im.onerror = no; im.src = 'data:image/svg+xml,' + encodeURIComponent(T.traceSvg(r)); });
  let r = await T.trace(img, {kind: 'logo', colors: 4, detail: 1}); ok(r.paths.length >= 3 && r.paths.length <= 5, 'โลโก้ได้ชิ้นน้อย', r.paths.length + r.paths.map(p => p.fill + p.d.slice(0, 60)).join(' | ')); eq([r.w, r.h], [240, 160], 'ขนาดเท่ารูปเดิม');
  let d = differ(cv, await svgOf(r)); ok(d.ratio < 0.02, 'รูปที่แปลงเหมือนต้นฉบับ', JSON.stringify(d));
  ok(r.paths.some(p => (p.d.match(/L/g) || []).length >= 3 && !p.d.includes('C')), 'ขอบตรงเป็นเส้นตรง', r.paths.map(p => p.d.slice(0, 80)).join(' | '));
  r = await T.trace(img, {kind: 'logo', colors: 4, detail: 1, cut: true}); const q = await svgOf(r); eq(px(q, 175, 80).slice(0, 3), [255, 255, 255], 'สีขาวข้างในยังอยู่เมื่อตัดพื้นหลัง'); ok(r.paths.some(p => p.fill === '#ffffff') === true && !r.paths.some(p => /^M0 0/.test(p.d) && p.fill === '#ffffff'), 'ตัดพื้นหลังออก');
  r = await T.trace(img, {kind: 'line'}); ok(r.paths.every(p => p.fill === '#000000') && r.paths.length >= 1, 'ลายเส้นเป็นสีดำ'); r = await T.trace(img, {kind: 'photo', colors: 32, detail: 2}); ok(r.paths.length, 'โหมดภาพถ่ายทำงาน');
  await open(`<svg ${SV}><rect id="bg" width="400" height="160" fill="#eee"/><image id="pic" href="${uri}" x="100" y="20" width="120" height="120"/></svg>`); app.select([$('pic')]); app.run('traceimage');
  for (let i = 0; i < 100 && !document.querySelector('.dialog .preview:not(.small) img'); i++) await sleep(30); await sleep(60); ok(/ชิ้น/.test(document.querySelector('.dialog').innerText), 'กล่องแปลงรูปบอกจำนวนชิ้น');
  document.querySelector('.dialog .btn.primary').click(); await sleep(60); eq($('pic').localName, 'g', 'แทนที่รูปเดิมด้วยเส้น'); const pb = box('pic'); close(pb.x, 100, 'อยู่ที่เดิม', 1.5); close(pb.width, 120, 'ขนาดเดิม', 2); close(pb.y, 40, 'คงสัดส่วน กลางกรอบ', 2); app.run('undo'); eq($('pic').localName, 'image', 'ย้อนได้');
  mock.next = '/x/logo.png'; mock.image = uri; app.doc.savedTop = app.doc.undoStack[app.doc.undoStack.length - 1] || null; await open('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>', '/x/e.svg'); app.file = null; app.run('trace'); for (let i = 0; i < 100 && !document.querySelector('.dialog .preview:not(.small) img'); i++) await sleep(30); await sleep(60); document.querySelector('.dialog .btn.primary').click(); await sleep(100); eq([app.doc.size.w, app.file, app.base(), app.doc.dirty], [240, null, 'logo', true], 'เปิดผลเป็นไฟล์ใหม่ที่ยังไม่บันทึก');

  // AI: ปิดอยู่ก่อน และเปิดด้วยคีย์
  const A = await import('/js/ai.js'), DLG = () => document.querySelector('.dialog'), until = async f => { for (let i = 0; i < 150 && !f(); i++) await sleep(20); return f(); };
  const src = await (await fetch('/tests/fixtures/complex.svg')).text(); await open(src); await sleep(50); const s0 = app.doc.serialize();
  app.select([]); app.run('ai'); await until(() => DLG() && DLG().querySelector('.load')); await sleep(60); ok(!document.querySelector('.model'), 'ยังไม่ต่อเน็ตจนกว่าจะกดโหลด'); DLG().querySelector('.load').click(); await until(() => document.querySelector('.model')); ok(/ออกจากเครื่อง/.test(DLG().innerText) && !mock.asked, 'ครั้งแรกเจอหน้าตั้งค่า บอกว่ารูปออกจากเครื่อง'); eq(DLG().querySelector('input[type=password]') !== null, true, 'ช่องคีย์เป็นแบบซ่อน');
  DLG().querySelector('input[type=password]').value = 'fake-key-for-test'; document.querySelectorAll('.model')[1].click(); DLG().querySelector('.btn.primary').click(); await until(() => DLG() && DLG().querySelector('textarea')); eq([mock.ai.enabled, mock.ai.model], [true, 'a/one'], 'เปิดใช้แล้ว');
  mock.reply = {note: 'เปลี่ยนสีและเพิ่มวงกลม', ops: []};
  const sk = A.sketch(app.doc), ref = id => [...sk.refs].find(([, e]) => e.getAttribute('id') === id)[0];
  ok(!/HACKED|127\.0\.0\.1|inkscape|เก็บไว้|ทำด้วย|onload|unknown/.test(sk.text), 'แบบร่างที่ส่งไม่มีสคริปต์ ลิงก์ หรือข้อมูลโปรแกรมอื่น', sk.text.slice(0, 300));
  mock.reply.ops = [{op: 'recolor', map: {'#e11d48': '#fda4af', '#dc2626': '#e11d48'}}, {op: 'set', ref: ref('wave'), attrs: {stroke: '#a78bfa', onclick: 'x()', href: 'http://evil', 'stroke-width': 6}}, {op: 'add', svg: '<defs><linearGradient id="sky"><stop stop-color="#fff"/></linearGradient></defs><circle cx="200" cy="50" r="20" fill="url(#sky)" onclick="HACKED=5"/><script>window.top.HACKED=7<\/script><image href="http://127.0.0.1:1/a.png"/><rect x="1" y="1" width="5" height="5" fill="url(http://evil/x)" style="fill:url(http://evil);stroke:red"/>'}, {op: 'text', ref: ref('thai'), text: 'สวัสดี'}, {op: 'remove', ref: 999}, {op: 'run', code: 'x'}, null, {op: 'move', ref: ref('sq'), dx: 5}, {op: 'replace', ref: ref('tri'), svg: '<path d="M0 0L10 0L10 10Z" fill="#000"/>'}];
  DLG().querySelector('textarea').value = 'ทำให้สดใส'; DLG().querySelector('.btn.primary').click(); await until(() => document.querySelectorAll('.pair figure').length === 2); await sleep(60);
  eq(app.doc.serialize(), s0, 'ดูตัวอย่างแล้วไฟล์ยังไม่เปลี่ยน'); ok(/เปลี่ยนสีและเพิ่มวงกลม/.test(DLG().innerText) && /ข้าม 3/.test(DLG().innerText) && /0\.0042/.test(DLG().innerText), 'บอกสิ่งที่ทำ สิ่งที่ข้าม และค่าใช้จ่าย', DLG().innerText.slice(0, 500));
  ok(mock.asked.prompt.includes('ทำให้สดใส') && atob(mock.asked.png).startsWith('\x89PNG') && !mock.asked.prompt.includes('fake-key'), 'ส่งคำสั่ง แบบร่าง และภาพ ไม่มีคีย์');
  [...DLG().querySelectorAll('.btn')].find(x => /ใช้แบบนี้/.test(x.textContent)).click(); await sleep(80); const s1 = app.doc.serialize();
  eq(D.getProp(app.doc, $('box'), 'fill'), 'rgb(253, 164, 175)', 'AI เปลี่ยนสีใน CSS'); eq(D.getProp(app.doc, $('clipped'), 'fill'), 'rgb(225, 29, 72)', 'สลับสีไม่ทับกันเอง'); eq($('thai').textContent, 'สวัสดี', 'AI แก้ข้อความ');
  ok(app.doc.byId('sky-2') && s1.includes('url(#sky-2)'), 'เฉดสีใหม่ไม่ทับของเดิม'); ok(!/HACKED=5|HACKED=7|evil\/|a\.png|x\(\)/.test(s1) && window.HACKED === undefined, 'สคริปต์และลิงก์จาก AI ไม่เข้าไฟล์', (s1.match(/[\s\S]{0,60}(HACKED=5|HACKED=7|evil\/|a\.png|x\(\))[\s\S]{0,20}/g) || []).join(' ~ ')); ok(s1.includes('window.top.HACKED = 2') && s1.includes('unknown:thing'), 'ของเดิมในไฟล์ยังอยู่'); eq($('tri').getAttribute('d'), 'M0 0L10 0L10 10Z', 'วาดใหม่แทนชิ้นเดิม'); close(box('tri').x, 0, 'ชิ้นที่วาดใหม่ในกลุ่มที่หมุนอยู่ถูกที่', 0.1);
  app.run('undo'); eq(app.doc.serialize(), s0, 'ย้อนสิ่งที่ AI ทำได้ในครั้งเดียว');
  // เฉพาะชิ้นที่เลือก หยุดกลางคัน และข้อผิดพลาด
  app.scope = $('box').parentNode; app.select([$('box')]); const only = A.sketch(app.doc, [$('box')]); eq([only.refs.size, /wave|thai|sky/.test(only.text)], [1, false], 'เลือกชิ้นเดียว ส่งแค่ชิ้นนั้น');
  app.run('ai'); await until(() => DLG() && DLG().querySelector('textarea')); DLG().querySelector('textarea').value = 'x'; mock.reply = 'wait'; DLG().querySelector('.btn.primary').click(); await until(() => /หยุด/.test(DLG().innerText)); await sleep(400); [...DLG().querySelectorAll('.btn')].find(x => x.textContent === 'หยุด').click(); await until(() => /หยุดแล้ว/.test(DLG().innerText)); ok(/หยุดแล้ว/.test(DLG().innerText), 'หยุดได้');
  mock.reply = 'ai-402'; DLG().querySelector('.btn.primary').click(); await until(() => /เครดิต.*ไม่พอ/.test(DLG().innerText)); ok(/ไม่พอ/.test(DLG().innerText), 'บอกข้อผิดพลาดเป็นภาษาคน');
  mock.reply = {ops: [{op: 'recolor', map: {'#e11d48': '#000001'}}]}; DLG().querySelector('.btn.primary').click(); await until(() => document.querySelectorAll('.pair figure').length === 2); [...DLG().querySelectorAll('.btn')].find(x => /ใช้แบบนี้/.test(x.textContent)).click(); await sleep(60); eq(D.getProp(app.doc, $('box'), 'fill'), 'rgb(0, 0, 1)', 'เปลี่ยนสีเฉพาะชิ้น'); ok(app.doc.serialize().includes('.red { fill: #e11d48'), 'ไม่แตะ CSS ที่ใช้ร่วม'); app.run('undo');
  ok(!JSON.stringify(mock.saved).includes('fake-key') && !(mock.settings || '').includes('fake-key'), 'คีย์ไม่อยู่ในไฟล์หรือการตั้งค่าทั่วไป');
}
const C2 = el => { const b = E.rootBox(app.doc, el); return S(b.x + b.width / 2, b.y + b.height / 2); };
try { await run(); } catch (e) { ok(false, 'ชุดทดสอบล้ม', e.stack || e); }
try { await run2(); } catch (e) { ok(false, 'ชุดทดสอบ 0.2 ล้ม', e.stack || e); }
for (const e of window.errors || []) ok(false, 'ข้อผิดพลาดในหน้า', e);
await fetch('/result', {method: 'POST', body: JSON.stringify({out, png: window.thaiPNG || ''})});
