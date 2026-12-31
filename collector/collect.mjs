#!/usr/bin/env node
// Reads Claude Code's own logs and sends the token counts to the dashboard. Never sends prompts, answers or file contents.
//   collect.mjs             this computer, plus any in config.json "remotes"
//   collect.mjs --dry       show what would be sent
//   collect.mjs --to URL    send everything to a test copy, without remembering that it was sent
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const HOME = os.homedir(), DIR = path.join(HOME, '.config/claude-usage'), CACHE = path.join(HOME, '.cache/claude-usage'), dry = process.argv.includes('--dry'), test = process.argv[process.argv.indexOf('--to') + 1 || 1e9];
const read = (f, or) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return or } };
const config = read(path.join(DIR, 'config.json'), {}), stateFile = path.join(DIR, 'state.json'), state = dry || test ? {} : read(stateFile, {});
const secs = t => Math.floor(Date.parse(t) / 1000), FRESH = 300; // leave the last 5 minutes: one answer can be written to the log over several minutes

function project(cwd = '', home) {
  const p = cwd.startsWith(home) ? cwd.slice(home.length + 1).split('/') : [cwd];
  if (!p[0]) return 'home folder';
  if (p[0] === 'code' && p[1]) return p[1];
  if (p[0] === '.config' && p[1]?.startsWith('home-manager')) return 'home-manager';
  return p.length > 1 && (p[0].startsWith('.') || p[0] === 'Downloads') ? p.slice(0, 2).join('/') : p[0];
}
function* logs(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const f = path.join(dir, e.name); if (e.isDirectory()) yield* logs(f); else if (f.endsWith('.jsonl')) yield f }
}
// Lines added since last time, one at a time, without loading a huge log at once.
function* lines(file, from) {
  const fd = fs.openSync(file, 'r'), buf = Buffer.alloc(1 << 22); let rest = Buffer.alloc(0), pos = from, n;
  try {
    while ((n = fs.readSync(fd, buf, 0, buf.length, pos + rest.length))) {
      let data = Buffer.concat([rest, buf.subarray(0, n)]), i, at = 0;
      while ((i = data.indexOf(10, at)) >= 0) { const start = pos + at; yield [data.subarray(at, i), start, pos + i + 1]; at = i + 1 }
      pos += at; rest = Buffer.from(data.subarray(at));
    }
  } finally { fs.closeSync(fd) }
}
function scan(root, machine, home, calls, limits, next) {
  if (!fs.existsSync(root)) return;
  const files = [...logs(root)].map(f => [f, fs.statSync(f)]).sort((a, b) => a[1].mtimeMs - b[1].mtimeMs), stop = Date.now() / 1000 - FRESH;
  for (const [file, { size }] of files) {
    const key = machine + ':' + path.relative(root, file); let done = Math.min(state[key] ?? 0, size);
    if (state[key] > size) done = 0; // the log was replaced
    if (done < size) for (const [raw, , end] of lines(file, done)) {
      if (raw.includes('"type":"assistant"')) {
        let j; try { j = JSON.parse(raw) } catch { done = end; continue }
        const m = j.message, u = m?.usage, at = secs(j.timestamp);
        if (at > stop) break;
        if (j.type === 'assistant' && j.quotaLimits?.status === 'rejected') limits.set(at, [at, String(j.quotaLimits.rateLimitType || 'limit'), machine]);
        if (j.type === 'assistant' && u && m.id && m.model !== '<synthetic>') {
          let c = calls.get(m.id);
          if (!c) {
            const w = u.cache_creation ?? {}, w1 = w.ephemeral_1h_input_tokens ?? 0, wAll = u.cache_creation_input_tokens ?? 0, r = u.cache_read_input_tokens ?? 0, input = u.input_tokens ?? 0;
            calls.set(m.id, c = { tools: {}, row: [m.id, at, machine, (j.sessionId || '').slice(0, 8), project(j.cwd, home), m.model.replace(/-\d{8}$/, ''), j.attributionAgent || (j.isSidechain ? 'subagent' : ''), j.effort || '', +(u.speed === 'fast'), +(u.inference_geo === 'us'),
              +(input + wAll + r > 100_000), input, u.output_tokens ?? 0, u.output_tokens_details?.thinking_tokens ?? 0, wAll - w1, w1, r, u.server_tool_use?.web_search_requests ?? 0] });
          }
          for (const b of m.content ?? []) if (b.type === 'tool_use') { const n = b.name.startsWith('mcp__') ? 'Connectors' : b.name; c.tools[n] = (c.tools[n] ?? 0) + 1 }
        }
      }
      done = end;
    }
    next[key] = done;
  }
}
// Claude keeps daily totals after deleting old logs. The totals are exact; the split between input, output and cache is averaged per model.
function older(machine, before, calls) {
  const s = read(path.join(HOME, '.claude/stats-cache.json'), {});
  for (const { date, tokensByModel } of s.dailyModelTokens ?? []) {
    const at = secs(date + 'T12:00:00'); if (at >= before) continue;
    for (const [model, total] of Object.entries(tokensByModel)) {
      const u = s.modelUsage?.[model]; if (!u) continue;
      const f = total / (u.inputTokens + u.outputTokens + u.cacheReadInputTokens + u.cacheCreationInputTokens), n = x => Math.round(x * f), id = `day:${date}:${model}`;
      calls.set(id, { tools: {}, row: [id, at, machine, '', 'before detailed logs', model.replace(/-\d{8}$/, ''), '', '', 0, 0, 0, n(u.inputTokens), n(u.outputTokens), 0, n(u.cacheCreationInputTokens), 0, n(u.cacheReadInputTokens), 0], estimated: 1 });
    }
  }
}

