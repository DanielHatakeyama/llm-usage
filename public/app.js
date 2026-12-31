import { LABELS, FIELDS, apply, clean } from './layout.js';
import { PRICES, price, usePrices } from './prices.js';

/* ---------- Basics ---------- */
const COLORS = ['#7aa2f7', '#ff9e64', '#73daca', '#e0af68', '#bb9af7', '#9ece6a', '#f7768e'], OTHER = '#565f89', /* Tokyo Night */ HOUR = 3600, DAY = 86400;
const TYPES = [['output', "Claude's answers", COLORS[0]], ['write', 'Saving to cache', COLORS[1]], ['read', 'Reading from cache', COLORS[2]], ['input', 'New input', COLORS[3]], ['search', 'Web searches', COLORS[4]]];
const OPTIONS = { range: [['today', 'Today'], ['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['all', 'All']], metric: [['cost', 'Cost'], ['tokens', 'Tokens']] };
const state = { range: '30', metric: 'cost', model: '', project: '', machine: '' }, opened = new Set(), sorts = {}, remember = () => { try { localStorage.setItem('view', JSON.stringify({ range: state.range, metric: state.metric })) } catch {} };
try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem('view')) ?? {})) if (OPTIONS[k]?.some(o => o[0] === String(v))) state[k] = String(v) } catch {}
let data, layout, version = 0, rows = [], uses = [], limits = [], colors = {}, editing = false;

const nice = m => { const [, f, ...v] = m.split('-'); return f ? f[0].toUpperCase() + f.slice(1) + ' ' + v.join('.') : m }, sum = (a, f) => a.reduce((t, r) => t + f(r), 0);
const midnight = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }, addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }, secs = d => d.getTime() / 1000, monthStart = () => { const d = midnight(); d.setDate(1); return d };
const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, dateText = (d, o = { month: 'short', day: 'numeric' }) => d.toLocaleDateString([], o), LONG_DAY = { weekday: 'long', month: 'short', day: 'numeric' }, hourText = h => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' });
const span = s => s < 3600 ? Math.max(1, Math.round(s / 60)) + ' min' : s < 172800 ? (s / 3600).toFixed(1) + ' h' : Math.round(s / 86400) + ' days', NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/* ---------- Data and measures ---------- */
const SUMS = { cost: r => r.cost, tokens: r => r.tokens, input: r => r.input, output: r => r.output, thinking: r => r.thinking, write: r => r.write5m + r.write1h, read: r => r.read, saved: r => r.saved, answers: r => r.n, searches: r => r.searches, uses: r => r.uses };
const real = m => !m || m === 'page' ? state.metric : m, isMoney = m => m === 'cost' || m === 'saved', show = (v, m) => isMoney(real(m)) ? money(v) : v >= 1e5 ? short(v) : Math.round(v).toLocaleString(), axis = m => v => isMoney(real(m)) ? axisMoney(v) : short(v);
const total = (list, m) => (m = real(m)) === 'sessions' ? new Set(list.filter(r => !r.est).map(r => r.machine + r.session)).size : sum(list, SUMS[m]);
const part = (r, id, m) => real(m) === 'cost' ? r.parts[id] : { input: r.input, output: r.output, write: r.write5m + r.write1h, read: r.read, search: 0 }[id];
const KEY = { model: r => r.model, family: r => r.family, project: r => r.project, machine: r => r.machine, effort: r => r.effort, agent: r => r.agent, tool: r => r.tool, session: r => r.machine + r.session };
const nameOf = (split, id, r) => split === 'model' ? nice(id) : split === 'session' && r ? `${r.project}, ${dateText(new Date(r.first * 1000))} (${r.session.slice(0, 4)})` : id;
function group(list, key, of) { const m = new Map(); for (const r of list) m.set(key(r), (m.get(key(r)) ?? 0) + of(r)); return [...m].sort((a, b) => b[1] - a[1]) }

function prepare() {
  usePrices(layout.prices); const hidden = new Set(layout.hide), called = p => layout.names[p] ?? p, family = m => { const f = m.split('-')[1] ?? m; return f[0].toUpperCase() + f.slice(1) }, keep = (raw, x) => !hidden.has(raw) && !hidden.has(x.project);
  rows = data.rows.map(([h, machine, session, raw, model, agent, effort, fast, us, long, est, n, input, output, thinking, write5m, write1h, read, searches, first, last]) => {
    const x = { t: h * HOUR, d: new Date(h * HOUR * 1000), machine, session, raw, project: called(raw), model, family: family(model), agent: agent || 'Main chat', effort: effort || 'Not recorded', fast, us, long, est, n: est ? 0 : n, input, output, thinking, write5m, write1h, read, searches, first, last, tokens: input + output + write5m + write1h + read };
    return Object.assign(x, price(x), { day: dayKey(x.d) });
  }).filter(r => keep(r.raw, r)).sort((a, b) => a.t - b.t);
  uses = data.tools.map(([h, machine, raw, model, tool, n]) => { const d = new Date(h * HOUR * 1000); return { t: h * HOUR, d, day: dayKey(d), machine, raw, project: called(raw), model, family: family(model), tool, uses: n } }).filter(r => keep(r.raw, r));
  limits = data.limits;
  // A colour belongs to a model, project or computer for good, whatever the filters show.
  colors = {}; for (const k in KEY) colors[k] = Object.fromEntries(group(k === 'tool' ? uses : rows, KEY[k], k === 'tool' ? SUMS.uses : SUMS.cost).slice(0, 7).map(([id], i) => [id, COLORS[i]]));
  for (const [k, all] of [['model', 'All models'], ['project', 'All projects'], ['machine', 'All computers']]) { const s = $('f-' + k), ids = group(rows, KEY[k], SUMS.cost).map(x => x[0]); if (!ids.includes(state[k])) state[k] = ''; s.replaceChildren(new Option(all, ''), ...ids.map(id => new Option(nameOf(k, id), id))); s.value = state[k] }
  document.title = $('title').textContent = layout.title; document.documentElement.style.setProperty('--peach', layout.accent);
}
const picked = r => (!state.model || r.model === state.model) && (!state.project || r.project === state.project) && (!state.machine || r.machine === state.machine);
const allows = only => r => Object.entries(only ?? {}).every(([k, v]) => v.includes(r[k]) || (k === 'project' && v.includes(r.raw)));
function startOf(range, list) { range = !range || range === 'page' ? state.range : String(range); return range === 'all' ? secs(midnight(list[0]?.d)) : range === 'month' ? secs(monthStart()) : secs(addDays(midnight(), 1 - (range === 'today' ? 1 : Number(range)))) }
const rangeName = r => ({ today: 'today', month: 'this month', all: 'all time' })[r] ?? `last ${r} days`;
/* What a card (or a question from the agent) covers: its rows and first moment. */
function pick(c, useFilters = true) { const all = (real(c.measure) === 'uses' ? uses : rows).filter(r => (!useFilters || picked(r)) && allows(c.only)(r)), start = startOf(c.range, all); return { all, start, list: all.filter(r => r.t >= start) } }

