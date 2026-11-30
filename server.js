#!/usr/bin/env node
'use strict';
// Agentscope: see what your Claude Code agent is doing, live.
// Zero dependencies. Reads ~/.claude/projects/**/*.jsonl, serves a local web UI.

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile } = require('child_process');
const { Builder, stripSystemTags } = require('./lib/parse');

const args = process.argv.slice(2);
const argVal = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const PORT = Number(argVal('--port', process.env.PORT || 4317));
const CLAUDE_DIR = argVal('--claude-dir', process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'));
const PROJECTS = path.join(CLAUDE_DIR, 'projects');
const PUBLIC = path.join(__dirname, 'public');
const NO_OPEN = args.includes('--no-open');

// ---------- session discovery ----------

function listSessionFiles() {
  const out = [];
  let dirs = [];
  try { dirs = fs.readdirSync(PROJECTS, { withFileTypes: true }); } catch { return out; }
  for (const d of dirs) {
    if (!d.isDirectory()) continue;
    const dir = path.join(PROJECTS, d.name);
    let files = [];
    try { files = fs.readdirSync(dir); } catch { continue; }
    for (const f of files) {
      if (!f.endsWith('.jsonl')) continue;
      const full = path.join(dir, f);
      let st;
      try { st = fs.statSync(full); } catch { continue; }
      out.push({ id: f.slice(0, -6), file: full, projectDir: d.name, mtimeMs: st.mtimeMs, size: st.size });
    }
  }
  out.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return out;
}

// Cheap metadata for the sidebar: read head + tail of the file, cached by size.
const metaCache = new Map();
function readSlice(file, start, len) {
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(len);
    const n = fs.readSync(fd, buf, 0, len, start);
    return buf.slice(0, n).toString('utf8');
  } finally { fs.closeSync(fd); }
}
function sessionMeta(s) {
  const c = metaCache.get(s.file);
  if (c && c.size === s.size) return c.meta;
  const meta = { title: null, cwd: null, lastPrompt: null, firstPrompt: null };
  try {
    const head = readSlice(s.file, 0, Math.min(s.size, 128 * 1024));
    const tailStart = Math.max(0, s.size - 256 * 1024);
    const tail = tailStart > 0 ? readSlice(s.file, tailStart, s.size - tailStart) : head;
    const scan = (txt, fromEnd) => {
      const lines = txt.split('\n');
      if (fromEnd) lines.reverse();
      for (const l of lines) {
        if (!l.includes('"type"')) continue;
        let o; try { o = JSON.parse(l); } catch { continue; }
        if (!meta.cwd && o.cwd) meta.cwd = o.cwd;
        if (o.type === 'custom-title' && o.customTitle && (fromEnd ? !meta.title : true)) meta.title = o.customTitle;
        else if (o.type === 'agent-name' && o.agentName && !meta.title) meta.title = o.agentName;
        else if (o.type === 'summary' && o.summary && !meta.title) meta.title = o.summary;
        else if (o.type === 'last-prompt' && o.lastPrompt && !meta.lastPrompt) meta.lastPrompt = o.lastPrompt;
        else if (!fromEnd && o.type === 'user' && !meta.firstPrompt && !o.isMeta) {
          const c = o.message && o.message.content;
          const t = typeof c === 'string' ? c : Array.isArray(c) ? c.filter(b => b && b.type === 'text').map(b => b.text).join('\n') : '';
          const clean = stripSystemTags(t);
          if (clean && !/^This session is being continued/.test(clean)) meta.firstPrompt = clean;
        }
      }
    };
    scan(tail, true);
    scan(head, false);
  } catch {}
  metaCache.set(s.file, { size: s.size, meta });
  return meta;
}

function prettyProject(dirName, cwd) {
  if (cwd) return cwd.split(/[\\/]/).filter(Boolean).pop();
  const parts = dirName.split('-').filter(Boolean);
  return parts[parts.length - 1] || dirName;
}

function apiSessions() {
  const now = Date.now();
  return listSessionFiles().slice(0, 60).map(s => {
    const m = sessionMeta(s);
    const active = now - s.mtimeMs < 90 * 1000;
    const tracked = tracked_.get(s.id);
    let status = active ? 'working' : 'idle';
    if (tracked) status = tracked.main.builder.status(s.mtimeMs);
    const oneLine = x => (x ? String(x).replace(/\s+/g, ' ').trim().slice(0, 140) : null);
    return {
      id: s.id,
      title: oneLine(m.title || m.firstPrompt) || 'Untitled session',
      project: prettyProject(s.projectDir, m.cwd),
      cwd: m.cwd,
      updatedAt: new Date(s.mtimeMs).toISOString(),
      active,
      status,
      lastPrompt: oneLine(m.lastPrompt),
    };
  });
}

