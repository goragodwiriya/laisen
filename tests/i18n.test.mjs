import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {EN} from '../ui/js/i18n-en.js';
import {ICONS} from '../ui/js/icons.js';

const dir = new URL('../ui/js/', import.meta.url);
const src = readdirSync(dir).filter(f => f.endsWith('.js') && !/^(i18n|icons)/.test(f)).map(f => [f, readFileSync(new URL(f, dir), 'utf8').replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '')]);
test('ข้อความไทยทุกอันในหน้าจอมีภาษาอังกฤษ', () => {
  const miss = [];
  for (const [f, s] of src) for (const m of s.matchAll(/'((?:[^'\\\n]|\\.)*[\u0e00-\u0e7f](?:[^'\\\n]|\\.)*)'/g)) if (!(m[1] in EN) && m[1] !== 'ภาษาไทย') miss.push(f + ': ' + m[1]);
  assert.deepEqual(miss, []);
  for (const [th, en] of Object.entries(EN)) assert.deepEqual([...en.matchAll(/{\w+}/g)].map(String).sort(), [...th.matchAll(/{\w+}/g)].map(String).sort(), th);
  for (const en of Object.values(EN)) assert.ok(!/[\u0e00-\u0e7f]/.test(en), en);
});
test('ไอคอนที่ใช้มีครบ', () => {
  for (const [f, s] of src) for (const m of s.matchAll(/(?:\bicon\(|iconBtn\(|icon: |bar\('\w+', |I\('\w+', )'([a-z][a-z0-9-]*)'/g)) assert.ok(m[1] in ICONS, `${f}: ${m[1]}`);
});