/* The steps along the bottom of a chart, each with its rows. */
function steps(list, per, start) {
  const first = new Date(start * 1000), days = Math.round((midnight() - midnight(first)) / 864e5) + 1; if (!per || per === 'auto') per = days === 1 ? 'hour' : days > 730 ? 'month' : days > 120 ? 'week' : 'day'; if (per === 'hour' && days > 14) per = 'day';
  const monday = d => midnight(addDays(d, -((d.getDay() + 6) % 7))), out = [], at = new Map(), add = (key, label, title) => { if (!at.has(key)) { const b = { label, title, list: [] }; at.set(key, b); out.push(b) } }, key = { hour: r => r.day + r.d.getHours(), day: r => r.day, week: r => dayKey(monday(r.d)), month: r => r.day.slice(0, 7), weekday: r => (r.d.getDay() + 6) % 7, clock: r => r.d.getHours() }[per];
  if (per === 'weekday') NAMES.forEach((n, i) => add(i, n, n)); else if (per === 'clock') for (let h = 0; h < 24; h++) add(h, hourText(h), hourText(h));
  else for (let i = 0; i < days; i++) { const d = addDays(first, i); if (per === 'hour') for (let h = 0; h < 24; h++) add(dayKey(d) + h, days > 1 && !h ? dateText(d) : hourText(h), `${dateText(d)}, ${hourText(h)}`); else if (per === 'day') add(dayKey(d), dateText(d), dateText(d, LONG_DAY)); else if (per === 'week') add(dayKey(monday(d)), dateText(monday(d)), 'Week of ' + dateText(monday(d))); else add(dayKey(d).slice(0, 7), dateText(d, { month: 'short' }), dateText(d, { month: 'long', year: 'numeric' })) }
  for (const r of list) at.get(key(r))?.list.push(r); return { per, steps: out };
}
/* Splits rows into named, coloured parts, biggest first. */
function parts(list, split, m) {
  if (!split || split === 'none') return [{ id: 'all', name: LABELS.measure[real(m)], color: COLORS[0], value: total(list, m), list }];
  if (split === 'type') return TYPES.map(([id, name, color]) => ({ id, name, color, value: sum(list, r => part(r, id, m)), list })).filter(x => x.value > 0);
  const by = new Map(); for (const r of list) { const k = KEY[split](r); by.has(k) ? by.get(k).push(r) : by.set(k, [r]) }
  return [...by].map(([id, l]) => ({ id, name: nameOf(split, id, l[0]), color: colors[split][id] ?? OTHER, value: total(l, m), list: l })).sort((a, b) => b.value - a.value);
}

/* ---------- Cards ---------- */
const MEASURE_TITLE = m => ({ cost: 'Cost', tokens: 'Tokens' })[real(m)] ?? LABELS.measure[real(m)];
function titleOf(c) {
  if (c.title) return c.title; if (c.kind !== 'chart') return c.kind === 'tiles' && c.size === 3 || c.kind === 'note' ? '' : LABELS.kind[c.kind];
  const { all, start } = pick(c), per = { weekday: 'day of the week', clock: 'hour of the day' }, over = c.shape === 'columns' || c.shape === 'line' ? steps([], c.per, start).per : '';
  return `${c.running ? 'Running ' + MEASURE_TITLE(c.measure).toLowerCase() : MEASURE_TITLE(c.measure)}${over ? ` ${per[over] ? 'by' : 'per'} ${per[over] ?? over}` : ''}${c.split && c.split !== 'none' && c.shape !== 'number' ? ` by ${LABELS.split[c.split].toLowerCase()}` : ''}${c.only ? ', ' + Object.entries(c.only).map(([k, v]) => v.map(x => nameOf(k, x)).join(' and ')).join(', ') : ''}`;
}
const legend = s => el('div', { className: 'legend' }, ...s.map(q => el('span', {}, swatch(q.color), q.name))), empty = () => el('p', { className: 'empty', textContent: 'Nothing in this period.' }), dl = (...p) => el('dl', {}, ...p.flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b })]));

