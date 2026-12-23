import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../ui/js/geom.js';
import {parseColor, parseStyle, setDecl, getDecl, hexToHsv, hsvToHex} from '../ui/js/color.js';

const near = (a, b, tol = 1e-3) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);
const sample = d => { const subs = G.toNodes(G.toSegs(G.parseRaw(d))), out = []; for (const s of subs) for (let k = 0; k < G.segmentCount(s); k++) for (let t = 0; t <= 1; t += 0.25) out.push(G.pointOn(s, k, t)); return out; };

test('อ่าน path แบบย่อ', () => {
  assert.deepEqual(G.parseRaw('M1-2.5L3,4 5 6z'), [['M', 1, -2.5], ['L', 3, 4], ['L', 5, 6], ['z']]);
  assert.deepEqual(G.parseRaw('M10 20 30 40'), [['M', 10, 20], ['L', 30, 40]]);
  assert.deepEqual(G.parseRaw('M0 0a5 5 0 01.5.5'), [['M', 0, 0], ['a', 5, 5, 0, 0, 1, 0.5, 0.5]]);
  assert.deepEqual(G.parseRaw('M0 0L1e1-1e-1'), [['M', 0, 0], ['L', 10, -0.1]]);
  assert.deepEqual(G.parseRaw('M0 0L5 5L7'), [['M', 0, 0], ['L', 5, 5]]);      // ผิดกลางทาง: ใช้ส่วนก่อนหน้า
  assert.deepEqual(G.parseRaw('L5 5'), []); assert.deepEqual(G.parseRaw(''), []);
});
test('ย้าย/ย่อขยาย path ตรงกับแปลงทีละจุด', () => {
  const d = 'm10 100c20-40 40-40 60 0s40 40 60 0a20 10 0 0 1 40 0q5 5 10 0t10 0h5v-5H20V30zl5 5';
  for (const L of [[1, 0, 0, 1, 5, -3], [2, 0, 0, 3, 1, 1], [-1, 0, 0, 1, 7, 0], [2, 0, 0, -2, 0, 9]]) {
    const a = sample(d).map(p => G.apply(L, p)), b = sample(G.rawToD(G.mapRaw(G.parseRaw(d), L), 6));
    assert.equal(a.length, b.length); a.forEach((p, i) => { near(p.x, b[i].x); near(p.y, b[i].y); });
  }
  assert.equal(G.mapRaw(G.parseRaw('M0 0A20 10 30 0 1 40 0'), [2, 0, 0, 1, 0, 0]), null);
});
test('ส่วนโค้งเป็นเส้นโค้งเบซิเยร์ ผิดไม่เกิน 0.03%', () => {
  for (const p of sample('M100 0A100 100 0 1 1-100 0A100 100 0 1 1 100 0')) near(Math.hypot(p.x, p.y), 100, 0.03);
});
test('จุด <-> path ไปกลับได้รูปเดิม และแทรกจุดไม่เปลี่ยนรูป', () => {
  const d = 'M0 0C10 0 20 10 20 20L0 20ZM5 5L6 6';
  const s = G.toNodes(G.toSegs(G.parseRaw(d))); assert.equal(G.nodesToD(s, 3), d);
  const sub = structuredClone(s[0]), p = G.pointOn(sub, 0, 0.3), k = G.insertNode(sub, 0, 0.3); near(sub.nodes[k].x, p.x); near(G.pointOn(sub, 1, 1).x, 20);
  assert.equal(G.nearestOn(s, {x: 0, y: 10}).k, 2);
  const c = G.toNodes(G.toSegs(G.ellipseRaw(0, 0, 10, 10)))[0]; assert.equal(c.nodes.length, 4); assert.ok(c.nodes.every(G.isSmooth));
});
test('เมทริกซ์', () => {
  const m = G.mul(G.rotateAt(30, {x: 5, y: 7}), G.scaleAt(2, 3, {x: 1, y: 1})), p = G.apply(G.inv(m), G.apply(m, {x: 3, y: 4})); near(p.x, 3); near(p.y, 4);
  assert.equal(G.inv([0, 0, 0, 0, 0, 0]), null); assert.equal(G.fmt(-0.0001), '0');
});
test('สี', () => {
  assert.deepEqual(parseColor('#FfA'), {hex: '#ffffaa', a: 1}); assert.deepEqual(parseColor('rgba(1, 2, 3, .5)'), {hex: '#010203', a: 0.5});
  assert.deepEqual(parseColor('rgb(100% 0% 0% / 50%)'), {hex: '#ff0000', a: 0.5}); assert.equal(parseColor('none'), null); assert.equal(parseColor('url(#a)'), null);
  for (const h of ['#123456', '#ff0000', '#00ff7f', '#ffffff', '#000000']) assert.equal(hsvToHex(hexToHsv(h)), h);
});
test('แก้ style ทีละค่า ไม่กระทบค่าอื่น', () => {
  const s = "fill:red; background:url('data:image/png;base64,AA=='); -x-y : 1"; assert.equal(parseStyle(s).length, 3);
  assert.equal(getDecl(s, 'fill'), 'red'); assert.ok(setDecl(s, 'fill', 'blue').includes('data:image/png;base64,AA==')); assert.equal(setDecl('fill:red', 'fill', null), ''); assert.equal(getDecl('fill:red!important', 'fill'), 'red');
});
