import { claims } from './auth.js';
import { agent } from './agent.js';
import { START, clean } from '../public/layout.js';
import { price, usePrices } from '../public/prices.js';

const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const COLS = ['id', 'at', 'machine', 'session', 'project', 'model', 'agent', 'effort', 'fast', 'us', 'long', 'input', 'output', 'thinking', 'write5m', 'write1h', 'read', 'searches', 'tools', 'estimated'];
const INSERT = `INSERT OR IGNORE INTO calls (${COLS}) SELECT ${COLS.map((_, i) => `value ->> ${i}`)} FROM json_each(?1, '$.calls')`;
const GROUP = 'at / 3600, machine, session, project, model, agent, effort, fast, us, long, estimated';

// The live layout, and adding a new version of it. A version based on an old one is refused, so nobody's change is lost.
async function live(db) { const r = await db.prepare('SELECT id, parent, body FROM layouts ORDER BY id DESC LIMIT 1').first(); return r ? { ...r, body: JSON.parse(r.body) } : { id: 0, parent: 0, body: START } }
async function save(db, base, parent, note, body) {
  const [r] = await db.batch([
    db.prepare('INSERT INTO layouts (id, parent, at, note, body) SELECT ?1 + 1, ?2, unixepoch(), ?3, ?4 WHERE (SELECT coalesce(max(id), 0) FROM layouts) = ?1').bind(base, parent, note.slice(0, 200), JSON.stringify(body)),
    db.prepare('DELETE FROM layouts WHERE id <= ? - 300').bind(base),
  ]);
  return r.meta.changes ? json({ id: base + 1, layout: body, note }) : json({ error: 'The dashboard was changed somewhere else. It has been reloaded, so please try again.' }, 409);
}
async function version(db, id) { if (id === 0) return { parent: 0, body: START }; const r = await db.prepare('SELECT parent, body FROM layouts WHERE id = ?').bind(id).first(); return r && { ...r, body: JSON.parse(r.body) } }
async function undo(db, now, note = 'Undid the last change') {
  const back = now.id && await version(db, now.parent); if (!back) return json({ error: 'There is nothing to undo.' }, 400);
  return save(db, now.id, back.parent, note, back.body);
}