const DRAW = {
  chart(box, c) {
    const { list, start } = pick(c), m = c.measure, f = v => show(v, m);
    if (c.shape === 'number') { const v = total(list, m); return box.append(el('p', { className: 'big', textContent: f(v) }), el('p', { className: 'sub', textContent: c.range && c.range !== 'page' ? LABELS.range[c.range] : LABELS.range[state.range] }), ...(c.target ? [meter(v / c.target), el('p', { className: 'sub', textContent: `${pct(v / c.target)} of ${f(c.target)}` })] : [])) }
    if (!list.length) return box.append(empty()); const p = parts(list, c.split, m), sumAll = c.split === 'type' ? sum(p, x => x.value) : total(list, m), most = opened.has(c.id) ? 100 : c.limit ?? (c.shape === 'table' ? 20 : 7);
    if (c.shape === 'bars') { const rest = p.slice(most); return ranked(box, p.slice(0, most).concat(rest.length ? [{ name: `${rest.length} more`, value: sum(rest, x => x.value), color: OTHER }] : []), f, real(m) === 'sessions' ? 0 : sumAll) }
    if (c.shape === 'table') {
      const wrap = el('div', { className: 'scroll' }), head = { name: LABELS.split[c.split], left: 1, show: r => [swatch(r.color), r.name] }, share = { name: 'Share', show: r => pct(r.value / (sumAll || 1)) }; box.append(wrap);
      return table(wrap, real(m) === 'uses' ? [head, { name: 'Uses', show: r => r.value.toLocaleString() }, share] : c.split === 'type' ? [head, { name: MEASURE_TITLE(m), show: r => f(r.value) }, share] : [head, { name: 'Answers', show: r => total(r.list, 'answers').toLocaleString() }, { name: 'Tokens', show: r => short(total(r.list, 'tokens')) }, { name: 'Written', show: r => short(total(r.list, 'output')) }, { name: 'Read from cache', show: r => short(total(r.list, 'read')) }, { name: 'Per million tokens', show: r => money(total(r.list, 'cost') / (total(r.list, 'tokens') || 1) * 1e6) }, { name: 'Cost', show: r => money(total(r.list, 'cost')) }, ...(['cost', 'tokens', 'answers', 'output', 'read'].includes(real(m)) ? [] : [{ name: MEASURE_TITLE(m), show: r => f(r.value) }]), ...(real(m) === 'sessions' ? [] : [share])], p.slice(0, most));
    }
    const { steps: st } = steps(list, c.per, start), named = new Set(p.filter(x => x.color !== OTHER || c.split === 'type' || c.split === 'none').map(x => x.id)); let series = p.filter(x => named.has(x.id)).map(({ id, name, color }) => ({ id, name, color })); if (p.length > series.length) series.push({ id: '…', name: 'Everything else', color: OTHER });
    if (c.limit && series.length > c.limit) { for (const x of series.splice(c.limit)) named.delete(x.id); series.push({ id: '…', name: 'Everything else', color: OTHER }) }
    const buckets = st.map(b => { const values = {}; for (const x of parts(b.list, c.split, m)) { const id = named.has(x.id) ? x.id : '…'; values[id] = (values[id] ?? 0) + x.value } return { ...b, values } });
    if (c.running) for (let i = 1; i < buckets.length; i++) for (const s of series) buckets[i].values[s.id] = (buckets[i].values[s.id] ?? 0) + (buckets[i - 1].values[s.id] ?? 0);
    const plot = el('div'); if (series.length > 1) box.append(legend(series)); box.append(plot);
    if (c.shape === 'line') lines(plot, buckets, series.map(s => ({ ...s, values: buckets.map(b => b.values[s.id] ?? 0) })), f, axis(m), c.target, c.size > 1 ? 300 : 220); else bars(plot, buckets, series, f, axis(m), c.target);
    if (c.size > 1) { const t = el('div', { className: 'tall' }), d = el('details', {}, el('summary', { textContent: 'Show as a table' }), t); d.addEventListener('toggle', () => { if (d.open && !t.firstChild) table(t, [{ name: LABELS.per[c.per] && c.per !== 'auto' ? LABELS.per[c.per] : 'When', left: 1, show: b => b.title }, ...series.map(s => ({ name: s.name, show: b => f(b.values[s.id] ?? 0) }))], buckets) }); box.append(d) }
  },
  tiles(box, c) {
    const { all, start, list } = pick(c), range = !c.range || c.range === 'page' ? state.range : c.range, now = Date.now() / 1000, back = range === 'all' ? 0 : range === 'month' ? secs(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1)) : secs(addDays(new Date(start * 1000), range === 'today' ? -1 : -Number(range)));
    const cost = total(list, 'cost'), was = back ? total(all.filter(r => r.t >= back && r.t < now - (start - back)), 'cost') : 0, change = back && all.length && all[0].t < back + DAY && was > .005 ? (cost - was) / was : null, days = new Set(list.map(r => r.day)).size, out = total(list, 'output'), input = sum(list, r => r.tokens - r.output), month = total(all.filter(r => r.t >= secs(monthStart())), 'cost'), track = monthTrack(month);
    const active = new Set(all.map(r => r.day)); let streak = 0; for (let d = active.has(dayKey(new Date())) ? new Date() : addDays(new Date(), -1); active.has(dayKey(d)); d = addDays(d, -1)) streak++;
    const T = { cost: [money(cost), change == null ? '' : `${change >= 0 ? '▲' : '▼'} ${pct(Math.abs(change))} vs the ${range === 'today' ? 'same time yesterday' : 'period before'}`], tokens: [short(total(list, 'tokens')), `${short(out)} written by Claude`], perday: [money(days ? cost / days : 0), `${days} active day${days === 1 ? '' : 's'}`], sessions: [total(list, 'sessions').toLocaleString(), `${total(list, 'answers').toLocaleString()} answers`], answers: [total(list, 'answers').toLocaleString(), ''], cache: [pct(input ? total(list, 'read') / input : 0), `saved ${money(Math.max(0, total(list, 'saved')))}`], saved: [money(Math.max(0, total(list, 'saved'))), ''], streak: [streak + (streak === 1 ? ' day' : ' days'), ''], output: [short(out), 'tokens'], thinking: [pct(out ? total(list, 'thinking') / out : 0), "of Claude's output"], searches: [total(list, 'searches').toLocaleString(), ''], month: [money(track), `${money(month)} so far`], budget: layout.budget ? [money(Math.max(0, layout.budget - month)), `of ${money(layout.budget)}`] : ['Not set', 'Set it in Page settings'] };
    box.append(el('div', { className: 'tiles' }, ...c.show.map(k => el('div', {}, el('b', { textContent: T[k][0] }), el('span', { textContent: LABELS.show[k] }), el('small', { textContent: T[k][1] })))));
  },
  // Claude counts subscription use in windows that start with your first message and last five hours.
  window(box) {
    const w = []; for (const r of rows) { if (r.est) continue; if (!w.length || r.t >= w.at(-1).start + 5 * HOUR) w.push({ start: r.t, cost: 0 }); w.at(-1).cost += r.cost }
    const now = Date.now() / 1000, cur = w.at(-1), live = cur && now < cur.start + 5 * HOUR, peak = w.reduce((a, b) => b.cost > a.cost ? b : a, { cost: 0 }), week = total(rows.filter(r => !r.est && r.t > now - 7 * DAY), 'cost'), hit = limits.at(-1), time = t => new Date(t * 1000).toLocaleTimeString([], { timeStyle: 'short' });
    const more = [['Your biggest window', `${money(peak.cost)}${peak.start ? ', ' + dateText(new Date(peak.start * 1000)) : ''}`], ['Last 7 days', money(week)], ['Last limit reached', hit ? `${{ seven_day: 'Weekly', five_hour: '5-hour' }[hit[1]] ?? hit[1].replaceAll('_', ' ')}, ${dateText(new Date(hit[0] * 1000))}` : 'None seen']];
    if (!live) return box.append(el('p', { className: 'big', textContent: 'Not started' }), el('p', { className: 'sub', textContent: 'A new window begins with your next message.' }), dl(...more));
    const rate = cur.cost / Math.max(.25, (now - cur.start) / HOUR), of = peak.cost ? cur.cost / peak.cost : 0;
    box.append(el('p', { className: 'big', textContent: money(cur.cost) }), el('p', { className: 'sub', textContent: `Started about ${time(cur.start)}, ends about ${time(cur.start + 5 * HOUR)}` }), meter(of), el('p', { className: 'sub', textContent: `${pct(of)} of your biggest window` }), dl(['Pace', `${money(rate)} per hour`], ['On track for', money(rate * 5)], ...more));
  },
  worth(box) {
    const all = rows.filter(picked), cost = total(all.filter(r => r.t >= secs(monthStart())), 'cost'), { plan, budget } = layout;
    box.append(el('p', { className: 'big', textContent: plan ? `${(cost / plan).toFixed(1)}× your plan` : money(cost) }), el('p', { className: 'sub', textContent: plan ? `${money(cost)} of usage this month for ${money(plan)}` : 'of usage this month at API prices. Add what you pay to compare.' }));
    if (budget) box.append(meter(cost / budget), el('p', { className: 'sub', textContent: `${pct(cost / budget)} of your ${money(budget)} budget` }));
    if (!plan) box.append(el('button', { textContent: 'Add what I pay', onclick: pageSettings }));
    box.append(dl(['Month on track for', money(monthTrack(cost))], ['Everything recorded', money(total(all, 'cost'))]));
  },
  month(box, c) {
    const all = pick(c).all, now = new Date(), run = back => { const y = new Date(now.getFullYear(), now.getMonth() - back, 1), n = new Date(y.getFullYear(), y.getMonth() + 1, 0).getDate(), days = Array.from({ length: n }, () => []); for (const r of all) if (r.d.getFullYear() === y.getFullYear() && r.d.getMonth() === y.getMonth()) days[r.d.getDate() - 1].push(r); const v = days.map(d => total(d, c.measure)); for (let i = 1; i < n; i++) v[i] += v[i - 1]; return [dateText(y, { month: 'long' }), back ? v : v.slice(0, now.getDate()), n] };
    const a = run(0), b = run(1), s = [{ name: a[0], color: COLORS[0], values: a[1] }], plot = el('div'); if (b[1].at(-1)) s.push({ name: b[0], color: OTHER, dash: '4 4', values: b[1] }); box.append(legend(s), plot);
    lines(plot, Array.from({ length: Math.max(a[2], b[2]) }, (_, i) => ({ label: i + 1, title: `Day ${i + 1}` })), s, v => show(v, c.measure), axis(c.measure));
  },
  hours(box, c) {
    const cells = Array.from({ length: 168 }, () => []); for (const r of pick(c).list) if (!r.est) cells[(r.d.getDay() + 6) % 7 * 24 + r.d.getHours()].push(r); const v = cells.map(x => total(x, c.measure)), max = Math.max(...v), w = Math.max(8, Math.min(34, Math.floor((box.clientWidth - 40) / 24) - 3)), g = el('div', { className: 'scroll' }); box.append(g);
    grid(g, { cols: 24, rows: 7, left: 40, size: [w, 24], xs: [0, 6, 12, 18].map(i => [i, hourText(i)]), ys: NAMES.map((n, i) => [i, n]), cells: v.map((x, i) => ({ x: i % 24, y: Math.floor(i / 24), fill: heat(x, max), title: `${NAMES[Math.floor(i / 24)]}, ${hourText(i % 24)}`, lines: [[MEASURE_TITLE(c.measure), show(x, c.measure)]] })) });
  },
  year(box, c) {
    const by = new Map(); for (const r of pick(c).all) by.has(r.day) ? by.get(r.day).push(r) : by.set(r.day, [r]); for (const [k, l] of by) by.set(k, total(l, c.measure));
    const max = Math.max(...by.values(), 0), end = midnight(), start = addDays(end, -364 - (end.getDay() + 6) % 7), cells = [], xs = [], g = el('div', { className: 'scroll' }); let last = -1; box.append(g);
    for (let i = 0, d = start; d <= end; d = addDays(start, ++i)) { const x = Math.floor(i / 7), v = by.get(dayKey(d)) ?? 0; if (d.getDate() <= 7 && i % 7 === 0 && d.getMonth() !== last) xs.push([x, dateText(d, { month: 'short' })]), last = d.getMonth(); cells.push({ x, y: i % 7, fill: heat(v, max), title: dateText(d, LONG_DAY), lines: [[MEASURE_TITLE(c.measure), v ? show(v, c.measure) : 'None']] }) }
    const w = Math.max(10, Math.min(22, (g.clientWidth - 40) / 54 - 3)); grid(g, { cols: 54, rows: 7, left: 40, size: [w, w], xs, ys: [[0, 'Mon'], [2, 'Wed'], [4, 'Fri']], cells });
  },
  facts(box, c) {
    const { list, start } = pick(c), cost = total(list, 'cost'), f = [], known = list.filter(r => !r.est);
    if (cost) {
      const d = group(list, r => r.day, SUMS.cost)[0]; f.push(`Your biggest day was ${dateText(new Date(d[0] + 'T12:00'), LONG_DAY)}, at ${money(d[1])}.`);
      const h = group(known, r => r.d.getHours(), SUMS.cost)[0]; if (h) f.push(`You use Claude most around ${hourText(h[0])}.`);
      const s = group(known, KEY.session, SUMS.cost); if (s.length > 10) f.push(`Your 5 most expensive sessions made up ${pct(sum(s.slice(0, 5), x => x[1]) / cost)} of the cost.`);
      const sub = total(known.filter(r => r.agent !== 'Main chat'), 'cost'); if (sub) f.push(`Helpers that Claude started on its own cost ${money(sub)} (${pct(sub / cost)}).`);
      const out = total(known, 'output'); if (out) f.push(`${pct(total(known, 'thinking') / out)} of what Claude wrote was thinking.`); const n = limits.filter(l => l[0] >= start).length; if (n) f.push(`You ran into a usage limit ${n === 1 ? 'once' : n + ' times'}.`);
    }
    box.append(el('ul', { className: 'facts' }, ...(f.length ? f : ['Nothing in this period.']).map(t => el('li', { textContent: t }))));
  },
  sessions(box, c) {
    const data = parts(pick(c).list.filter(r => !r.est), 'session', 'cost').map(({ list: s }) => ({ start: Math.min(...s.map(r => r.first)), end: Math.max(...s.map(r => r.last)), project: group(s, KEY.project, SUMS.cost)[0][0], models: group(s, r => nice(r.model), SUMS.cost).map(m => m[0]).join(', '), n: total(s, 'answers'), tokens: total(s, 'tokens'), cost: total(s, 'cost') }));
    const cols = [{ name: 'Started', left: 1, by: r => r.start, show: r => new Date(r.start * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) }, { name: 'Project', left: 1, by: r => r.project, show: r => r.project }, { name: 'Models', left: 1, by: r => r.models, show: r => r.models }, { name: 'From first to last', by: r => r.end - r.start, show: r => span(r.end - r.start) }, { name: 'Answers', by: r => r.n, show: r => r.n.toLocaleString() }, { name: 'Tokens', by: r => r.tokens, show: r => short(r.tokens) }, { name: 'Cost', by: r => r.cost, show: r => money(r.cost) }];
    const [i, dir] = sorts[c.id] ?? [6, -1], k = cols[i].by, most = c.limit ?? 12, wrap = el('div', { className: 'scroll' }); data.sort((a, b) => (k(a) > k(b) ? 1 : k(a) < k(b) ? -1 : 0) * dir); box.append(wrap);
    table(wrap, cols, opened.has(c.id) ? data : data.slice(0, most), [i, dir], n => { sorts[c.id] = [n, i === n ? -dir : cols[n].left ? 1 : -1]; drawCard(c) });
    if (!opened.has(c.id) && data.length > most) box.append(el('button', { className: 'more', textContent: `Show all ${data.length}`, onclick: () => { opened.add(c.id); drawCard(c) } }));
  },
  note(box, c) { box.append(el('p', { className: 'note', textContent: c.text })) },
};
const meter = v => { const i = el('i'); i.style.width = Math.max(0, Math.min(100, v * 100)) + '%'; return el('div', { className: 'meter' }, i) }, monthTrack = cost => { const m = monthStart(); return cost / ((Date.now() - m) / 864e5) * new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate() };