// ---------- incremental tracking of one session ----------

class Tail {
  constructor(file) { this.file = file; this.offset = 0; this.partial = ''; this.builder = new Builder(); this.mtimeMs = 0; }
  // returns true if new data was consumed
  poll() {
    let st;
    try { st = fs.statSync(this.file); } catch { return false; }
    this.mtimeMs = st.mtimeMs;
    if (st.size < this.offset) { // truncated/rewritten: start over
      this.offset = 0; this.partial = ''; this.builder = new Builder();
    }
    if (st.size === this.offset) return false;
    const fd = fs.openSync(this.file, 'r');
    try {
      const CHUNK = 4 * 1024 * 1024;
      while (this.offset < st.size) {
        const len = Math.min(CHUNK, st.size - this.offset);
        const buf = Buffer.alloc(len);
        const n = fs.readSync(fd, buf, 0, len, this.offset);
        this.offset += n;
        const text = this.partial + buf.slice(0, n).toString('utf8');
        const lines = text.split('\n');
        this.partial = lines.pop();
        for (const l of lines) this.builder.feedLine(l);
        if (n === 0) break;
      }
    } finally { fs.closeSync(fd); }
    return true;
  }
}

const tracked_ = new Map(); // sessionId -> { main: Tail, agents: Map<agentId, {tail, meta}> , dir }

function findSession(id) {
  return listSessionFiles().find(s => s.id === id);
}

function track(id) {
  let t = tracked_.get(id);
  if (t) return t;
  const s = findSession(id);
  if (!s) return null;
  t = { id, main: new Tail(s.file), agents: new Map(), subDir: path.join(path.dirname(s.file), id, 'subagents'), version: 0, lastJson: null, lastUsed: Date.now() };
  tracked_.set(id, t);
  return t;
}

function pollTracked(t) {
  let changed = t.main.poll();
  let files = [];
  try { files = fs.readdirSync(t.subDir); } catch {}
  for (const f of files) {
    const m = /^agent-(.+)\.jsonl$/.exec(f);
    if (!m) continue;
    let a = t.agents.get(m[1]);
    if (!a) { a = { tail: new Tail(path.join(t.subDir, f)), meta: {} }; t.agents.set(m[1], a); changed = true; }
    try { a.meta = JSON.parse(fs.readFileSync(path.join(t.subDir, `agent-${m[1]}.meta.json`), 'utf8')); } catch {}
    if (a.tail.poll()) changed = true;
  }
  if (changed) { t.version++; t.lastJson = null; }
  return changed;
}

function sessionJson(t) {
  if (t.lastJson) return t.lastJson;
  const b = t.main.builder;
  const agents = [];
  const byToolUse = new Map();
  for (const [agentId, a] of t.agents) {
    const ab = a.tail.builder;
    const meta = a.meta || {};
    const first = ab.steps.find(s => s.kind === 'user');
    const recentlyWritten = Date.now() - a.tail.mtimeMs < 20000;
    const status = meta.finished === true ? 'done' : meta.finished === false ? 'running' : (recentlyWritten ? 'running' : 'done');
    const agent = {
      id: agentId,
      toolUseId: meta.toolUseId || null,
      description: meta.description || (first ? first.label.slice(0, 80) : 'Subagent'),
      type: meta.agentType || 'agent',
      status,
      startedAt: ab.startedAt,
      endedAt: status === 'done' ? ab.updatedAt : null,
      steps: ab.steps.filter(s => !(s.kind === 'user' && s === first)),
    };
    // the agent's prompt is the first user step; keep it as detail
    agents.push(agent);
    if (agent.toolUseId) byToolUse.set(agent.toolUseId, agent);
  }
  // link Agent tool steps to agents
  for (const s of b.steps) {
    if (s.category === 'agent') {
      const a = byToolUse.get(s.id) || (s.agentId && agents.find(x => x.id === s.agentId));
      if (a) {
        s.agentId = a.id;
        if (a.status === 'running' && s.status !== 'running') {/* background agent: tool returned immediately */}
      }
    }
  }
  agents.sort((x, y) => String(x.startedAt).localeCompare(String(y.startedAt)));
  const title = b.title || (b.firstPrompt ? b.firstPrompt.replace(/\s+/g, ' ').slice(0, 100) : 'Untitled session');
  const out = {
    id: t.id,
    title,
    cwd: b.cwd,
    gitBranch: b.gitBranch,
    model: b.model,
    startedAt: b.startedAt,
    updatedAt: b.updatedAt,
    status: b.status(Math.max(t.main.mtimeMs, ...[...t.agents.values()].map(a => a.tail.mtimeMs))),
    costUSD: b.costUSD,
    tokens: b.tokens,
    steps: b.steps,
    agents,
  };
  t.lastJson = JSON.stringify(out);
  return t.lastJson;
}