const calls = new Map(), limits = new Map(), next = {}, me = config.machine || os.hostname();
scan(path.join(HOME, '.claude/projects'), me, HOME, calls, limits, next);
if (!state.older) { let first = Infinity; for (const c of calls.values()) first = Math.min(first, c.row[1]); older(me, first, calls); next.older = 1 } else next.older = 1;
for (const { name, host, home } of config.remotes ?? []) {
  // Only logs changed since the last good visit (an hour is added to be safe), however long ago that was.
  const to = path.join(CACHE, name, '/'), last = 'visited ' + name, since = Math.max(0, (state[last] ?? 0) - 3600), now = Math.floor(Date.now() / 1000);
  try {
    fs.mkdirSync(to, { recursive: true, mode: 0o700 });
    // tar keeps this working where rsync is not installed
    execFileSync('sh', ['-c', 'ssh -o BatchMode=yes -o ConnectTimeout=8 "$1" "cd ~/.claude/projects && find . -name \'*.jsonl\' -newermt @$3 -print0 | tar --null -T - -cf -" | tar -xf - -C "$2"', 'sh', host, to, String(since)], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 60_000 });
    scan(to, name, home, calls, limits, next); next[last] = now;
  } catch { console.error(`${name} could not be reached; it will be caught up next time`); for (const k in state) if (k.startsWith(name + ':') || k === last) next[k] = state[k] }
}

const rows = [...calls.values()].map(c => [...c.row, Object.keys(c.tools).length ? JSON.stringify(c.tools) : null, c.estimated ?? 0]);
if (dry) { const by = {}; for (const r of rows) { const b = by[r[2] + ' ' + r[5]] ??= { answers: 0, tokens: 0 }; b.answers++; b.tokens += r[11] + r[12] + r[14] + r[15] + r[16] } console.table(by); console.log(rows[0], [...limits.values()]); process.exit() }
const key = read(path.join(DIR, 'key.json')), all = [...limits.values()]; let added = 0;
for (let i = 0; i === 0 || i < rows.length; i += 1000) {
  const r = await fetch(test || 'https://usage.danielhatakeyama.com/api/ingest', { method: 'POST', redirect: 'manual', headers: { ...(test ? {} : { 'CF-Access-Client-Id': key.id, 'CF-Access-Client-Secret': key.secret }) }, body: JSON.stringify({ calls: rows.slice(i, i + 1000), limits: i ? [] : all }) });
  if (!r.ok) { console.error('Upload failed:', r.status, (await r.text()).slice(0, 200)); process.exit(1) }
  added += (await r.json()).added;
}
if (!test) { fs.writeFileSync(stateFile + '.new', JSON.stringify(next), { mode: 0o600 }); fs.renameSync(stateFile + '.new', stateFile) }
console.log(`${added} new answers sent`);