function drawCard(c) {
  const s = $('cards').querySelector(`[data-id="${c.id}"]`), title = titleOf(c), box = el('div'), i = layout.cards.indexOf(c); s.replaceChildren();
  if (editing) s.append(el('div', { className: 'tools' }, ...[['Earlier', () => change([{ do: 'move', id: c.id, at: i }], 'Moved a card'), i === 0], ['Later', () => change([{ do: 'move', id: c.id, at: i + 2 }], 'Moved a card'), i === layout.cards.length - 1], ['Narrower', () => change([{ do: 'change', id: c.id, set: { size: c.size - 1 } }], 'Resized a card'), c.size === 1], ['Wider', () => change([{ do: 'change', id: c.id, set: { size: c.size + 1 } }], 'Resized a card'), c.size === 3], ['Edit', () => cardForm(c)], ['Remove', () => change([{ do: 'remove', id: c.id }], `Removed ${title || LABELS.kind[c.kind]}`)]].map(([textContent, onclick, disabled = false]) => el('button', { textContent, onclick, disabled }))));
  if (title) {
    const head = el('div', { className: 'head' }, el('h2', { textContent: title + (c.range && c.range !== 'page' && c.shape !== 'number' ? `, ${rangeName(c.range)}` : '') })); s.append(head);
    if (c.kind === 'chart' && c.shape === 'columns' && c.size === 3 && ['page', 'cost', 'tokens'].includes(c.measure)) head.append(el('div', { className: 'seg', role: 'group', ariaLabel: 'Split by' }, ...['model', 'project', 'type', 'machine'].map(k => { const b = el('button', { textContent: LABELS.split[k].replace('Token type', 'Type'), onclick: () => { views[c.id] = k; drawCard(c); s.querySelector('.seg [aria-pressed=true]')?.focus() } }); b.setAttribute('aria-pressed', (views[c.id] ?? c.split) === k); return b })));
  }
  s.append(box); try { DRAW[c.kind](box, c.kind === 'chart' && views[c.id] ? { ...c, split: views[c.id] } : c) } catch (e) { console.error(e); box.replaceChildren(el('p', { className: 'empty', textContent: 'This card could not be drawn. Edit or remove it.' })) }
}
const views = {}; // a split picked on a card, for this visit only