// ---------- SSE ----------

const streams = new Map(); // id -> Set<res>
setInterval(() => {
  for (const [id, set] of streams) {
    if (!set.size) { streams.delete(id); continue; }
    const t = tracked_.get(id);
    if (!t) continue;
    const prevStatus = t.lastStatus;
    const changed = pollTracked(t);
    const status = t.main.builder.status(Math.max(t.main.mtimeMs, ...[...t.agents.values()].map(a => a.tail.mtimeMs)));
    if (changed || status !== prevStatus) {
      t.lastStatus = status;
      t.lastJson = null;
      const payload = `data: ${sessionJson(t)}\n\n`;
      for (const res of set) res.write(payload);
    }
  }
}, 800);

// heartbeat so proxies/browsers keep the connection
setInterval(() => { for (const set of streams.values()) for (const res of set) res.write(': ping\n\n'); }, 15000);

// ---------- export ----------

function exportHtml(t) {
  const html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(PUBLIC, 'style.css'), 'utf8');
  const js = fs.readFileSync(path.join(PUBLIC, 'app.js'), 'utf8');
  const data = sessionJson(t).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return html
    .replace('<link rel="stylesheet" href="/style.css">', () => `<style>\n${css}\n</style>`)
    .replace('<script src="/app.js"></script>', () => `<script>window.__REPLAY__ = ${data};</script>\n<script>\n${js.replace(/<\/script/gi, '<\\/script')}\n</script>`);
}

// ---------- http ----------

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json' };

function send(res, code, body, type) {
  res.writeHead(code, { 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = decodeURIComponent(url.pathname);
  try {
    if (p === '/api/sessions') return send(res, 200, JSON.stringify(apiSessions()));
    let m;
    if ((m = /^\/api\/session\/([\w-]+)$/.exec(p))) {
      const t = track(m[1]);
      if (!t) return send(res, 404, '{"error":"not found"}');
      pollTracked(t);
      return send(res, 200, sessionJson(t));
    }
    if ((m = /^\/api\/stream\/([\w-]+)$/.exec(p))) {
      const t = track(m[1]);
      if (!t) return send(res, 404, '{"error":"not found"}');
      pollTracked(t);
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write(`data: ${sessionJson(t)}\n\n`);
      if (!streams.has(m[1])) streams.set(m[1], new Set());
      streams.get(m[1]).add(res);
      req.on('close', () => { const s = streams.get(m[1]); if (s) s.delete(res); });
      return;
    }
    if ((m = /^\/api\/export\/([\w-]+)$/.exec(p))) {
      const t = track(m[1]);
      if (!t) return send(res, 404, '{"error":"not found"}');
      pollTracked(t);
      const name = (JSON.parse(sessionJson(t)).title || 'session').replace(/[^\w\- ]+/g, '').trim().slice(0, 50).replace(/\s+/g, '-') || 'session';
      const headers = { 'Content-Type': 'text/html; charset=utf-8' };
      if (url.searchParams.get('view') !== '1') headers['Content-Disposition'] = `attachment; filename="agentscope-${name}.html"`;
      res.writeHead(200, headers);
      return res.end(exportHtml(t));
    }
    // static
    const rel = p === '/' ? '/index.html' : p;
    const file = path.normalize(path.join(PUBLIC, rel));
    if (!file.startsWith(PUBLIC)) return send(res, 403, 'forbidden', 'text/plain');
    fs.readFile(file, (err, buf) => {
      if (err) return send(res, 404, 'not found', 'text/plain');
      send(res, 200, buf, MIME[path.extname(file)] || 'application/octet-stream');
    });
  } catch (e) {
    send(res, 500, JSON.stringify({ error: String(e && e.message || e) }));
  }
});

// drop sessions nobody is watching
setInterval(() => {
  for (const [id, t] of tracked_) {
    if (!streams.has(id) && Date.now() - t.lastUsed > 10 * 60 * 1000) tracked_.delete(id);
    else if (streams.has(id)) t.lastUsed = Date.now();
  }
}, 60000);

server.listen(PORT, '127.0.0.1', () => {
  const url = `http://localhost:${PORT}`;
  console.log(`\n  Agentscope is running → ${url}`);
  console.log(`  Watching ${PROJECTS}\n  Ctrl+C to stop.\n`);
  if (!NO_OPEN) {
    const cmd = process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    const a = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
    execFile(cmd, a, () => {});
  }
});
server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${PORT} is in use. Try: agentscope --port 4318`);
  else console.error(e);
  process.exit(1);
});
