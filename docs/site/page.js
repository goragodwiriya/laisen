// หน้าเว็บ Laisen: สลับภาษา และภาพ SVG ด้านบนที่ลากจุดกับเปลี่ยนสีได้
{
  const root = document.documentElement, $ = s => document.querySelector(s), svg = $('#scene'), layer = $('#nodes');
  const TITLE = {th: 'Laisen โปรแกรมแก้ไข SVG', en: 'Laisen, an easy SVG editor'};
  // จุดของเกาะ: p ตำแหน่ง, a/b ก้านเข้าและออก (เทียบกับ p), fix = ไม่ให้ลาก
  const START = [
    {p: [1210, 660], b: [52, -20], fix: 1}, {p: [1290, 470], a: [-6, 90], b: [8, -118]}, {p: [1398, 262], a: [-68, 6], b: [72, -6]},
    {p: [1506, 420], a: [-14, -90], b: [12, 78]}, {p: [1640, 530], a: [-90, -6], fix: 1}];
  const COLORS = [['--sky', 'ฟ้าด้านบน', 'Upper sky'], ['--sky2', 'ฟ้าด้านล่าง', 'Lower sky'], ['--isle', 'เกาะ', 'Island'], ['--sea', 'ทะเล', 'Sea'], ['--boat', 'เรือและนก', 'Boat and birds'], ['--stripe', 'ลายเรือ', 'Boat stripe']];
  let pts = structuredClone(START), on = 2;

  const setLang = l => {
    root.lang = l; document.title = TITLE[l];
    layer.querySelectorAll('.n').forEach((g, i) => g.setAttribute('aria-label', l === 'th' ? `จุดที่ ${i + 1} ของเกาะ ลากหรือใช้ปุ่มลูกศร` : `Island point ${i + 1}, drag or use the arrow keys`));
    document.querySelectorAll('#swatches input').forEach((e, i) => e.setAttribute('aria-label', COLORS[i][l === 'th' ? 1 : 2]));
  };

  const add = (p, q) => [p[0] + q[0], p[1] + q[1]];
  const path = () => pts.map((n, i) => i ? `C${add(pts[i - 1].p, pts[i - 1].b)} ${add(n.p, n.a)} ${n.p}` : `M${n.p}`).join('');
  const el = (t, c, up) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); e.setAttribute('class', c); up.append(e); return e; };
  const edge = el('path', 'edge', layer), arms = el('g', 'arms', layer), arm = el('path', 'arm', arms), tips = [el('circle', 'tip', arms), el('circle', 'tip', arms)];
  const handles = pts.map((n, i) => {
    if (n.fix) return null;
    const g = el('g', 'n', layer); g.tabIndex = 0; g.setAttribute('role', 'button');
    el('circle', 'hit', g).setAttribute('r', 46); el('circle', 'dot', g).setAttribute('r', 13);
    const at = e => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    let off = null;
    g.addEventListener('pointerdown', e => { const m = at(e); off = [pts[i].p[0] - m.x, pts[i].p[1] - m.y]; on = i; g.setPointerCapture(e.pointerId); draw(); });
    g.addEventListener('pointermove', e => { if (off) { const m = at(e); move(i, m.x + off[0], m.y + off[1]); } });
    for (const t of ['pointerup', 'pointercancel']) g.addEventListener(t, () => { off = null; });
    g.addEventListener('focus', () => { on = i; draw(); });
    g.addEventListener('keydown', e => {
      const d = {ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10]}[e.key];
      if (d) { e.preventDefault(); move(i, ...add(pts[i].p, d)); }
    });
    return g;
  });
  const draw = () => {
    const d = path(), n = pts[on], A = add(n.p, n.a), B = add(n.p, n.b);
    document.querySelectorAll('.isle').forEach(e => e.setAttribute('d', d + 'V660Z')); edge.setAttribute('d', d);
    arm.setAttribute('d', `M${A}L${n.p}L${B}`); [A, B].forEach((q, i) => { tips[i].setAttribute('cx', q[0]); tips[i].setAttribute('cy', q[1]); tips[i].setAttribute('r', 7); });
    handles.forEach((g, i) => { if (g) { g.setAttribute('transform', `translate(${pts[i].p})`); g.classList.toggle('on', i === on); } });
  };
  const move = (i, x, y) => { pts[i].p = [Math.max(620, Math.min(1585, x)), Math.max(30, Math.min(625, y))].map(Math.round); $('#reset').hidden = false; draw(); };

  const hex = v => getComputedStyle(svg).getPropertyValue(v).trim();
  const box = $('#swatches');
  const paint = () => [...box.children].forEach((l, i) => { l.style.background = l.firstChild.value = hex(COLORS[i][0]); });
  for (const [v] of COLORS) {
    const l = document.createElement('label'), e = document.createElement('input'); e.type = 'color'; e.id = 'c' + v;
    e.addEventListener('input', () => { svg.style.setProperty(v, e.value); l.style.background = e.value; $('#reset').hidden = false; });
    l.append(e); box.append(l);
  }
  $('#reset').addEventListener('click', () => { pts = structuredClone(START); on = 2; svg.removeAttribute('style'); draw(); paint(); $('#reset').hidden = true; });
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', paint);
  $('#lang').addEventListener('click', () => { const l = root.lang === 'th' ? 'en' : 'th'; try { localStorage.setItem('laisen-lang', l); } catch { /* ไม่จำก็ได้ */ } setLang(l); });
  draw(); paint(); setLang(root.lang === 'en' ? 'en' : 'th');
}