function draw() {
  for (const k in OPTIONS) $(k).replaceChildren(...OPTIONS[k].map(([v, name]) => { const b = el('button', { textContent: name, onclick: () => { state[k] = v; opened.clear(); remember(); draw(); $(k).querySelector('[aria-pressed=true]').focus() } }); b.setAttribute('aria-pressed', state[k] === v); return b }));
  document.body.classList.toggle('editing', editing); $('editbar').hidden = !editing; $('customize').textContent = editing ? 'Done' : 'Customize'; $('customize').setAttribute('aria-pressed', editing); $('undo').disabled = !version;
  $('cards').replaceChildren(...layout.cards.map(c => { const s = el('section', { className: 'card', draggable: editing }); Object.assign(s.dataset, { id: c.id, kind: c.kind, size: c.size }); return s }));
  layout.cards.forEach(drawCard); if (!layout.cards.length) $('cards').append(el('p', { className: 'empty', textContent: 'No cards yet. Choose Customize, then Add a card.' }));
  const odd = [...new Set(rows.map(r => r.model))].filter(m => !PRICES[m]); $('notes').textContent = [rows.some(r => r.est) && 'Days marked "before detailed logs" use Claude\'s own daily totals: the token counts are exact, the costs are estimated.', odd.length && `No price is known for ${odd.join(', ')}, so a similar model's price is used.`, layout.hide.length && `Left out: ${layout.hide.join(', ')}.`].filter(Boolean).join(' ');
}

