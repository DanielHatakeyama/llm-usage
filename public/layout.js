/* What the dashboard can show, and the rules a layout must follow. Used by the page, the server and the agent.
   To offer something new: add it here, then teach app.js to draw it. The agent and the edit form pick it up by themselves. */
export const LABELS = {
  kind: { chart: 'Chart or table', tiles: 'Big numbers', window: 'Current 5-hour window', worth: "What it's worth", month: 'This month so far', hours: 'When you use it, by weekday and hour', year: 'Calendar of every day', facts: 'Worth knowing', sessions: 'Sessions', note: 'Note' },
  shape: { columns: 'Columns over time', line: 'Lines over time', bars: 'Ranked bars', table: 'Table', number: 'One number' },
  measure: { page: 'Cost or tokens, as picked at the top', cost: 'Cost', tokens: 'Tokens', input: 'New input', output: "Claude's output", thinking: 'Thinking', write: 'Saved to cache', read: 'Read from cache', saved: 'Money saved by cache', answers: 'Answers', sessions: 'Sessions', searches: 'Web searches', uses: 'Tool uses' },
  split: { none: 'Nothing', model: 'Model', family: 'Model family', project: 'Project', machine: 'Computer', effort: 'Effort', agent: 'Helper', session: 'Session', type: 'Token type', tool: 'Tool' },
  per: { auto: 'Automatic', hour: 'Hour', day: 'Day', week: 'Week', month: 'Month', weekday: 'Day of the week', clock: 'Hour of the day' },
  range: { page: 'As picked at the top', today: 'Today', 7: '7 days', 30: '30 days', 90: '90 days', month: 'This month', all: 'Everything' },
  size: { 1: 'Small', 2: 'Medium', 3: 'Full width' },
  show: { cost: 'Cost at API prices', tokens: 'Tokens', perday: 'Per active day', sessions: 'Sessions', answers: 'Answers', cache: 'Read from cache', saved: 'Saved by cache', streak: 'Current streak', output: "Claude's output", thinking: 'Thinking', searches: 'Web searches', month: 'Month on track for', budget: 'Budget left this month' },
};
export const FIELDS = { chart: ['shape', 'measure', 'split', 'per', 'range', 'only', 'limit', 'target', 'running'], tiles: ['show', 'range', 'only'], window: [], worth: [], month: ['measure', 'only'], hours: ['measure', 'range', 'only'], year: ['measure', 'only'], facts: ['range', 'only'], sessions: ['range', 'only', 'limit'], note: ['text'] };
export const ONLY = ['model', 'family', 'project', 'machine', 'effort', 'agent', 'tool'];
export const START = {
  title: 'Claude usage', accent: '#f6a86b', plan: 0, budget: 0, names: {}, hide: [], prices: {},
  cards: [
    { id: 'summary', kind: 'tiles', size: 3, show: ['cost', 'tokens', 'perday', 'sessions', 'cache', 'streak'] },
    { id: 'over-time', kind: 'chart', size: 3, shape: 'columns', measure: 'page', split: 'model' },
    { id: 'window', kind: 'window', size: 1 }, { id: 'worth', kind: 'worth', size: 1 }, { id: 'month', kind: 'month', size: 1 },
    { id: 'projects', kind: 'chart', size: 1, title: 'Projects', shape: 'bars', measure: 'page', split: 'project' },
    { id: 'types', kind: 'chart', size: 1, title: 'Where it goes', shape: 'bars', measure: 'page', split: 'type' },
    { id: 'tools', kind: 'chart', size: 1, title: 'Tools Claude used', shape: 'bars', measure: 'uses', split: 'tool' },
    { id: 'hours', kind: 'hours', size: 2 }, { id: 'facts', kind: 'facts', size: 1 }, { id: 'year', kind: 'year', size: 3 },
    { id: 'models', kind: 'chart', size: 3, title: 'Models', shape: 'table', split: 'model' }, { id: 'sessions', kind: 'sessions', size: 3 },
  ],
};

const fail = m => { throw Error(m) }, isObject = v => v && typeof v === 'object' && !Array.isArray(v);
const text = (v, max, name) => typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : fail(`${name} must be text of 1 to ${max} characters`);
const number = (v, max, name) => typeof v !== 'boolean' && v !== '' && v !== null && Number(v) >= 0 && Number(v) <= max ? Number(v) : fail(`${name} must be a number from 0 to ${max}`);
const choice = (v, list, name) => Object.hasOwn(list, v) ? v : fail(`${name} cannot be "${v}". Choose from: ${Object.keys(list).join(', ')}`);
const strings = (v, name) => (Array.isArray(v) ? v : [v]).slice(0, 50).map(x => typeof x === 'string' && x.length <= 120 ? x : fail(`${name} must be a list of names`));
const known = (o, keys, what) => { for (const k in o) if (!keys.includes(k)) fail(`${what} has no setting called "${k}". It has: ${keys.join(', ')}`) };

