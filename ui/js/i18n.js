// ข้อความไทยเป็นกุญแจ ภาษาอังกฤษอยู่ใน i18n-en.js
import {EN} from './i18n-en.js';
let lang = 'th';
export const setLang = l => { lang = l === 'en' ? 'en' : 'th'; document.documentElement.lang = lang; };
export const getLang = () => lang;
export function t(th, vars) {
  let s = lang === 'en' ? EN[th] ?? th : th;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
}