/* ---------- Loading and saving ---------- */
async function api(path, method, body) {
  const r = await fetch(path, { method, redirect: 'manual', body: body && JSON.stringify(body) }).catch(() => { throw Error('No connection. Try again.') });
  if (r.type === 'opaqueredirect' || r.status === 401) throw Error('Your login ran out. Refresh the page to log in again.');
  const j = await r.json().catch(() => ({})); if (r.status === 409) load(); if (!r.ok) throw Error(j.error ?? 'Something went wrong. Refresh and try again.'); return j;
}
async function load() {
  try { data = await api('/api/usage'); use(data.layout.id, data.layout.body); const u = new Date(Number(data.settings.updated) * 1000); $('status').textContent = data.settings.updated ? `Updated ${dateText(u)}, ${u.toLocaleTimeString([], { timeStyle: 'short' })}` : 'No usage sent yet' } catch (e) { $('status').textContent = e.message }
}
function use(id, body) { version = id; layout = body; prepare(); draw() }
let toastTimer; function toast(text, canUndo) { clearTimeout(toastTimer); $('toast').replaceChildren(text, ...(canUndo ? [el('button', { textContent: 'Undo', onclick: undo })] : [])); $('toast').hidden = false; toastTimer = setTimeout(() => $('toast').hidden = true, 7000) }
async function store(next, note) { const r = await api('/api/layout', 'PUT', { base: version, layout: next, note }); use(r.id, r.layout); toast(note, true) }
let saving = Promise.resolve(); const change = (actions, note) => saving = saving.then(() => store(apply(layout, actions), note)).catch(e => toast(e.message));
async function undo() { try { const r = await api('/api/undo', 'POST', {}); use(r.id, r.layout); toast('Undone') } catch (e) { toast(e.message) } }

