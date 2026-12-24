// ให้ดับเบิลคลิกไฟล์ .svg แล้วเปิดด้วย Laisen: ทำเมื่อกดปุ่มเท่านั้น เฉพาะผู้ใช้คนนี้ และถอนได้
import {h, dialog, toast, ask} from './ui.js';
import {go} from './bridge.js';
import {t} from './i18n.js';

const fail = e => toast(t('ตั้งค่าไม่สำเร็จ') + ': ' + String(e && e.message || e), 'error');
export async function assocDialog(app) {
  let s; try { s = await go.Assoc(); } catch (e) { fail(e); return; }
  await dialog(t('เปิดไฟล์ .svg ด้วย Laisen'), close => {
    const box = h('div', {class: 'card'});
    const act = (fn, msg) => async () => { try { await fn(); s = await go.Assoc(); draw(); if (msg) toast(msg(), 'ok'); } catch (e) { fail(e); } };
    const btn = (label, cls, onclick) => h('button', {type: 'button', class: 'btn ' + cls, onclick}, label), end = (...b) => h('div', {class: 'row end wrap'}, b, btn(t('ปิด'), 'ghost', () => close()));
    const add = act(() => go.AssocAdd(), () => t('เพิ่ม Laisen แล้ว')), steps = l => h('ol', {class: 'steps'}, l.map(x => h('li', {}, x)));
    const draw = () => box.replaceChildren(...(s.os === 'windows' ? [
      s.default ? h('p', {}, t('ตั้งเรียบร้อยแล้ว ดับเบิลคลิกไฟล์ .svg จะเปิดด้วย Laisen')) : !s.added ? h('p', {}, t('กดเพิ่มก่อน แล้ว Laisen จะอยู่ในเมนู "เปิดด้วย" ของไฟล์ .svg ใน File Explorer')) : null,
      s.added && !s.here ? h('p', {class: 'warn'}, s.missing ? t('ไฟล์โปรแกรมถูกย้ายจากที่เดิม กดอัปเดตเพื่อให้ File Explorer เปิดตัวนี้') : t('ตอนนี้ File Explorer เปิด Laisen ตัวอื่นอยู่: {path}', {path: s.path})) : null,
      s.added && s.here && !s.default ? [h('p', {}, t('เพิ่มแล้ว คลิกขวาที่ไฟล์ .svg แล้วเลือก "เปิดด้วย" ได้เลย ถ้าอยากให้ดับเบิลคลิกแล้วเปิดทันที Windows ให้คุณเลือกเองหนึ่งครั้ง')),
        steps([t('กด "เปิดการตั้งค่า Windows" ด้านล่าง'), t('หา Laisen หรือพิมพ์ .svg ในช่องค้นหา'), t('เลือก Laisen สำหรับ .svg')])] : null,
      h('p', {class: 'muted'}, t('ตั้งเฉพาะบัญชีผู้ใช้นี้ ถ้าย้ายไฟล์โปรแกรม ให้เปิดหน้านี้แล้วกดอัปเดต')),
      end(s.added ? btn(t('เอา Laisen ออก'), 'danger', act(() => go.AssocRemove(), () => t('เอาออกแล้ว'))) : null, !s.added ? btn(t('เพิ่ม Laisen'), 'primary', add) : !s.here ? btn(t('อัปเดต'), 'primary', add) : btn(t('เปิดการตั้งค่า Windows'), s.default ? '' : 'primary', () => go.AssocSettings().catch(fail)))
    ] : [
      s.default ? h('p', {}, t('ตั้งเรียบร้อยแล้ว ดับเบิลคลิกไฟล์ .svg จะเปิดด้วย Laisen')) : s.added ? h('p', {}, t('Laisen อยู่ในเมนู "เปิดด้วย" ของตัวจัดการไฟล์แล้ว กดปุ่มนี้ถ้าอยากให้ดับเบิลคลิกแล้วเปิดด้วย Laisen')) : h('p', {}, t('ติดตั้งจากไฟล์ .deb ก่อน แล้ว Laisen จะอยู่ในเมนู "เปิดด้วย" ของตัวจัดการไฟล์')),
      s.added ? h('p', {class: 'muted'}, t('ตั้งเฉพาะบัญชีผู้ใช้นี้ เปลี่ยนกลับได้ที่ คลิกขวาไฟล์ .svg > คุณสมบัติ > เปิดด้วย')) : null,
      end(s.added && !s.default ? btn(t('ตั้งเป็นโปรแกรมหลัก'), 'primary', add) : null)
    ]).flat(9).filter(Boolean));
    draw(); return box;
  });
}
/** ตอนเปิดโปรแกรม: ถ้าเคยเพิ่มไว้แต่ไฟล์โปรแกรมถูกย้าย ถามก่อนแก้ */
export async function assocCheck(app) {
  let s; try { s = await go.Assoc(); } catch { return; }
  if (!s || s.os !== 'windows' || !s.added || s.here || !s.missing) return;
  const a = await ask(t('ไฟล์โปรแกรมถูกย้าย'), t('ดับเบิลคลิกไฟล์ .svg ยังชี้ไปที่ Laisen ตัวเดิมที่ไม่อยู่แล้ว ให้ชี้มาที่ตัวนี้ไหม'), [{id: 'no', label: t('ไม่ใช่ตอนนี้'), cls: 'ghost'}, {id: 'yes', label: t('อัปเดต'), cls: 'primary'}]);
  if (a === 'yes') { try { await go.AssocAdd(); toast(t('อัปเดตแล้ว'), 'ok'); } catch (e) { fail(e); } }
}
