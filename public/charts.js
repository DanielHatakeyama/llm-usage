const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e };
const svg = (tag, attrs = {}, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e };
const swatch = c => { const i = el('i'); i.style.background = c; return i };
const money = v => v >= 1000 ? '$' + Math.round(v).toLocaleString() : v > 0 && v < .01 ? '<$0.01' : '$' + v.toFixed(2);
const short = v => v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : String(Math.round(v));
const axisMoney = v => '$' + (v >= 1000 ? short(v) : v < 1 && v ? v.toFixed(2) : +v.toFixed(1)), pct = v => (v * 100).toFixed(v < .1 && v > 0 ? 1 : 0) + '%';

function tip(e, title, lines) {
  const t = $('tip'); if (!e) return t.hidden = true;
  t.replaceChildren(el('b', { textContent: title }), ...lines.map(([name, value, color]) => el('p', {}, el('span', {}, color ? swatch(color) : null, name), el('span', { textContent: value })))); t.hidden = false;
  const box = e.type === 'focus' ? e.target.getBoundingClientRect() : null, x = box ? box.right : e.clientX, y = box ? box.top : e.clientY;
  t.style.left = Math.max(8, x + 16 + t.offsetWidth > innerWidth ? x - t.offsetWidth - 16 : x + 16) + 'px'; t.style.top = Math.max(8, Math.min(y + 12, innerHeight - t.offsetHeight - 8)) + 'px';
}
function hover(node, title, lines) {
  node.addEventListener('pointermove', e => tip(e, title, lines())); node.addEventListener('pointerleave', () => tip()); node.addEventListener('focus', e => tip(e, title, lines())); node.addEventListener('blur', () => tip()); return node;
}
function scale(max) { const step = 10 ** Math.floor(Math.log10(max || 1)), s = [.2, .25, .5, 1, 2, 2.5].map(m => m * step).find(s => max / s <= 5) ?? step; const top = Math.ceil((max || 1) / s) * s; return { top, ticks: Array.from({ length: Math.round(top / s) + 1 }, (_, i) => i * s) } }
/* Each chart's gradients need their own ids. */
let ids = 0;
function frame(box, H, max, axis) {
  const W = Math.max(280, box.clientWidth), L = 52, B = 26, T = 8, { top, ticks } = scale(max), y = v => T + (H - T - B) * (1 - v / top), s = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}` });
  const id = 'c' + ++ids, defs = svg('defs', {}, svg('linearGradient', { id: id + 'w', x1: 0, y1: 0, x2: 0, y2: 1 }, svg('stop', { offset: 0, 'stop-color': '#7aa2f7', 'stop-opacity': .07 }), svg('stop', { offset: 1, 'stop-color': '#7aa2f7', 'stop-opacity': 0 })));
  s.append(defs, svg('rect', { class: 'wash', fill: `url(#${id}w)`, x: L, y: T, width: W - L, height: H - T - B }));
  for (const t of ticks) s.append(svg('line', { class: t ? 'g' : 'g base', x1: L, x2: W, y1: y(t), y2: y(t) }), svg('text', { x: L - 8, y: y(t) + 4, 'text-anchor': 'end' }, axis(t)));
  return { s, W, H, L, B, T, y, id, defs };
}
/* buckets: [{label, title, values:{series: n}}] */
function bars(box, buckets, series, fmt, axis, target = 0) {
  const sum = b => series.reduce((a, s) => a + (b.values[s.id] || 0), 0), { s, W, H, L, B, T, y, id, defs } = frame(box, 300, Math.max(...buckets.map(sum), target), axis), step = (W - L) / buckets.length, w = Math.min(30, Math.max(1.5, step * .62));
  const every = Math.ceil(buckets.length / Math.max(1, Math.floor((W - L) / 64)));
  /* Columns fade a little toward the bottom, and on hover the others dim. */
  defs.append(svg('linearGradient', { id: id + 'f', gradientUnits: 'userSpaceOnUse', x1: 0, y1: T, x2: 0, y2: H - B }, svg('stop', { offset: 0, 'stop-color': '#fff' }), svg('stop', { offset: 1, 'stop-color': '#9a9a9a' })), svg('mask', { id: id + 'm', maskUnits: 'userSpaceOnUse', x: 0, y: 0, width: W, height: H }, svg('rect', { x: 0, y: 0, width: W, height: H, fill: `url(#${id}f)` })));
  const cols = svg('g', { class: 'cols', mask: `url(#${id}m)` }), labels = svg('g'); s.append(cols, labels);
  buckets.forEach((b, i) => {
    const x = L + step * i + (step - w) / 2, shown = series.filter(q => b.values[q.id] > 0), col = svg('g', { class: 'col' }); let base = 0; cols.append(col);
    shown.forEach((q, k) => {
      const from = y(base), to = y(base += b.values[q.id]), last = k === shown.length - 1, gap = !last && from - to > 4 ? 2 : 0, h = Math.max(from - to - gap, last ? 1 : 0), r = last ? Math.min(3, w / 2, h) : 0, t = from - h;
      col.append(svg('path', { fill: q.color, d: `M${x},${from}V${t + r}q0,${-r} ${r},${-r}H${x + w - r}q${r},0 ${r},${r}V${from}Z` }));
    });
    if (i % every === 0) { const cx = L + step * (i + .5), end = W - cx < 26; labels.append(svg('text', { x: end ? W : cx, y: H - 6, 'text-anchor': end ? 'end' : 'middle' }, b.label)) }
    col.append(hover(svg('rect', { class: 'hit', tabindex: 0, x: L + step * i, y: T, width: step, height: H - T - B, 'aria-label': `${b.title}: ${fmt(sum(b))}`, role: 'img' }), b.title, () => [...shown].reverse().map(q => [q.name, fmt(b.values[q.id]), q.color]).concat([['Total', fmt(sum(b))]])));
  });
  if (target) goal(s, W, L, y(target), axis(target));
  box.replaceChildren(s);
}
function goal(s, W, L, y, label) { s.append(svg('line', { class: 'goal', x1: L, x2: W, y1: y, y2: y }), svg('text', { class: 'goal', x: W, y: y - 5, 'text-anchor': 'end' }, 'Target ' + label)) }
/* points: [{label, title}] along the bottom. series: [{name, color, dash, values:[]}] */
function lines(box, points, series, fmt, axis, target = 0, H = 220) {
  const n = points.length, { s, W, L, B, T, y, id, defs } = frame(box, H, Math.max(...series.flatMap(q => q.values), target), axis), x = i => L + 6 + (W - L - 14) * i / Math.max(1, n - 1), every = Math.ceil(n / Math.max(1, Math.floor((W - L) / 64)));
  points.forEach((p, i) => { if (i % every === 0 && (i === 0 || W - x(i) > 24)) s.append(svg('text', { x: x(i), y: H - 6, 'text-anchor': i ? 'middle' : 'start' }, p.label)) });
  /* A soft fill under each solid line, its last point marked, and on hover a guide and dots at that point. */
  const bottom = H - B;
  series.forEach((q, k) => { if (!q.values.length) return; const d = q.values.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join('');
    if (!q.dash && q.values.length > 1) { defs.append(svg('linearGradient', { id: `${id}a${k}`, x1: 0, y1: 0, x2: 0, y2: 1 }, svg('stop', { offset: 0, 'stop-color': q.color, 'stop-opacity': .22 }), svg('stop', { offset: 1, 'stop-color': q.color, 'stop-opacity': 0 }))); s.append(svg('path', { fill: `url(#${id}a${k})`, d: `${d}L${x(q.values.length - 1)},${bottom}L${x(0)},${bottom}Z` })) }
    s.append(svg('path', { fill: 'none', stroke: q.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': q.dash || 'none', d })); if (!q.dash) s.append(svg('circle', { class: 'dot', cx: x(q.values.length - 1), cy: y(q.values.at(-1)), r: 3.5, fill: q.color })) });
  const guide = svg('line', { class: 'guide', y1: T, y2: bottom, visibility: 'hidden' }), spots = series.map(q => svg('circle', { class: 'spot', r: 4.5, fill: q.color, visibility: 'hidden' })); s.append(guide, ...spots);
  const mark = i => { guide.setAttribute('visibility', i == null ? 'hidden' : 'visible'); if (i != null) guide.setAttribute('x1', x(i)), guide.setAttribute('x2', x(i)); series.forEach((q, k) => { const v = i == null ? null : q.values[i]; spots[k].setAttribute('visibility', v == null ? 'hidden' : 'visible'); if (v != null) spots[k].setAttribute('cx', x(i)), spots[k].setAttribute('cy', y(v)) }) };
  if (target) goal(s, W, L, y(target), axis(target));
  points.forEach((p, i) => { const hit = hover(svg('rect', { class: 'hit', x: x(i) - (W - L) / n / 2, y: T, width: (W - L) / n, height: H - T - B }), p.title, () => series.filter(q => q.values[i] != null).map(q => [q.name, fmt(q.values[i]), q.color])); hit.addEventListener('pointerenter', () => mark(i)); hit.addEventListener('pointerleave', () => mark()); s.append(hit) });
  box.replaceChildren(s);
}
/* One hue from the card colour up to light: more is brighter. */
const HEAT = ['#1f2335', '#2b3a66', '#3d59a1', '#5a7fd4', '#7aa2f7', '#b4c8fb'], heat = (v, max) => v > 0 ? HEAT[1 + Math.min(4, Math.floor(Math.sqrt(v / max) * 5))] : HEAT[0];
function grid(box, { cells, cols, rows, left, size, gap = 3, xs = [], ys = [] }) {
  const s = svg('svg', { width: left + cols * (size[0] + gap), height: 20 + rows * (size[1] + gap) });
  for (const [i, t] of xs) s.append(svg('text', { x: left + i * (size[0] + gap), y: 12 }, t));
  for (const [i, t] of ys) s.append(svg('text', { x: 0, y: 20 + i * (size[1] + gap) + size[1] / 2 + 4 }, t));
  for (const c of cells) s.append(hover(svg('rect', { x: left + c.x * (size[0] + gap), y: 20 + c.y * (size[1] + gap), width: size[0], height: size[1], rx: 2, class: 'cell', fill: c.fill }), c.title, () => c.lines));
  box.replaceChildren(s);
}
function ranked(box, items, fmt, total) {
  const max = Math.max(...items.map(i => i.value), 0);
  box.replaceChildren(...items.map(i => { const b = swatch(i.color || '#7aa2f7'); b.style.width = (max ? i.value / max * 100 : 0) + '%'; return el('div', { className: 'bar', title: i.name }, el('span', { textContent: i.name }), el('em', { textContent: fmt(i.value) + (total ? ` · ${pct(i.value / total)}` : '') }), el('div', {}, b)) }));
  if (!items.length) box.append(el('p', { className: 'empty', textContent: 'Nothing in this period.' }));
}
function table(box, cols, rows, sort, onSort) {
  box.replaceChildren(el('table', {}, el('thead', {}, el('tr', {}, ...cols.map((c, i) => { const h = el('th', { className: c.left ? 'l' : '' }, onSort ? el('button', { textContent: c.name, onclick: () => onSort(i) }) : c.name); if (sort?.[0] === i) h.setAttribute('aria-sort', sort[1] > 0 ? 'ascending' : 'descending'); return h }))),
    el('tbody', {}, ...rows.map(r => el('tr', {}, ...cols.map(c => el('td', { className: c.left ? 'l' : '' }, ...[c.show(r)].flat())))))));
}