/* ---------- Editing by hand ---------- */
const dialog = $('dialog'), choose = (name, options, value) => { const s = el('select', { name }, ...options.map(([v, t]) => new Option(t, v))); s.value = value; return s }, field = (label, input) => el('label', {}, label, input);
function openForm(title, body, save) {
  const error = el('p', { className: 'error', role: 'alert' }), form = el('form', {}, el('h2', { textContent: title }), body, error, el('div', { className: 'buttons' }, el('button', { className: 'primary', textContent: 'Save' }), el('button', { type: 'button', textContent: 'Cancel', onclick: () => dialog.close() })));
  form.onsubmit = async e => { e.preventDefault(); try { await save(form.elements); dialog.close() } catch (x) { error.textContent = x.message } }; dialog.replaceChildren(form); if (!dialog.open) dialog.showModal();
}
const FIELD_NAMES = { shape: 'Shown as', measure: 'Measure', split: 'Split by', per: 'Steps along the bottom', range: 'Period' };
function cardForm(card) {
  let c = structuredClone(card ?? { kind: 'chart', size: 1, shape: 'bars', measure: 'page', split: 'project' }); const body = el('div');
  const values = { model: rows, project: rows, machine: rows, tool: uses }, fill = () => {
    const f = FIELDS[c.kind], entries = k => Object.entries(LABELS[k]).filter(([v]) => k !== 'measure' || c.kind === 'chart' || v !== 'uses'), first = { measure: 'page', split: 'none', per: 'auto', range: 'page', shape: 'bars' };
    body.replaceChildren(field('Kind of card', choose('kind', Object.entries(LABELS.kind), c.kind)), field('Title (empty for an automatic one)', el('input', { name: 'title', maxLength: 60, value: c.title ?? '' })), field('Width', choose('size', Object.entries(LABELS.size), c.size)),
      ...Object.keys(FIELD_NAMES).filter(k => f.includes(k)).map(k => { const list = entries(k); if (k === 'range') list.sort((a, b) => (b[0] === 'page') - (a[0] === 'page')); return field(FIELD_NAMES[k], choose(k, list, c[k] ?? first[k])) }),
      ...(f.includes('only') ? Object.entries(values).filter(([k]) => k !== 'tool' || c.kind === 'chart').map(([k, from]) => { const now = c.only?.[k], ids = group(from, KEY[k], k === 'tool' ? SUMS.uses : SUMS.cost).map(x => x[0]); return field(`Only this ${LABELS.split[k].toLowerCase()}`, choose('only-' + k, [['', 'Any'], ...(now && !(now.length === 1 && ids.includes(now[0])) ? [[JSON.stringify(now), now.join(', ')]] : []), ...ids.map(id => [JSON.stringify([id]), nameOf(k, id)])], now ? JSON.stringify(now) : '')) }) : []),
      ...(f.includes('show') ? [el('fieldset', {}, el('legend', { textContent: 'Numbers to show' }), ...Object.entries(LABELS.show).map(([k, name]) => el('label', { className: 'check' }, el('input', { type: 'checkbox', name: 'show-' + k, checked: (c.show ?? ['cost', 'tokens']).includes(k) }), name)))] : []),
      ...(f.includes('limit') ? [field('Most rows (empty for automatic)', el('input', { name: 'limit', type: 'number', min: 1, max: 100, value: c.limit ?? '' }))] : []), ...(f.includes('target') ? [field('Target (empty for none)', el('input', { name: 'target', type: 'number', min: 0, step: 'any', value: c.target ?? '' }))] : []),
      ...(f.includes('running') ? [el('label', { className: 'check' }, el('input', { type: 'checkbox', name: 'running', checked: !!c.running }), 'Add up as it goes along')] : []), ...(f.includes('text') ? [field('Text', el('textarea', { name: 'text', rows: 5, maxLength: 2000, value: c.text ?? '' }))] : []));
    body.querySelector('[name=kind]').onchange = e => { c = { id: c.id, kind: e.target.value, size: c.size, ...(e.target.value === 'chart' ? { shape: 'bars', measure: 'page', split: 'project' } : {}) }; fill() };
  };
  fill(); openForm(card ? 'Edit card' : 'Add a card', body, async x => {
    const n = { ...(c.id && { id: c.id }), kind: c.kind, size: Number(x.size.value), title: x.title.value.trim() }, only = { ...c.only }; for (const k of Object.keys(FIELD_NAMES)) if (x[k]) n[k] = x[k].value;
    for (const k in values) if (x['only-' + k]) { if (x['only-' + k].value) only[k] = JSON.parse(x['only-' + k].value); else delete only[k] } if (FIELDS[c.kind].includes('only')) n.only = only;
    if (c.kind === 'tiles') { const on = Object.keys(LABELS.show).filter(k => x['show-' + k].checked), old = c.show ?? []; n.show = [...old.filter(k => on.includes(k)), ...on.filter(k => !old.includes(k))] } for (const k of ['limit', 'target', 'text']) if (x[k]?.value) n[k] = x[k].value; if (x.running?.checked) n.running = true;
    const next = structuredClone(layout), i = next.cards.findIndex(q => q.id === c.id); if (card && i >= 0) next.cards[i] = n; else next.cards.unshift(n); delete views[c.id]; await store(clean(next), card ? 'Edited a card' : 'Added a card');
  });
}
function pageSettings() {
  const names = group(data.rows, r => r[3], () => 1).map(x => x[0]).sort((a, b) => a.localeCompare(b)), num = (name, v) => el('input', { name, type: 'number', min: 0, step: 'any', value: v || '' });
  openForm('Page settings', el('div', {}, field('Title', el('input', { name: 'title', maxLength: 60, value: layout.title })), field('Accent colour', el('input', { name: 'accent', type: 'color', value: layout.accent })), field('What I pay a month, in dollars', num('plan', layout.plan)), field('Monthly budget at API prices, in dollars', num('budget', layout.budget)),
    el('fieldset', {}, el('legend', { textContent: 'Projects: untick to leave out, or type a new name. Two with the same name are joined.' }), ...names.map((p, i) => el('label', { className: 'check' }, el('input', { type: 'checkbox', name: 'keep-' + i, checked: !layout.hide.includes(p), ariaLabel: `Include ${p}` }), el('input', { name: 'name-' + i, maxLength: 60, placeholder: p, value: layout.names[p] ?? '', ariaLabel: `New name for ${p}` }))))),
    async x => { const renamed = {}; names.forEach((p, i) => { const v = x['name-' + i].value.trim(); if (v && v !== p) renamed[p] = v }); await store(clean({ ...layout, title: x.title.value, accent: x.accent.value, plan: Number(x.plan.value) || 0, budget: Number(x.budget.value) || 0, names: renamed, hide: names.filter((p, i) => !x['keep-' + i].checked) }), 'Changed the page settings') });
}
async function historyList() {
  try {
    const list = await api('/api/history'), item = (id, name, when) => el('li', {}, el('span', {}, name, el('small', { textContent: when })), id === version ? 'Now' : el('button', { textContent: 'Go back to this', onclick: async () => { try { const r = await api('/api/restore', 'POST', { id }); dialog.close(); use(r.id, r.layout); toast('Went back to that version', true) } catch (e) { toast(e.message) } } }));
    dialog.replaceChildren(el('h2', { textContent: 'History' }), el('ol', {}, ...list.map(v => item(v.id, v.note, new Date(v.at * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }))), item(0, 'The original dashboard', '')), el('div', { className: 'buttons' }, el('button', { textContent: 'Close', onclick: () => dialog.close() }))); dialog.showModal();
  } catch (e) { toast(e.message) }
}
{ let dragged; const card = e => e.target.closest?.('.card'), clear = () => document.querySelectorAll('.over').forEach(x => x.classList.remove('over'));
  $('cards').addEventListener('dragstart', e => { dragged = editing ? card(e)?.dataset.id : null; if (dragged) e.dataTransfer.setData('text/plain', dragged) });
  $('cards').addEventListener('dragover', e => { if (!dragged) return; e.preventDefault(); clear(); card(e)?.classList.add('over') }); $('cards').addEventListener('dragend', () => { dragged = null; clear() });
  $('cards').addEventListener('drop', e => { const to = card(e)?.dataset.id; if (!dragged) return; e.preventDefault(); if (to && to !== dragged) change([{ do: 'move', id: dragged, at: layout.cards.findIndex(c => c.id === to) + 1 }], 'Moved a card') }) }

