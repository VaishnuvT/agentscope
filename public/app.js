/* Agentscope — live visualizer for Claude Code sessions. Vanilla JS, no deps. */
(function () {
  'use strict';

  var REPLAY = (typeof window.__REPLAY__ === 'object' && window.__REPLAY__) ? window.__REPLAY__ : null;

  // ---------- icons (static, trusted markup only) ----------
  var ICONS = {
    prompt: '<path d="M4 17l6-5-6-5"/><path d="M12 19h8"/>',
    say: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
    think: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
    read: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    write: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M12 18v-6M9 15h6"/>',
    run: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M7 9l3 3-3 3"/><path d="M13 15h4"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18"/><path d="M12 3a14 14 0 0 0 0 18"/>',
    plan: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="M3.5 6l1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17"/>',
    agent: '<circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M12 7.5v4M12 11.5l-5.5 5M12 11.5l5.5 5"/>',
    browser: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9h18"/><path d="M6.5 6.5h.01M9 6.5h.01"/>',
    ask: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14"/><path d="M12 17h.01"/>',
    other: '<circle cx="12" cy="12" r="1.2"/><circle cx="6" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
    system: '<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v4h1"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    chev: '<path d="M9 6l6 6-6 6"/>',
    play: '<path d="M7 4.5v15l13-7.5z" fill="currentColor"/>',
    pause: '<rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor"/>',
    download: '<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>',
    branch: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="8" r="2"/><path d="M6 7v10"/><path d="M18 10c0 4-6 3-11.5 7"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
    down: '<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>',
    root: '<circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'
  };
  var CAT_NAME = {
    prompt: 'Prompt', say: 'Reply', think: 'Thinking', read: 'Read', edit: 'Edit', write: 'Write', run: 'Run',
    search: 'Search', web: 'Web', plan: 'Plan', agent: 'Agent', browser: 'Browser', ask: 'Question', other: 'Tool'
  };
  var GROUP_LABEL = {
    read: function (n) { return 'Read ' + n + ' files'; },
    edit: function (n) { return 'Made ' + n + ' edits'; },
    write: function (n) { return 'Wrote ' + n + ' files'; },
    run: function (n) { return 'Ran ' + n + ' commands'; },
    search: function (n) { return 'Ran ' + n + ' searches'; },
    web: function (n) { return n + ' web lookups'; },
    browser: function (n) { return n + ' browser actions'; },
    other: function (n) { return n + ' tool calls'; }
  };
  var MAX_DETAIL = 4000;

  // ---------- helpers ----------
  function h(tag, props) {
    var el = document.createElement(tag);
    if (props) {
      for (var k in props) {
        var v = props[k];
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'style') el.style.cssText = v;
        else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { for (var i = 0; i < c.length; i++) append(el, c[i]); return; }
    el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
  }
  function icon(name, cls) {
    var s = document.createElement('span');
    s.className = 'ico' + (cls ? ' ' + cls : '');
    s.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || ICONS.other) + '</svg>';
    return s;
  }
  function str(v) { return v == null ? '' : String(v); }
  function catOf(st) { var c = st && st.category; return ICONS[c] && CAT_NAME[c] ? c : 'other'; }
  function normPath(p) { return str(p).replace(/\\/g, '/'); }
  function basename(p) { var s = normPath(p).replace(/\/+$/, ''); var i = s.lastIndexOf('/'); return i >= 0 ? s.slice(i + 1) : s; }
  function dirname(p) { var s = normPath(p); var i = s.lastIndexOf('/'); return i >= 0 ? s.slice(0, i) : ''; }
  function relPath(p, cwd) {
    var n = normPath(p), c = normPath(cwd).replace(/\/+$/, '');
    if (c && n.toLowerCase().indexOf(c.toLowerCase() + '/') === 0) return n.slice(c.length + 1);
    return n;
  }
  function shortDir(d) {
    var parts = d.split('/').filter(Boolean);
    return parts.length > 3 ? '…/' + parts.slice(-2).join('/') : d;
  }
  function trunc(s, n) { s = str(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function oneLine(s) { return str(s).replace(/\s+/g, ' ').trim(); }
  function t(iso) { var v = Date.parse(iso); return isNaN(v) ? 0 : v; }
  function fmtNum(n) {
    n = +n || 0;
    if (n < 1000) return String(Math.round(n));
    if (n < 1e6) return (n / 1e3).toFixed(n < 1e4 ? 1 : 0).replace(/\.0$/, '') + 'k';
    if (n < 1e9) return (n / 1e6).toFixed(n < 1e7 ? 2 : 1).replace(/\.?0+$/, '') + 'M';
    return (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + 'B';
  }
  function fmtDur(ms) {
    if (ms == null || isNaN(ms)) return '';
    ms = Math.max(0, ms);
    if (ms < 1000) return Math.round(ms) + 'ms';
    var s = ms / 1000;
    if (s < 60) return (s < 10 ? s.toFixed(1) : Math.round(s)) + 's';
    var m = Math.floor(s / 60); s = Math.floor(s % 60);
    if (m < 60) return m + 'm ' + (s < 10 ? '0' : '') + s + 's';
    return Math.floor(m / 60) + 'h ' + (m % 60) + 'm';
  }
  function relTime(iso, now) {
    var d = Math.round(((now || Date.now()) - t(iso)) / 1000);
    if (d < 10) return 'just now';
    if (d < 60) return d + 's ago';
    if (d < 3600) return Math.floor(d / 60) + 'm ago';
    if (d < 86400) return Math.floor(d / 3600) + 'h ago';
    return Math.floor(d / 86400) + 'd ago';
  }
  function offsetTime(iso, start) {
    var s = Math.max(0, Math.round((t(iso) - start) / 1000));
    var m = Math.floor(s / 60); s = s % 60;
    return '+' + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function clockTime(iso) {
    try { return new Date(t(iso)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }); } catch (e) { return ''; }
  }
  function truncDetail(s) {
    s = str(s);
    if (s.length <= MAX_DETAIL) return s;
    return s.slice(0, MAX_DETAIL) + '\n… (' + fmtNum(s.length - MAX_DETAIL) + ' more characters)';
  }

  // ---------- state ----------
  var S = {
    sessions: [], sessionsSig: '', selId: null, session: null,
    cursor: 0, es: null, conn: 'idle',
    expanded: new Set(), expandedAgents: new Set(), showAllAgentSteps: new Set(),
    rows: new Map(), rowsSessionId: null, firstPaint: true,
    sigs: {}, playing: false, speed: 1, timer: null, raf: 0
  };

  // ---------- layout ----------
  var root = document.getElementById('app') || document.body.appendChild(h('div', { id: 'app' }));
  if (REPLAY) document.documentElement.classList.add('replay');

  var E = {};
  E.sidebar = h('aside', { class: 'sidebar' },
    h('div', { class: 'brand' },
      h('span', { class: 'brand-mark' }, icon('root')),
      h('span', { class: 'brand-name', text: 'Agentscope' }),
      h('span', { class: 'brand-live' }, h('span', { class: 'live-dot' }), 'live')),
    h('div', { class: 'side-label', text: 'Sessions' }),
    E.sessList = h('nav', { class: 'sess-list' }));
  E.header = h('header', { class: 'hdr' });
  E.now = h('section', { class: 'now card' });
  E.story = h('div', { class: 'story' });
  E.storyEmpty = h('div', { class: 'empty story-empty' });
  E.jump = h('button', { class: 'jump', type: 'button', onclick: function () { scrollToBottom(true); } }, icon('down'), 'Jump to latest');
  E.storyScroll = h('div', { class: 'story-scroll' }, E.storyEmpty, E.story);
  E.storyWrap = h('div', { class: 'story-wrap' }, E.storyScroll, E.jump);
  E.bar = h('div', { class: 'replay-bar' });
  E.main = h('main', { class: 'main' }, E.header, E.now, E.storyWrap, REPLAY ? E.bar : null);

  function panel(title, bodyEl, extraEl) {
    return h('section', { class: 'panel card' },
      h('div', { class: 'panel-hd' }, h('span', { class: 'panel-title', text: title }), extraEl || null), bodyEl);
  }
  E.planMeta = h('span', { class: 'panel-meta' });
  E.agentsMeta = h('span', { class: 'panel-meta' });
  E.filesMeta = h('span', { class: 'panel-meta' });
  E.mixMeta = h('span', { class: 'panel-meta' });
  E.plan = h('div', { class: 'plan' });
  E.agents = h('div', { class: 'agents' });
  E.files = h('div', { class: 'files' });
  E.mix = h('div', { class: 'mix' });
  E.side = h('aside', { class: 'rail' },
    panel('Plan', E.plan, E.planMeta),
    panel('Subagents', E.agents, E.agentsMeta),
    panel('Files touched', E.files, E.filesMeta),
    panel('Activity mix', E.mix, E.mixMeta));
  root.appendChild(h('div', { class: 'shell' }, REPLAY ? null : E.sidebar, E.main, E.side));

  E.storyScroll.addEventListener('scroll', function () { updateJump(); }, { passive: true });

  // ---------- derive state as of cursor ----------
  function derive() {
    var s = S.session;
    var all = Array.isArray(s.steps) ? s.steps : [];
    var cur = REPLAY ? Math.min(S.cursor, all.length) : all.length;
    var steps = all.slice(0, cur);
    var cutoff = REPLAY ? (cur ? t(steps[cur - 1].ts) : -Infinity) : Infinity;
    var startMs = all.length ? t(all[0].ts) : t(s.startedAt);
    var nowMs = REPLAY ? (cur ? cutoff : startMs) : Date.now();

    var refAll = new Set(), refNow = new Set();
    all.forEach(function (x, i) { if (x.agentId) { refAll.add(x.agentId); if (i < cur) refNow.add(x.agentId); } });
    var agents = (Array.isArray(s.agents) ? s.agents : []).filter(function (a) {
      if (!REPLAY) return true;
      if (refAll.has(a.id)) return refNow.has(a.id);
      return t(a.startedAt) <= cutoff;
    }).map(function (a) {
      var ast = Array.isArray(a.steps) ? a.steps : [];
      if (REPLAY) ast = ast.filter(function (x) { return t(x.ts) <= cutoff; });
      var status = a.status === 'done' ? 'done' : 'running';
      if (REPLAY && status === 'done') {
        var end = a.endedAt ? t(a.endedAt) : (a.steps && a.steps.length ? t(a.steps[a.steps.length - 1].ts) : 0);
        if (end > cutoff) status = 'running';
      }
      return { id: a.id, toolUseId: a.toolUseId, description: a.description, type: a.type, startedAt: a.startedAt, endedAt: a.endedAt, status: status, steps: ast };
    });
    var agentMap = {};
    agents.forEach(function (a) { agentMap[a.id] = a; });

    var plan = null, lastUser = null;
    for (var i = steps.length - 1; i >= 0; i--) {
      if (!plan && Array.isArray(steps[i].plan)) plan = steps[i].plan;
      if (!lastUser && steps[i].kind === 'user') lastUser = steps[i];
      if (plan && lastUser) break;
    }
    var status = s.status;
    if (REPLAY) status = cur < all.length ? 'working' : (s.status === 'working' ? 'idle' : s.status);

    return {
      s: s, all: all, cur: cur, steps: steps, cutoff: cutoff, startMs: startMs, nowMs: nowMs,
      agents: agents, agentMap: agentMap, plan: plan, lastUser: lastUser, status: status,
      last: steps.length ? steps[steps.length - 1] : null
    };
  }

  // ---------- render scheduling ----------
  function scheduleRender() {
    if (S.raf) return;
    S.raf = requestAnimationFrame(function () { S.raf = 0; renderAll(); });
  }
  function renderAll() {
    if (!S.session) { renderNoSession(); return; }
    var ctx = derive();
    renderHeader(ctx);
    renderNow(ctx);
    renderStory(ctx);
    renderPlan(ctx);
    renderAgents(ctx);
    renderFiles(ctx);
    renderMix(ctx);
    if (REPLAY) renderBar(ctx);
  }
  function changed(key, sig) {
    if (S.sigs[key] === sig) return false;
    S.sigs[key] = sig; return true;
  }
  function renderNoSession() {
    S.sigs = {};
    E.header.textContent = '';
    E.header.appendChild(h('div', { class: 'hdr-title' }, h('h1', { text: 'Agentscope' })));
    E.now.textContent = '';
    E.now.appendChild(h('div', { class: 'now-empty' },
      h('div', { class: 'now-empty-title', text: S.sessions.length ? 'Pick a session' : 'Waiting for Claude Code sessions…' }),
      h('div', { class: 'now-empty-sub', text: S.sessions.length ? 'Choose a session from the sidebar to watch it live.' : 'Start Claude Code in any project and it will appear here automatically.' })));
    E.story.textContent = ''; S.rows.clear(); S.rowsSessionId = null;
    E.storyEmpty.textContent = '';
    [E.plan, E.agents, E.files, E.mix].forEach(function (el) { el.textContent = ''; });
    [E.planMeta, E.agentsMeta, E.filesMeta, E.mixMeta].forEach(function (el) { el.textContent = ''; });
  }

  // ---------- header ----------
  var STATUS_TEXT = { working: 'Working', waiting: 'Waiting for you', idle: 'Idle' };
  function statusPill(status) {
    status = STATUS_TEXT[status] ? status : 'idle';
    return h('span', { class: 'pill status-' + status }, h('span', { class: 'sdot' }), STATUS_TEXT[status]);
  }
  function renderHeader(ctx) {
    var s = ctx.s, tk = s.tokens || {};
    var total = (+tk.input || 0) + (+tk.output || 0) + (+tk.cacheRead || 0) + (+tk.cacheWrite || 0);
    var sig = [s.id, s.title, s.cwd, s.gitBranch, s.model, ctx.status, total, s.costUSD, S.conn].join('|');
    if (!changed('hdr', sig)) return;
    var chips = h('div', { class: 'chips' });
    if (s.cwd) chips.appendChild(h('span', { class: 'chip', title: str(s.cwd) }, icon('folder'), basename(s.cwd)));
    if (s.gitBranch) chips.appendChild(h('span', { class: 'chip chip-branch', title: 'git branch' }, icon('branch'), str(s.gitBranch)));
    if (s.model) chips.appendChild(h('span', { class: 'chip', title: str(s.model) }, icon('cpu'), str(s.model).replace(/^claude-/, '')));
    var stats = h('div', { class: 'stats' });
    if (total) stats.appendChild(h('span', {
      class: 'stat', title: 'input ' + fmtNum(tk.input) + ' · output ' + fmtNum(tk.output) + ' · cache read ' + fmtNum(tk.cacheRead) + ' · cache write ' + fmtNum(tk.cacheWrite)
    }, h('b', { text: fmtNum(total) }), ' tokens'));
    if (s.costUSD != null && !isNaN(+s.costUSD)) stats.appendChild(h('span', { class: 'stat' }, h('b', { text: '$' + (+s.costUSD).toFixed(2) })));
    var right = h('div', { class: 'hdr-right' }, stats, statusPill(ctx.status));
    if (!REPLAY) {
      if (S.conn === 'reconnecting') right.insertBefore(h('span', { class: 'conn', text: 'reconnecting…' }), right.firstChild);
      right.appendChild(h('a', { class: 'btn', href: '/api/export/' + encodeURIComponent(s.id) + '?view=1', target: '_blank', rel: 'noopener', title: 'Watch this session as a replay' }, 'Watch replay'));
      right.appendChild(h('a', { class: 'btn', href: '/api/export/' + encodeURIComponent(s.id), download: 'agentscope-replay.html', title: 'Download a standalone replay HTML to share (contains your prompts and code — skim before sharing)' }, icon('download'), 'Export replay'));
    } else {
      right.appendChild(h('span', { class: 'chip chip-replay', text: 'Replay' }));
    }
    E.header.textContent = '';
    E.header.appendChild(h('div', { class: 'hdr-title' }, h('h1', { text: str(s.title) || 'Untitled session', title: str(s.title) }), chips));
    E.header.appendChild(right);
    if (!REPLAY) document.title = (ctx.status === 'working' ? '● ' : '') + (str(s.title) || 'Session') + ' — Agentscope';
  }

  // ---------- now card ----------
  function renderNow(ctx) {
    var st = ctx.last;
    var sig = [ctx.s.id, st ? st.id + st.status + st.label + st.durationMs : '-', ctx.lastUser ? ctx.lastUser.id : '', ctx.status].join('|');
    if (!changed('now', sig)) return;
    E.now.textContent = '';
    if (!st) {
      E.now.appendChild(h('div', { class: 'now-empty' },
        h('div', { class: 'now-empty-title', text: REPLAY ? 'Press play to replay this session' : 'Nothing has happened yet' }),
        h('div', { class: 'now-empty-sub', text: REPLAY ? 'Space to play/pause, arrow keys to step.' : 'Steps appear here as soon as Claude starts working.' })));
      return;
    }
    var cat = st.kind === 'user' ? 'prompt' : catOf(st);
    if (ctx.lastUser && ctx.lastUser !== st) {
      E.now.appendChild(h('div', { class: 'now-ask' }, h('span', { class: 'now-ask-k', text: 'You asked' }),
        h('span', { class: 'now-ask-v', text: trunc(oneLine(ctx.lastUser.detail || ctx.lastUser.label), 220) })));
    }
    var running = st.status === 'running' || (ctx.status === 'working' && st === ctx.last && st.kind !== 'user' && st.durationMs == null && REPLAY);
    var sub = h('div', { class: 'now-sub' });
    var catLabel = st.kind === 'user' ? 'You' : (CAT_NAME[cat] || 'Step');
    sub.appendChild(h('span', { class: 'now-cat c-' + cat, text: catLabel }));
    if (st.status === 'error') sub.appendChild(h('span', { class: 'now-err', text: 'failed' }));
    if (st.status === 'running' && !REPLAY) {
      sub.appendChild(h('span', { class: 'now-elapsed', 'data-since': st.ts, text: 'running for ' + fmtDur(Date.now() - t(st.ts)) }));
    } else if (st.durationMs != null) {
      sub.appendChild(h('span', { text: 'took ' + fmtDur(st.durationMs) }));
    }
    if (st.file) sub.appendChild(h('span', { class: 'now-file', title: str(st.file), text: relPath(st.file, ctx.s.cwd) }));
    if (!REPLAY) sub.appendChild(h('span', { class: 'rt', 'data-ts': st.ts, text: relTime(st.ts) }));
    else sub.appendChild(h('span', { text: offsetTime(st.ts, ctx.startMs) }));
    var label = st.kind === 'user' ? (ctx.status === 'working' ? 'Reading your request…' : trunc(oneLine(st.detail || st.label), 160))
      : (cat === 'think' ? 'Thinking…' : str(st.label) || CAT_NAME[cat]);
    if (ctx.status === 'waiting' && !REPLAY) sub.appendChild(h('span', { class: 'now-wait', text: 'waiting for your input' }));
    E.now.className = 'now card c-' + cat + (running || ctx.status === 'working' ? ' is-live' : '');
    E.now.appendChild(h('div', { class: 'now-main' },
      h('div', { class: 'now-icon' }, icon(cat), (ctx.status === 'working') ? h('span', { class: 'now-ring' }) : null),
      h('div', { class: 'now-body' }, h('div', { class: 'now-label', text: label, title: str(st.label) }), sub)));
  }

  // ---------- storyboard ----------
  function groupable(st) {
    return st.kind === 'tool' && ['agent', 'plan', 'ask'].indexOf(st.category) < 0;
  }
  function buildRows(steps) {
    var rows = [], i = 0, n = steps.length;
    while (i < n) {
      var st = steps[i];
      if (st.kind === 'user') { rows.push({ type: 'turn', key: 't:' + st.id, step: st }); i++; continue; }
      if (groupable(st)) {
        var j = i + 1;
        while (j < n && groupable(steps[j]) && steps[j].category === st.category) j++;
        if (j - i >= 3) { rows.push({ type: 'group', key: 'g:' + st.id, steps: steps.slice(i, j), cat: catOf(st) }); i = j; continue; }
      }
      rows.push({ type: 'step', key: 's:' + st.id, step: st }); i++;
    }
    return rows;
  }
  function stepSig(st) {
    return st.id + ':' + st.status + ':' + str(st.label) + ':' + st.durationMs + ':' + str(st.detail).length + ':' + (S.expanded.has(st.id) ? 1 : 0);
  }
  function rowSig(r, ctx) {
    if (r.type === 'turn') return 't' + stepSig(r.step);
    if (r.type === 'step') {
      var a = r.step.agentId && ctx.agentMap[r.step.agentId];
      return 's' + stepSig(r.step) + (a ? a.status + a.steps.length : '');
    }
    var parts = ['g', S.expanded.has(r.key) ? 1 : 0];
    for (var i = 0; i < r.steps.length; i++) parts.push(stepSig(r.steps[i]));
    return parts.join('|');
  }
  function timeEl(st, ctx) {
    if (REPLAY) return h('span', { class: 'rt', title: clockTime(st.ts), text: offsetTime(st.ts, ctx.startMs) });
    return h('span', { class: 'rt', 'data-ts': st.ts, title: clockTime(st.ts), text: relTime(st.ts) });
  }
  function detailBlock(st, ctx) {
    var d = h('div', { class: 'detail' });
    if (st.file) d.appendChild(h('div', { class: 'detail-file', title: str(st.file) }, icon('file'), relPath(st.file, ctx.s.cwd)));
    if (str(st.detail)) d.appendChild(h('pre', { text: truncDetail(st.detail) }));
    return d;
  }
  function toggle(key) {
    if (S.expanded.has(key)) S.expanded.delete(key); else S.expanded.add(key);
    S.keepScroll = true;
    renderAll();
  }
  function buildRow(r, ctx) {
    if (r.type === 'turn') {
      var st = r.step, open = S.expanded.has(st.id);
      var text = str(st.detail) || str(st.label);
      var el = h('div', { class: 'turn' + (open ? ' open' : '') },
        h('div', { class: 'turn-hd' }, h('span', { class: 'turn-badge' }, icon('prompt')), h('span', { class: 'turn-who', text: 'You' }), timeEl(st, ctx)),
        h('div', { class: 'turn-text', text: open ? truncDetail(text) : trunc(text, 600) }));
      if (text.length > 220) { el.classList.add('clickable'); el.addEventListener('click', function () { toggle(st.id); }); }
      return el;
    }
    if (r.type === 'step') return buildStepRow(r.step, ctx, false);
    // group
    var gopen = S.expanded.has(r.key), cat = r.cat, n = r.steps.length;
    var total = 0, anyRun = false, anyErr = false, names = [];
    r.steps.forEach(function (x) {
      total += +x.durationMs || 0;
      if (x.status === 'running') anyRun = true;
      if (x.status === 'error') anyErr = true;
      if (names.length < 4) names.push(x.file ? basename(x.file) : trunc(oneLine(x.label), 28));
    });
    var head = h('div', { class: 'row-main', onclick: function () { toggle(r.key); } },
      h('span', { class: 'node' }, icon(cat)),
      h('span', { class: 'label' }, h('span', { class: 'label-t', text: (GROUP_LABEL[cat] || GROUP_LABEL.other)(n) }),
        h('span', { class: 'label-sub', text: names.join(', ') + (n > names.length ? ', …' : '') })),
      h('span', { class: 'meta' }, anyErr ? h('span', { class: 'err-tag', text: 'error' }) : null,
        total ? h('span', { class: 'dur', text: fmtDur(total) }) : null, timeEl(r.steps[n - 1], ctx),
        h('span', { class: 'caret' + (gopen ? ' open' : '') }, icon('chev'))));
    var g = h('div', { class: 'row group c-' + cat + (anyRun ? ' st-running' : '') + (anyErr ? ' st-error' : '') + (gopen ? ' open' : '') }, head);
    if (gopen) {
      var list = h('div', { class: 'sub-list' });
      r.steps.forEach(function (x) { list.appendChild(buildStepRow(x, ctx, true)); });
      g.appendChild(list);
    }
    return g;
  }
  function buildStepRow(st, ctx, inner) {
    var cat = st.kind === 'user' ? 'prompt' : catOf(st);
    var open = S.expanded.has(st.id);
    var hasDetail = !!(str(st.detail) || st.file);
    var isThink = cat === 'think';
    var labelText = isThink ? 'Thinking' : (str(st.label) || CAT_NAME[cat]);
    var label = h('span', { class: 'label' }, h('span', { class: 'label-t', text: labelText, title: str(st.label) }));
    if (isThink && !open && st.detail) label.appendChild(h('span', { class: 'label-sub', text: trunc(oneLine(st.detail), 120) }));
    if (cat === 'say' && !open && st.detail && oneLine(st.detail) !== oneLine(st.label)) label.appendChild(h('span', { class: 'label-sub', text: trunc(oneLine(st.detail), 140) }));
    if (st.agentId) {
      var a = ctx.agentMap[st.agentId];
      label.appendChild(h('button', {
        class: 'agent-chip' + (a && a.status === 'running' ? ' running' : ''), type: 'button', title: 'Show this subagent',
        onclick: function (e) { e.stopPropagation(); focusAgent(st.agentId); }
      }, icon(a && a.status === 'done' ? 'check' : 'agent'), a ? (str(a.type) || 'agent') + ' · ' + a.steps.length + ' steps' : 'subagent'));
    }
    var meta = h('span', { class: 'meta' },
      st.status === 'error' ? h('span', { class: 'err-tag', text: 'error' }) : null,
      st.durationMs != null ? h('span', { class: 'dur', text: fmtDur(st.durationMs) }) : null,
      timeEl(st, ctx),
      hasDetail ? h('span', { class: 'caret' + (open ? ' open' : '') }, icon('chev')) : null);
    var main = h('div', { class: 'row-main' }, h('span', { class: 'node' }, icon(cat)), label, meta);
    if (hasDetail) main.addEventListener('click', function (e) { e.stopPropagation(); toggle(st.id); });
    var el = h('div', {
      class: (inner ? 'sub-row' : 'row') + ' c-' + cat + ' st-' + str(st.status || 'ok') + (isThink ? ' dim' : '') + (open ? ' open' : '') + (hasDetail ? ' clickable' : '')
    }, main);
    if (open) el.appendChild(detailBlock(st, ctx));
    return el;
  }
  function nearBottom() {
    var sc = E.storyScroll;
    return sc.scrollHeight - sc.scrollTop - sc.clientHeight < 120;
  }
  function scrollToBottom(smooth) {
    var sc = E.storyScroll;
    if (smooth && sc.scrollTo) sc.scrollTo({ top: sc.scrollHeight, behavior: 'smooth' });
    else sc.scrollTop = sc.scrollHeight;
    updateJump();
  }
  function updateJump() {
    E.jump.classList.toggle('show', !nearBottom() && E.story.childNodes.length > 0);
  }
  function renderStory(ctx) {
    var box = E.story;
    if (S.rowsSessionId !== ctx.s.id) {
      box.textContent = ''; S.rows.clear(); S.rowsSessionId = ctx.s.id; S.firstPaint = true;
    }
    var follow = !S.keepScroll && (S.firstPaint || nearBottom());
    S.keepScroll = false;
    var rows = buildRows(ctx.steps);
    var seen = new Set();
    var ptr = box.firstChild;
    var animate = !S.firstPaint;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      seen.add(r.key);
      var sig = rowSig(r, ctx);
      var rec = S.rows.get(r.key);
      if (!rec) {
        rec = { el: buildRow(r, ctx), sig: sig };
        if (animate) rec.el.classList.add('enter');
        S.rows.set(r.key, rec);
      } else if (rec.sig !== sig) {
        var nel = buildRow(r, ctx);
        if (ptr === rec.el) ptr = nel;
        if (rec.el.parentNode) rec.el.parentNode.replaceChild(nel, rec.el);
        rec.el = nel; rec.sig = sig;
      }
      if (rec.el === ptr) ptr = ptr.nextSibling;
      else box.insertBefore(rec.el, ptr);
    }
    S.rows.forEach(function (rec, k) {
      if (!seen.has(k)) { if (rec.el.parentNode) rec.el.parentNode.removeChild(rec.el); S.rows.delete(k); }
    });
    E.storyEmpty.textContent = '';
    if (!rows.length) E.storyEmpty.appendChild(h('div', { text: REPLAY ? 'The storyboard fills in as the replay plays.' : 'No steps yet.' }));
    if (follow) scrollToBottom(false);
    S.firstPaint = false;
    updateJump();
  }

  // ---------- plan ----------
  function renderPlan(ctx) {
    var plan = ctx.plan;
    var sig = plan ? JSON.stringify(plan) : '';
    if (!changed('plan', sig)) return;
    E.plan.textContent = ''; E.planMeta.textContent = '';
    if (!plan || !plan.length) { E.plan.appendChild(h('div', { class: 'empty', text: 'No plan yet' })); return; }
    var done = plan.filter(function (p) { return p.status === 'completed'; }).length;
    E.planMeta.textContent = done + ' of ' + plan.length + ' done';
    E.plan.appendChild(h('div', { class: 'progress' }, h('div', { class: 'progress-fill', style: 'width:' + (100 * done / plan.length).toFixed(1) + '%' })));
    var ul = h('ul', { class: 'plan-list' });
    plan.forEach(function (p) {
      var st = p.status === 'completed' ? 'done' : p.status === 'in_progress' ? 'active' : 'todo';
      ul.appendChild(h('li', { class: 'plan-item ' + st },
        h('span', { class: 'plan-box' }, st === 'done' ? icon('check') : null),
        h('span', { class: 'plan-text', text: str(p.content) })));
    });
    E.plan.appendChild(ul);
  }

  // ---------- agents ----------
  function focusAgent(id) {
    S.expandedAgents.add(id);
    S.sigs.agents = null;
    renderAll();
    var nodes = E.agents.querySelectorAll('.agent');
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].getAttribute('data-agent') === id) {
        var n = nodes[i];
        if (n.scrollIntoView) n.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        n.classList.remove('flash'); void n.offsetWidth; n.classList.add('flash');
        break;
      }
    }
  }
  function renderAgents(ctx) {
    var sig = ctx.agents.map(function (a) {
      var l = a.steps[a.steps.length - 1];
      return a.id + a.status + a.steps.length + (l ? l.id + l.status : '') + (S.expandedAgents.has(a.id) ? 'x' : '') + (S.showAllAgentSteps.has(a.id) ? 'a' : '') +
        (S.expandedAgents.has(a.id) ? a.steps.map(function (x) { return S.expanded.has(x.id) ? x.id : ''; }).join('') : '');
    }).join('|') + '#' + ctx.steps.length + ctx.status;
    if (!changed('agents', sig)) return;
    E.agents.textContent = '';
    var running = ctx.agents.filter(function (a) { return a.status === 'running'; }).length;
    E.agentsMeta.textContent = ctx.agents.length ? (running ? running + ' running · ' : '') + ctx.agents.length + ' total' : '';
    E.agents.appendChild(h('div', { class: 'agent-root' },
      h('span', { class: 'agent-root-ico' + (ctx.status === 'working' ? ' live' : '') }, icon('root')),
      h('span', { class: 'agent-name', text: 'Main session' }),
      h('span', { class: 'agent-count', text: ctx.steps.length + ' steps' })));
    if (!ctx.agents.length) { E.agents.appendChild(h('div', { class: 'empty', text: 'No subagents spawned' })); return; }
    var tree = h('div', { class: 'agent-tree' });
    ctx.agents.forEach(function (a) {
      var open = S.expandedAgents.has(a.id);
      var last = a.steps[a.steps.length - 1];
      var head = h('div', { class: 'agent-hd', onclick: function () {
        if (S.expandedAgents.has(a.id)) S.expandedAgents.delete(a.id); else S.expandedAgents.add(a.id);
        renderAll();
      } },
        h('span', { class: 'agent-status ' + a.status }, a.status === 'done' ? icon('check') : h('span', { class: 'spinner' })),
        h('span', { class: 'agent-info' },
          h('span', { class: 'agent-name', text: str(a.description) || 'Subagent', title: str(a.description) }),
          h('span', { class: 'agent-sub' },
            a.type ? h('span', { class: 'agent-type', text: str(a.type) }) : null,
            h('span', { text: a.steps.length + ' steps' }),
            a.status === 'done' && a.endedAt && a.startedAt ? h('span', { text: fmtDur(t(a.endedAt) - t(a.startedAt)) }) : null),
          a.status === 'running' && last ? h('span', { class: 'agent-now' }, icon(catOf(last)), h('span', { text: str(last.label) })) : null),
        h('span', { class: 'caret' + (open ? ' open' : '') }, icon('chev')));
      var node = h('div', { class: 'agent ' + a.status + (open ? ' open' : ''), 'data-agent': str(a.id) }, head);
      if (open) {
        var list = h('div', { class: 'agent-steps' });
        var LIMIT = 150, st = a.steps;
        if (st.length > LIMIT && !S.showAllAgentSteps.has(a.id)) {
          list.appendChild(h('button', { class: 'more', type: 'button', text: 'Show ' + (st.length - LIMIT) + ' earlier steps', onclick: function () { S.showAllAgentSteps.add(a.id); renderAll(); } }));
          st = st.slice(-LIMIT);
        }
        st.forEach(function (x) { list.appendChild(buildStepRow(x, ctx, true)); });
        if (!a.steps.length) list.appendChild(h('div', { class: 'empty', text: 'No steps yet' }));
        node.appendChild(list);
      }
      tree.appendChild(node);
    });
    E.agents.appendChild(tree);
  }

  // ---------- files ----------
  function renderFiles(ctx) {
    var cwd = ctx.s.cwd;
    var files = new Map();
    var seq = 0;
    function touch(st) {
      if (!st.file) return;
      var key = normPath(st.file).toLowerCase();
      var f = files.get(key);
      if (!f) { f = { path: st.file, r: 0, e: 0, w: 0, last: 0, seq: 0 }; files.set(key, f); }
      var c = st.category;
      if (c === 'read') f.r++; else if (c === 'edit') f.e++; else if (c === 'write') f.w++;
      var ts = t(st.ts);
      if (ts >= f.last) { f.last = ts; f.seq = ++seq; }
    }
    ctx.steps.forEach(touch);
    ctx.agents.forEach(function (a) { a.steps.forEach(touch); });
    var arr = Array.from(files.values());
    var sig = arr.map(function (f) { return f.path + f.r + f.e + f.w + f.last; }).join('|');
    if (!changed('files', sig)) return;
    E.files.textContent = '';
    E.filesMeta.textContent = arr.length ? arr.length + (arr.length === 1 ? ' file' : ' files') : '';
    if (!arr.length) { E.files.appendChild(h('div', { class: 'empty', text: 'No files touched yet' })); return; }
    var newest = arr.reduce(function (m, f) { return !m || f.last > m.last || (f.last === m.last && f.seq > m.seq) ? f : m; }, null);
    var dirs = new Map();
    arr.forEach(function (f) {
      var rel = relPath(f.path, cwd);
      var d = dirname(rel);
      f.name = basename(rel);
      var g = dirs.get(d);
      if (!g) { g = { dir: d, files: [], last: 0 }; dirs.set(d, g); }
      g.files.push(f); g.last = Math.max(g.last, f.last);
    });
    var groups = Array.from(dirs.values()).sort(function (a, b) { return b.last - a.last; });
    groups.forEach(function (g) {
      g.files.sort(function (a, b) { return b.last - a.last; });
      var box = h('div', { class: 'fgroup' },
        h('div', { class: 'fdir', title: g.dir || str(cwd) }, icon('folder'), g.dir ? shortDir(g.dir) : (basename(cwd) || '.') + ' /'));
      g.files.forEach(function (f) {
        box.appendChild(h('div', { class: 'frow' + (f === newest ? ' newest' : ''), title: str(f.path) },
          h('span', { class: 'fname', text: f.name }),
          h('span', { class: 'badges' },
            f.r ? h('span', { class: 'badge b-r', title: f.r + ' reads', text: 'R' + (f.r > 1 ? f.r : '') }) : null,
            f.e ? h('span', { class: 'badge b-e', title: f.e + ' edits', text: 'E' + (f.e > 1 ? f.e : '') }) : null,
            f.w ? h('span', { class: 'badge b-w', title: f.w + ' writes', text: 'W' + (f.w > 1 ? f.w : '') }) : null)));
      });
      E.files.appendChild(box);
    });
  }

  // ---------- activity mix ----------
  var MIX_ORDER = ['prompt', 'say', 'think', 'read', 'search', 'edit', 'write', 'run', 'web', 'browser', 'plan', 'agent', 'ask', 'other'];
  function renderMix(ctx) {
    var counts = {}, total = 0;
    function add(st) { var c = st.kind === 'user' ? 'prompt' : catOf(st); counts[c] = (counts[c] || 0) + 1; total++; }
    ctx.steps.forEach(add);
    ctx.agents.forEach(function (a) { a.steps.forEach(add); });
    var sig = JSON.stringify(counts);
    if (!changed('mix', sig)) return;
    E.mix.textContent = '';
    E.mixMeta.textContent = total ? fmtNum(total) + ' steps' : '';
    if (!total) { E.mix.appendChild(h('div', { class: 'empty', text: 'No activity yet' })); return; }
    var bar = h('div', { class: 'mix-bar' });
    var legend = h('div', { class: 'mix-legend' });
    var cats = MIX_ORDER.filter(function (c) { return counts[c]; });
    cats.forEach(function (c) {
      bar.appendChild(h('span', { class: 'mix-seg c-' + c, style: 'flex-grow:' + counts[c], title: CAT_NAME[c] + ': ' + counts[c] }));
    });
    cats.slice().sort(function (a, b) { return counts[b] - counts[a]; }).forEach(function (c) {
      legend.appendChild(h('span', { class: 'mix-item c-' + c }, h('span', { class: 'mix-sw' }), CAT_NAME[c], h('b', { text: String(counts[c]) })));
    });
    E.mix.appendChild(bar); E.mix.appendChild(legend);
  }

  // ---------- sessions sidebar (live) ----------
  function renderSessions() {
    var now = Date.now();
    E.sessList.textContent = '';
    if (!S.sessions.length) { E.sessList.appendChild(h('div', { class: 'empty', text: 'No sessions found' })); return; }
    S.sessions.forEach(function (x) {
      var status = x.active ? (STATUS_TEXT[x.status] ? x.status : 'idle') : 'idle';
      E.sessList.appendChild(h('a', {
        class: 'sess' + (x.id === S.selId ? ' sel' : '') + (x.active ? ' active' : ''), href: '#' + encodeURIComponent(x.id),
        title: str(x.lastPrompt) || str(x.title),
        onclick: function (e) { e.preventDefault(); select(x.id); }
      },
        h('span', { class: 'sdot-wrap status-' + status }, h('span', { class: 'sdot' })),
        h('span', { class: 'sess-body' },
          h('span', { class: 'sess-title', text: str(x.title) || 'Untitled session' }),
          h('span', { class: 'sess-meta' },
            h('span', { class: 'sess-proj', text: basename(x.project || x.cwd) || '—' }),
            h('span', { class: 'sess-time', text: relTime(x.updatedAt, now) })))));
    });
  }
  function pollSessions() {
    fetch('/api/sessions', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : []; }).then(function (list) {
      if (!Array.isArray(list)) list = [];
      S.sessions = list;
      if (!S.selId) {
        var fromHash = hashId();
        var pick = fromHash || (list.filter(function (x) { return x.active; })[0] || list[0] || {}).id;
        if (pick) { select(pick); return; }
      }
      renderSessions();
      if (!S.session) renderNoSession();
    }).catch(function () { /* server may be restarting */ });
  }
  function hashId() {
    var hsh = location.hash.replace(/^#/, '');
    try { return hsh ? decodeURIComponent(hsh) : null; } catch (e) { return null; }
  }
  function select(id) {
    if (!id) return;
    if (id === S.selId && S.session) return;
    S.selId = id;
    if (hashId() !== id) history.replaceState(null, '', '#' + encodeURIComponent(id));
    S.session = null; S.sigs = {}; S.expanded.clear(); S.expandedAgents.clear(); S.showAllAgentSteps.clear();
    renderSessions();
    renderNoSession();
    if (S.es) { S.es.close(); S.es = null; }
    fetch('/api/session/' + encodeURIComponent(id), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (d && S.selId === id && (!S.session || t(d.updatedAt) >= t(S.session.updatedAt))) setSession(d);
    }).catch(function () {});
    try {
      var es = new EventSource('/api/stream/' + encodeURIComponent(id));
      S.es = es;
      es.onmessage = function (e) {
        var d; try { d = JSON.parse(e.data); } catch (err) { return; }
        if (d && S.selId === id) { S.conn = 'open'; setSession(d); }
      };
      es.onopen = function () { if (S.conn !== 'open') { S.conn = 'open'; scheduleRender(); } };
      es.onerror = function () { if (S.es === es) { S.conn = 'reconnecting'; scheduleRender(); } };
    } catch (e) { /* no SSE support */ }
  }
  function setSession(d) {
    if (!d || typeof d !== 'object') return;
    if (!Array.isArray(d.steps)) d.steps = [];
    if (!Array.isArray(d.agents)) d.agents = [];
    S.session = d;
    S.cursor = d.steps.length;
    scheduleRender();
  }

  // ---------- replay ----------
  function renderBar(ctx) {
    var n = ctx.all.length;
    if (!E.barBuilt) {
      E.playBtn = h('button', { class: 'pbtn', type: 'button', title: 'Play / pause (space)', onclick: togglePlay });
      E.speedBox = h('div', { class: 'seg' });
      [1, 4, 16].forEach(function (sp) {
        E.speedBox.appendChild(h('button', { type: 'button', 'data-sp': sp, text: sp + '×', onclick: function () { S.speed = sp; renderAll(); if (S.playing) scheduleNext(); } }));
      });
      E.scrub = h('input', { class: 'scrub', type: 'range', min: 0, max: n, step: 1, value: S.cursor, 'aria-label': 'Replay position' });
      E.scrub.addEventListener('input', function () { S.cursor = +E.scrub.value; renderAll(); if (S.playing) scheduleNext(); });
      E.pos = h('span', { class: 'pos' });
      E.ptime = h('span', { class: 'ptime' });
      E.bar.appendChild(E.playBtn); E.bar.appendChild(E.speedBox); E.bar.appendChild(E.scrub); E.bar.appendChild(E.pos); E.bar.appendChild(E.ptime);
      E.barBuilt = true;
    }
    if (E.playState !== S.playing) { E.playBtn.textContent = ''; E.playBtn.appendChild(icon(S.playing ? 'pause' : 'play')); E.playState = S.playing; }
    Array.prototype.forEach.call(E.speedBox.children, function (b) { b.classList.toggle('on', +b.getAttribute('data-sp') === S.speed); });
    E.scrub.max = n; E.scrub.value = ctx.cur;
    E.scrub.style.setProperty('--p', (n ? 100 * ctx.cur / n : 0).toFixed(2) + '%');
    E.pos.textContent = ctx.cur + ' / ' + n;
    var endMs = n ? t(ctx.all[n - 1].ts) : ctx.startMs;
    E.ptime.textContent = fmtClock(ctx.cur ? ctx.cutoff - ctx.startMs : 0) + ' / ' + fmtClock(endMs - ctx.startMs);
  }
  function fmtClock(ms) {
    var s = Math.max(0, Math.round(ms / 1000)), hh = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    s = s % 60;
    return (hh ? hh + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function togglePlay() {
    var n = S.session.steps.length;
    S.playing = !S.playing;
    if (S.playing && S.cursor >= n) { S.cursor = 0; S.firstPaint = true; }
    renderAll();
    scheduleNext();
  }
  function scheduleNext() {
    clearTimeout(S.timer);
    if (!S.playing) return;
    var all = S.session.steps;
    if (S.cursor >= all.length) { S.playing = false; renderAll(); return; }
    var prev = S.cursor > 0 ? t(all[S.cursor - 1].ts) : t(all[0].ts);
    var gap = Math.max(0, t(all[S.cursor].ts) - prev);
    gap = Math.max(90, Math.min(gap, 1500)) / S.speed;
    S.timer = setTimeout(function () {
      S.cursor = Math.min(all.length, S.cursor + 1);
      renderAll();
      scheduleNext();
    }, gap);
  }
  function initReplay() {
    setSession(REPLAY);
    S.cursor = 0;
    document.title = (str(REPLAY.title) || 'Session') + ' — Agentscope replay';
    document.addEventListener('keydown', function (e) {
      if (e.target && (e.target.tagName === 'INPUT' && e.target.type !== 'range' || e.target.tagName === 'TEXTAREA')) return;
      var n = S.session.steps.length;
      if (e.key === ' ' || e.code === 'Space') { e.preventDefault(); togglePlay(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); S.cursor = Math.min(n, S.cursor + 1); renderAll(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); S.cursor = Math.max(0, S.cursor - 1); renderAll(); }
      else if (e.key === 'End') { S.cursor = n; renderAll(); }
      else if (e.key === 'Home') { S.cursor = 0; renderAll(); }
    });
    renderAll();
    setTimeout(function () { if (!S.playing && S.cursor === 0 && S.session.steps.length) togglePlay(); }, 700);
  }

  // ---------- tickers ----------
  setInterval(function () {
    if (REPLAY) return;
    var els = E.now.querySelectorAll('.now-elapsed[data-since]');
    for (var i = 0; i < els.length; i++) els[i].textContent = 'running for ' + fmtDur(Date.now() - t(els[i].getAttribute('data-since')));
  }, 1000);
  setInterval(function () {
    if (REPLAY) return;
    var now = Date.now();
    var els = document.querySelectorAll('.rt[data-ts]');
    for (var i = 0; i < els.length; i++) {
      var v = relTime(els[i].getAttribute('data-ts'), now);
      if (els[i].textContent !== v) els[i].textContent = v;
    }
  }, 15000);

  // ---------- boot ----------
  if (REPLAY) {
    initReplay();
  } else {
    window.addEventListener('hashchange', function () { var id = hashId(); if (id && id !== S.selId) select(id); });
    renderNoSession();
    pollSessions();
    setInterval(pollSessions, 3000);
  }
})();