// Totals for each finished day from a date on. A day runs from 5 AM to 5 AM in Phoenix, 12 hours behind UTC in all.
async function days(db, since) {
  usePrices((await live(db)).body.prices); const by = {}, day = "date(at - 43200, 'unixepoch')";
  const { results } = await db.prepare(`SELECT ${day} AS day, model, fast, us, long, max(estimated) AS est, sum(1 - estimated) AS n, sum(input) AS input, sum(output) AS output, sum(write5m) AS write5m, sum(write1h) AS write1h, sum(read) AS read, sum(searches) AS searches FROM calls WHERE at >= unixepoch(?1) + 43200 AND ${day} < date(unixepoch() - 43200, 'unixepoch') GROUP BY 1, 2, 3, 4, 5`).bind(since).all();
  for (const r of results) { const d = by[r.day] ??= { day: r.day, cost: 0, tokens: 0, answers: 0, estimated: false }; d.cost += price(r).cost; d.tokens += r.input + r.output + r.write5m + r.write1h + r.read; d.answers += r.n; d.estimated ||= !!r.est }
  return Object.values(by);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), db = env.DB, route = `${req.method} ${url.pathname}`;

    // The uploader has its own key, which can only add usage and read totals for each day.
    if (url.pathname === '/api/ingest') {
      if ((await claims(req, env, env.UPLOAD_AUD))?.common_name !== env.UPLOAD_ID) return json({ error: 'Not allowed' }, 401);
      const since = url.searchParams.get('days');
      if (req.method === 'GET' && /^\d{4}-\d\d-\d\d$/.test(since)) return json(await days(db, since));
      if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
      const text = await req.text(); // the database reads the JSON itself
      const [calls] = await db.batch([
        db.prepare(INSERT).bind(text),
        db.prepare("INSERT OR IGNORE INTO limits (at, kind, machine) SELECT value ->> 0, value ->> 1, value ->> 2 FROM json_each(?1, '$.limits')").bind(text),
        db.prepare("INSERT INTO settings VALUES ('updated', ?1) ON CONFLICT DO UPDATE SET value = ?1").bind(String(Math.floor(Date.now() / 1000))),
      ]);
      return json({ added: calls.meta.changes });
    }

    if (!(await claims(req, env, env.ACCESS_AUD))?.email) return json({ error: 'Log in first' }, 401);
    if (route === 'GET /api/usage') {
      const since = Number(url.searchParams.get('since')) || 0;
      const [rows, tools, limits, settings, layout] = await Promise.all([
        db.prepare(`SELECT at / 3600, machine, session, project, model, agent, effort, fast, us, long, estimated, count(*), sum(input), sum(output), sum(thinking), sum(write5m), sum(write1h), sum(read), sum(searches), min(at), max(at) FROM calls WHERE at >= ? GROUP BY ${GROUP}`).bind(since).raw(),
        db.prepare('SELECT at / 3600, machine, project, model, key, sum(value) FROM calls, json_each(tools) WHERE at >= ? AND tools IS NOT NULL GROUP BY 1, 2, 3, 4, 5').bind(since).raw(),
        db.prepare('SELECT at, kind, machine FROM limits WHERE at >= ? ORDER BY at').bind(since).raw(),
        db.prepare('SELECT key, value FROM settings').raw(),
        live(db),
      ]);
      return json({ rows, tools, limits, settings: Object.fromEntries(settings), layout: { id: layout.id, body: layout.body } });
    }
    if (req.method !== 'GET' && url.pathname.startsWith('/api/')) {
      if (req.headers.get('Origin') !== url.origin) return json({ error: 'Not allowed' }, 403);
      const text = await req.text(); let body; if (text.length > 100_000) return json({ error: 'That is too long' }, 413);
      try { body = JSON.parse(text) } catch { return json({ error: 'That is not valid' }, 400) }
      const now = await live(db);
      if (route === 'PUT /api/layout') {
        let next; try { next = clean(body.layout) } catch (e) { return json({ error: e.message }, 400) }
        return save(db, Number(body.base), now.id, String(body.note || 'Changed by hand'), next);
      }
      if (route === 'POST /api/undo') return undo(db, now);
      if (route === 'POST /api/restore') { const old = await version(db, Number(body.id)); return old ? save(db, now.id, now.id, 'Went back to an earlier version', old.body) : json({ error: 'That version is gone' }, 404) }
      if (route === 'POST /api/agent') {
        const messages = (Array.isArray(body.messages) ? body.messages : []).slice(-14).map(m => ({ role: m?.role === 'assistant' ? 'assistant' : 'user', content: String(m?.content ?? '').slice(0, 8000) }));
        if (!messages.length) return json({ error: 'Say what you would like' }, 400);
        let a; try { a = await agent(env, now.body, messages, String(body.facts ?? '').slice(0, 10_000)) } catch (e) {
          console.error(e); return json({ error: /neurons|allocation|429/i.test(e.message) ? "Today's free allowance for the agent is used up. It resets at midnight UTC. You can still use Customize." : 'The agent did not answer. Try again.' }, 503);
        }
        if (a.undo) { const r = await undo(db, now); return r.ok ? json({ ...await r.json(), reply: a.reply }) : r }
        if (!a.layout) return json(a);
        const saved = await save(db, now.id, now.id, a.reply, a.layout); return saved.ok ? json({ ...await saved.json(), reply: a.reply }) : saved;
      }
    }
    if (route === 'GET /api/history') return json((await db.prepare('SELECT id, at, note FROM layouts ORDER BY id DESC LIMIT 50').all()).results);
    if (url.pathname.startsWith('/api/')) return json({ error: 'Not found' }, 404);
    const page = await env.ASSETS.fetch(req), res = new Response(page.body, page);
    res.headers.set('Cache-Control', 'private, no-cache');
    res.headers.set('Content-Security-Policy', "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'");
    return res;
  },
};