/* ---------- The agent ---------- */
const talk = [], say = (text, me) => { const p = el('p', { className: me ? 'me' : '', textContent: text }); $('log').append(p); $('log').scrollTop = 1e9; return p };
/* Short facts the agent always gets. Anything else it asks for with a look, so numbers are worked out here and not by the model. */
function facts() {
  const names = k => group(k === 'tool' ? uses : rows, KEY[k], k === 'tool' ? SUMS.uses : SUMS.cost).slice(0, 40).map(x => x[0]), cost = range => money(total(pick({ range, measure: 'cost' }, false).list, 'cost'));
  return JSON.stringify({ now: new Date().toString().slice(0, 21), pagePeriod: state.range, pageMeasure: state.metric, firstDay: rows[0]?.day, cost: { today: cost('today'), last7days: cost('7'), last30days: cost('30'), thisMonth: cost('month'), everything: cost('all'), monthOnTrackFor: money(monthTrack(total(pick({ range: 'month', measure: 'cost' }, false).list, 'cost'))) }, limitsReached: limits.length, model: names('model'), family: names('family'), project: names('project'), machine: names('machine'), effort: names('effort'), agent: names('agent'), tool: names('tool') }).slice(0, 9900);
}
function look(q) {
  try {
    const c = clean({ ...layout, cards: [{ kind: 'chart', shape: 'line', measure: q.measure === 'page' ? 'cost' : q.measure ?? 'cost', split: q.split ?? 'none', range: q.range ?? 'all', ...(q.per && { per: q.per }), ...(q.only && { only: q.only }) }] }).cards[0], { list, start } = pick(c, false), f = v => show(v, c.measure), one = (l, n) => parts(l, c.split, c.measure).slice(0, n).map(p => c.split === 'none' ? f(p.value) : `${p.id}: ${f(p.value)}`).join(', ');
    return `${JSON.stringify(q)}\nTotal: ${f(total(list, c.measure))}\n` + (q.per ? steps(list, c.per, start).steps.filter(b => b.list.length).slice(-62).map(b => `${b.title}: ${one(b.list, 6)}`).join('\n') : c.split === 'none' ? '' : one(list, 30));
  } catch (e) { return `${JSON.stringify(q)}\nNot possible: ${e.message}` }
}
async function ask(text) {
  if (!layout) return; $('log').querySelectorAll('.try').forEach(b => b.remove()); say(text, true); talk.push({ role: 'user', content: text }); const wait = say('Working on it…'), send = $('say').querySelector('button'); send.disabled = true;
  try {
    for (let i = 0; ; i++) {
      const r = await api('/api/agent', 'POST', { messages: talk.slice(-14), facts: facts() });
      if (r.look) { if (i > 2) throw Error('That took too many steps. Try asking it another way.'); talk.push({ role: 'assistant', content: JSON.stringify({ look: r.look }) }, { role: 'user', content: 'RESULTS\n' + r.look.map(look).join('\n\n').slice(0, 7500) + '\n\nNow answer.' }); continue }
      if (r.layout) { for (const k in views) delete views[k]; use(r.id, r.layout); toast('Dashboard changed', true) } wait.textContent = r.reply; talk.push({ role: 'assistant', content: JSON.stringify({ reply: r.reply }) + (r.layout ? ' (changes saved)' : '') }); break;
    }
  } catch (e) { wait.textContent = e.message; wait.className = 'error'; while (talk.length && talk.at(-1).content !== text) talk.pop(); talk.pop() } finally { send.disabled = false; $('log').scrollTop = 1e9 }
}
$('open-agent').onclick = () => { $('agent').hidden = false; $('open-agent').hidden = true; if (!$('log').firstChild) $('log').append(...['Which project cost the most this week?', 'Put projects at the top and make it wide', 'Add a line chart of cost per day by effort'].map(t => el('button', { className: 'try', textContent: t, onclick: () => ask(t) }))); $('words').focus() };
const closeAgent = () => { $('agent').hidden = true; $('open-agent').hidden = false; $('open-agent').focus() }; $('close-agent').onclick = closeAgent; $('agent').onkeydown = e => e.key === 'Escape' && closeAgent();
$('say').onsubmit = e => { e.preventDefault(); const t = $('words').value.trim(); if (!t || $('say').querySelector('button').disabled) return; $('words').value = ''; ask(t) }; $('words').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('say').requestSubmit() } };

/* ---------- Buttons ---------- */
$('customize').onclick = () => { if (layout) { editing = !editing; draw() } }; $('add').onclick = () => cardForm(); $('settings').onclick = pageSettings; $('history').onclick = historyList; $('undo').onclick = undo;
$('csv').onclick = () => {
  const days = Object.values(Object.groupBy(pick({}).list, r => r.day)), quote = s => `"${s.replaceAll('"', '""')}"`;
  const text = ['day,models,new_input,output,cache_write,cache_read,total_tokens,cost_usd', ...days.reverse().map(d => [d[0].day, quote([...new Set(d.map(r => nice(r.model)))].join(', ')), ...['input', 'output', 'write', 'read', 'tokens'].map(m => total(d, m)), total(d, 'cost').toFixed(4)].join())].join('\n'), a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv' })), download: 'claude-usage.csv' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
for (const k of ['model', 'project', 'machine']) $('f-' + k).onchange = e => { state[k] = e.target.value; opened.clear(); draw() };
let wait, width = innerWidth; addEventListener('resize', () => { if (innerWidth === width) return; width = innerWidth; clearTimeout(wait); wait = setTimeout(() => layout && draw(), 150) });
const quiet = () => !document.hidden && !dialog.open && !editing; document.addEventListener('visibilitychange', () => quiet() && load()); setInterval(() => quiet() && load(), 300_000); load();