function cleanCard(c, used) {
  if (!isObject(c)) fail('A card must be an object');
  choice(c.kind, LABELS.kind, 'kind'); known(c, ['id', 'kind', 'title', 'size', ...FIELDS[c.kind]], `A ${c.kind} card`);
  let id = String(c.id || c.title || c.kind).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'card'; for (let n = 2, base = id; used.has(id); n++) id = `${base}-${n}`; used.add(id);
  const o = { id, kind: c.kind, size: Number(choice(String(c.size ?? 1), LABELS.size, 'size')) };
  if (c.title) o.title = text(c.title, 60, 'title');
  if (c.kind === 'chart') { o.shape = choice(c.shape ?? 'bars', LABELS.shape, 'shape'); o.measure = 'page'; o.split = 'none' }
  for (const k of ['measure', 'split', 'per']) if (c[k] != null) o[k] = choice(c[k], LABELS[k], k);
  if (c.range != null) o.range = choice(String(c.range), LABELS.range, 'range');
  if (c.limit != null) o.limit = Math.max(1, Math.min(100, Math.round(number(c.limit, 1e6, 'limit'))));
  if (c.target) o.target = number(c.target, 1e12, 'target');
  if (c.running) o.running = true;
  if (c.kind === 'tiles') { o.show = strings(c.show ?? ['cost'], 'show').map(k => choice(k, LABELS.show, 'show')); if (!o.show.length) fail('Pick at least one number to show') }
  if (c.kind === 'note') o.text = text(c.text, 2000, 'text');
  if (c.only != null && isObject(c.only)) { known(c.only, ONLY, 'only'); const only = {}; for (const k in c.only) { const v = c.only[k] == null ? [] : strings(c.only[k], `only.${k}`); if (v.length) only[k] = v } if (Object.keys(only).length) o.only = only } else if (c.only != null) fail('only must be an object such as {"project":["name"]}');
  if (o.kind === 'chart') {
    if (o.split === 'tool' || o.only?.tool) o.measure = 'uses';
    if (o.measure === 'uses' && ['session', 'type', 'effort', 'agent'].includes(o.split)) fail(`Tool uses cannot be split by ${o.split}`);
    if (o.measure === 'uses' && (o.only?.effort || o.only?.agent)) fail('Tool uses cannot be limited by effort or helper');
    if (o.split === 'type' && !['page', 'cost', 'tokens'].includes(o.measure)) fail('Only cost or tokens can be split by token type');
    if (o.split === 'none' && ['bars', 'table'].includes(o.shape)) fail('Ranked bars and tables need a split, such as model or project');
  } else if (o.measure === 'uses' || o.only?.tool) fail('Only charts can show tool uses');
  return o;
}
export function clean(l) {
  if (!isObject(l)) fail('The layout must be an object'); known(l, Object.keys(START), 'The page');
  const o = { title: text(l.title, 60, 'title'), accent: /^#[0-9a-f]{6}$/i.test(l.accent) ? l.accent : fail('accent must be a colour such as #f6a86b'), plan: number(l.plan, 1e5, 'plan'), budget: number(l.budget, 1e6, 'budget'), names: {}, hide: strings(l.hide ?? [], 'hide'), prices: {} };
  if (Object.keys(l.names ?? {}).length > 200 || Object.keys(l.prices ?? {}).length > 60) fail('Too many names or prices');
  for (const [k, v] of Object.entries(l.names ?? {})) o.names[text(k, 120, 'project')] = text(v, 60, 'new name');
  for (const [k, v] of Object.entries(l.prices ?? {})) o.prices[text(k, 60, 'model')] = Array.isArray(v) && v.length === 3 ? v.map(x => number(x, 1e4, 'price')) : fail('A price is three numbers: input, output, cache read, in dollars per million tokens');
  if (!Array.isArray(l.cards) || l.cards.length > 40) fail('There can be at most 40 cards');
  const used = new Set(); o.cards = l.cards.map(c => cleanCard(c, used)); return o;
}
const merge = (a, b) => { const o = { ...a }; for (const k in b) if (b[k] === null) delete o[k]; else o[k] = b[k]; return o };
/* Turns a list of changes into a new, checked layout. Nothing changes if any of them is wrong. */
export function apply(layout, actions) {
  let l = structuredClone(layout); const find = id => { const i = l.cards.findIndex(c => c.id === id); return i < 0 ? fail(`There is no card "${id}". Cards: ${l.cards.map(c => c.id).join(', ')}`) : i }, spot = at => Math.max(0, Math.min(l.cards.length, Math.round(Number(at) || 1) - 1));
  for (const a of actions) {
    if (!isObject(a)) fail('Each action must be an object');
    if (a.do === 'add') { if (!isObject(a.card)) fail('add needs a card'); const ids = new Set(l.cards.map(c => c.id)), c = cleanCard(a.card, ids); l.cards.splice(a.at == null ? l.cards.length : spot(a.at), 0, c) }
    else if (a.do === 'change') { const i = find(a.id); if (!isObject(a.set)) fail('change needs set'); const kept = a.set.kind && a.set.kind !== l.cards[i].kind ? { size: l.cards[i].size } : l.cards[i]; l.cards[i] = { ...merge(kept, a.set), id: a.id } }
    else if (a.do === 'remove') l.cards.splice(find(a.id), 1);
    else if (a.do === 'move') { const [c] = l.cards.splice(find(a.id), 1); l.cards.splice(spot(a.at), 0, c) }
    else if (a.do === 'settings') { if (!isObject(a.set) || 'cards' in a.set) fail('settings needs set, without cards'); known(a.set, Object.keys(START), 'The page'); for (const [k, v] of Object.entries(a.set)) l[k] = v === null ? START[k] : k === 'names' || k === 'prices' ? merge(l[k], v) : v }
    else if (a.do === 'reset') l = structuredClone(START);
    else fail(`There is no action "${a.do}"`);
  }
  return clean(l);
}
