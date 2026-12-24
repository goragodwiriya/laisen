import test from 'node:test';
import assert from 'node:assert/strict';
import {outline, despeckle} from '../ui/js/contour.js';
import {collapse, byScript} from '../ui/js/text-split.js';

const grid = (w, h, f) => { const label = new Int16Array(w * h); for (let i = 0; i < label.length; i++) label[i] = f(i % w + 0.5, Math.floor(i / w) + 0.5); return {label, alt: new Int32Array(w * h).fill(-1), frac: new Float32Array(w * h)}; };
test('สี่เหลี่ยมได้สี่มุมตรง วงกลมเป็นเส้นโค้งไม่กี่จุด', () => {
  const r = outline(grid(200, 120, (x, y) => x > 20 && x < 80 && y > 30 && y < 90 ? 1 : Math.hypot(x - 140, y - 60) < 40 ? 2 : 0), 200, 120);
  assert.deepEqual(r.map(p => p.label).sort(), [0, 1, 2]); assert.equal(r[0].label, 0);
  const box = r.find(p => p.label === 1).segs; assert.equal(box.map(s => s.c).join(''), 'MLLLLZ');
  for (const s of box.slice(0, 5)) assert.ok([20, 80].some(v => Math.abs(s.x - v) < 0.8) && [30, 90].some(v => Math.abs(s.y - v) < 0.8), `${s.x},${s.y}`);
  const c = r.find(p => p.label === 2).segs; assert.ok(c.length <= 18, c.length); for (const s of c) if (s.c === 'C') assert.ok(Math.abs(Math.hypot(s.x - 140, s.y - 60) - 40) < 1.1);
});
test('ช่องโปร่งใสยังเป็นช่อง ช่องที่มีชิ้นอื่นทับถูกเติม', () => {
  const ring = v => outline(grid(100, 100, (x, y) => { const d = Math.hypot(x - 50, y - 50); return d < 20 ? v : d < 40 ? 1 : -1; }), 100, 100);
  assert.equal(ring(-1)[0].segs.filter(s => s.c === 'M').length, 2); assert.equal(ring(2)[0].segs.filter(s => s.c === 'M').length, 1);
});
test('จุดเล็กถูกรวมกับข้างเคียง', () => { const g = grid(30, 30, (x, y) => x > 10 && x < 13 && y > 10 && y < 13 ? 5 : 0); despeckle(g.label, 30, 30, 10); assert.ok(g.label.every(v => v === 0)); });
test('ยุบช่องว่างแบบเบราว์เซอร์', () => {
  assert.deepEqual(collapse(['\n   คำแรก   \n  ', 'คำสอง', '\n '], 11), ['คำแรก ', 'คำสอง', '']); assert.equal(collapse(['abc'], 7), null); assert.deepEqual(collapse(['a  b'], 4, true), ['a  b']);
});
test('แบ่งข้อความตามอักษร', () => { assert.deepEqual(byScript('Laisen ลายเส้น 2.0'), ['Laisen ', 'ลายเส้น ', '2.0']); assert.deepEqual(byScript('...'), ['...']); });
