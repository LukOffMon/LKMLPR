// Claude Code usage, read only from the local logs Claude Code keeps in ~/.claude/projects/**/*.jsonl.
// Nothing is sent anywhere and no credentials are touched: each assistant reply in those logs carries its own
// token counts, model and time, and that is all this reads. (Idea from Norbanner's "Claude Code usage" widget.)
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { fmtTokens } = require('./renderer/core.js');

const KEEP_MS = 8 * 24 * 3600 * 1000; // a week of history is plenty for "today", "5 h" and the 7-day bars
const MAX_FILES = 2000;
const CHUNK = 1 << 19, MARK = Buffer.from('"usage"');

// One usage entry per assistant reply, or null. Claude Code writes a reply once per content block with the
// same message id and usage, so the key lets the caller count each reply once.
function parseLine(line) {
  if (!line || line.indexOf('"usage"') < 0) return null;
  let o; try { o = JSON.parse(line); } catch { return null; }
  const m = o && o.message;
  const u = m && typeof m === 'object' ? m.usage : null;
  if (!u || typeof u !== 'object') return null;
  const t = Date.parse(o.timestamp);
  if (!isFinite(t)) return null;
  const n = (v) => (typeof v === 'number' && isFinite(v) && v > 0 ? v : 0);
  return {
    key: `${m.id || ''}:${o.requestId || o.uuid || t}`,
    t,
    model: typeof m.model === 'string' ? m.model : '',
    input: n(u.input_tokens),
    output: n(u.output_tokens),
    cacheWrite: n(u.cache_creation_input_tokens),
    cacheRead: n(u.cache_read_input_tokens),
  };
}

const total = (e) => e.input + e.output + e.cacheWrite; // cache reads are cheap and huge: shown apart

// Friendly model name: "claude-opus-5-5" -> "Opus 5.5"
function modelName(id) {
  const m = String(id || '').match(/(opus|sonnet|haiku|fable)-(\d+)(?:-(\d+))?/i);
  if (!m) return id || 'Otro';
  return `${m[1][0].toUpperCase()}${m[1].slice(1).toLowerCase()} ${m[2]}${m[3] ? '.' + m[3] : ''}`;
}

function summarize(entries, now = Date.now()) {
  const d = new Date(now); d.setHours(0, 0, 0, 0);
  const dayStart = d.getTime();
  const fiveH = now - 5 * 3600 * 1000;
  const days = [];
  for (let i = 6; i >= 0; i--) { const s = new Date(dayStart); s.setDate(s.getDate() - i); days.push({ start: s.getTime(), tokens: 0 }); }
  const out = { today: 0, todayCacheRead: 0, todayReplies: 0, last5h: 0, last5hReplies: 0, models: [], days: [], lastAt: 0 };
  const byModel = new Map();
  for (const e of entries) {
    if (e.t > now) continue;
    const tok = total(e);
    if (e.t > out.lastAt) out.lastAt = e.t;
    if (e.t >= dayStart) {
      out.today += tok; out.todayCacheRead += e.cacheRead; out.todayReplies++;
      const k = modelName(e.model); byModel.set(k, (byModel.get(k) || 0) + tok);
    }
    if (e.t >= fiveH) { out.last5h += tok; out.last5hReplies++; }
    for (let i = days.length - 1; i >= 0; i--) if (e.t >= days[i].start) { days[i].tokens += tok; break; }
  }
  out.models = [...byModel.entries()].map(([name, tokens]) => ({ name, tokens })).sort((a, b) => b.tokens - a.tokens);
  out.days = days.map((x) => x.tokens);
  return out;
}

// Reads the logs incrementally: a file that only grew is read from where the last pass stopped.
function createClaudeUsage(root = path.join(os.homedir(), '.claude', 'projects')) {
  const files = new Map(); // path -> { size, mtime, entries[] }
  let busy = null, last = null, lastAt = 0;

  function listFiles() {
    const out = [];
    const walk = (dir, depth) => {
      let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const d of ents) {
        if (out.length >= MAX_FILES) return;
        const p = path.join(dir, d.name);
        if (d.isDirectory() && depth < 3) walk(p, depth + 1);
        else if (d.isFile() && d.name.endsWith('.jsonl')) out.push(p);
      }
    };
    walk(root, 0);
    return out;
  }

  async function readFile(p, cutoff) {
    let st; try { st = await fs.promises.stat(p); } catch { files.delete(p); return; }
    if (st.mtimeMs < cutoff) { files.delete(p); return; }
    const prev = files.get(p);
    if (prev && prev.size === st.size && prev.mtime === st.mtimeMs) return;
    const from = prev && st.size > prev.size ? prev.size : 0;
    const rec = from ? prev : { size: 0, mtime: 0, entries: [], tail: Buffer.alloc(0) };
    // In pieces, and only lines with usage become text: these logs reach 60 MB, and reading one whole froze the process that follows the mouse
    let tail = from ? rec.tail : Buffer.alloc(0), at = from;
    const fresh = [];
    try {
      const fh = await fs.promises.open(p, 'r');
      try {
        const buf = Buffer.alloc(Math.min(CHUNK, st.size - from));
        while (at < st.size) {
          const { bytesRead } = await fh.read(buf, 0, Math.min(buf.length, st.size - at), at);
          if (!bytesRead) break;
          at += bytesRead;
          const b = Buffer.concat([tail, buf.subarray(0, bytesRead)]);
          let start = 0, mark = b.indexOf(MARK);
          for (let end = b.indexOf(10); end >= 0; end = b.indexOf(10, start)) {
            if (mark >= 0 && mark < end) { const e = parseLine(b.toString('utf8', start, end)); if (e) fresh.push(e); mark = b.indexOf(MARK, end); }
            start = end + 1;
          }
          tail = b.subarray(start); // a line still being written
          await new Promise(setImmediate);
        }
      } finally { await fh.close(); }
    } catch { return; }
    rec.tail = Buffer.from(tail); rec.entries = rec.entries.concat(fresh);
    rec.entries = rec.entries.filter((e) => e.t >= cutoff);
    rec.size = at; rec.mtime = st.mtimeMs;
    files.set(p, rec);
  }

  async function refresh(now = Date.now()) {
    const cutoff = now - KEEP_MS;
    const list = listFiles();
    const seen = new Set(list);
    for (const p of [...files.keys()]) if (!seen.has(p)) files.delete(p);
    for (const p of list) await readFile(p, cutoff);
    const uniq = new Map();
    for (const f of files.values()) for (const e of f.entries) uniq.set(e.key, e);
    last = { ...summarize(uniq.values(), now), available: list.length > 0 };
    lastAt = now;
    return last;
  }

  return {
    // At most one scan a minute; callers in between get the last result.
    async get(maxAgeMs = 60000) {
      if (last && Date.now() - lastAt < maxAgeMs) return last;
      if (!busy) busy = refresh().finally(() => { busy = null; });
      return busy;
    },
    refresh,
  };
}

module.exports = { createClaudeUsage, parseLine, summarize, modelName, fmtTokens };
