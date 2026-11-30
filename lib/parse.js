'use strict';
// Turns Claude Code JSONL transcript entries into a normalized list of "steps".
// Incremental: feed lines as they are appended.

const path = require('path');

const MAX_DETAIL = 4000;

function trunc(s, n) {
  if (s == null) return '';
  s = String(s);
  return s.length > n ? s.slice(0, n) + '…' : s;
}
function oneLine(s, n) {
  return trunc(String(s || '').replace(/\s+/g, ' ').trim(), n);
}
function base(p) {
  if (!p) return '';
  return String(p).split(/[\\/]/).filter(Boolean).pop() || String(p);
}
function host(u) {
  try { return new URL(u).host; } catch { return oneLine(u, 60); }
}
function stripSystemTags(s) {
  return String(s || '')
    .replace(/<(system-reminder|command-[a-z-]+|local-command-[a-z-]+|artifact-view-context|task-notification|agent-message|ide_[a-z_]+|user-prompt-submit-hook)[^>]*>[\s\S]*?<\/\1>/g, '')
    .replace(/<artifact-content-authored-by-others\/>/g, '')
    .replace(/<\/?[a-z]+(?:-[a-z]+)+\s*\/?>/g, '') // custom wrapper tags like <pr-created>, keep inner text
    .trim();
}
function resultText(content) {
  if (content == null) return '';
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map(c => (c && c.type === 'text' ? c.text : c && c.type === 'image' ? '[image]' : '')).join('\n');
  }
  return JSON.stringify(content);
}

function describeTool(name, input) {
  input = input || {};
  const n = name || '';
  const lower = n.toLowerCase();
  const fp = input.file_path || input.notebook_path || input.path || null;
  switch (n) {
    case 'Read': return { category: 'read', label: `Reading ${base(fp)}`, file: fp, detail: fp };
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit':
      return { category: 'edit', label: `Editing ${base(fp)}`, file: fp,
        detail: input.old_string != null ? `- ${trunc(input.old_string, 1500)}\n+ ${trunc(input.new_string, 1500)}` : fp };
    case 'Write': return { category: 'write', label: `Writing ${base(fp)}`, file: fp, detail: trunc(input.content, 1500) };
    case 'Bash':
    case 'PowerShell':
      return { category: 'run', label: input.description ? oneLine(input.description, 90) : `Running: ${oneLine(input.command, 70)}`,
        detail: '$ ' + trunc(input.command, 1500) };
    case 'Grep': return { category: 'search', label: `Searching for "${oneLine(input.pattern, 50)}"`, detail: JSON.stringify(input) };
    case 'Glob': return { category: 'search', label: `Finding files ${oneLine(input.pattern, 50)}`, detail: JSON.stringify(input) };
    case 'WebSearch': return { category: 'web', label: `Searching the web: ${oneLine(input.query, 60)}`, detail: input.query };
    case 'WebFetch': return { category: 'web', label: `Reading ${host(input.url)}`, detail: input.url + (input.prompt ? '\n\n' + input.prompt : '') };
    case 'Agent':
    case 'Task':
      return { category: 'agent', label: `Delegating: ${oneLine(input.description || 'subagent', 70)}`, detail: trunc(input.prompt, 2000) };
    case 'Skill': return { category: 'other', label: `Using skill ${oneLine(input.skill, 50)}`, detail: input.args || '' };
    case 'AskUserQuestion': {
      const q = (input.questions && input.questions[0] && input.questions[0].question) || 'a question';
      return { category: 'ask', label: `Asking you: ${oneLine(q, 70)}`, detail: JSON.stringify(input.questions || input, null, 2) };
    }
    case 'ExitPlanMode': return { category: 'plan', label: 'Proposing a plan', detail: trunc(input.plan, 3000) };
    case 'EnterPlanMode': return { category: 'plan', label: 'Entering plan mode', detail: '' };
    case 'TodoWrite': return { category: 'plan', label: 'Updating the plan', detail: '' };
    case 'TaskCreate': return { category: 'plan', label: `Adding task: ${oneLine(input.subject || input.description, 60)}`, detail: '' };
    case 'TaskUpdate': return { category: 'plan', label: 'Updating a task', detail: '' };
    case 'ToolSearch': return { category: 'other', label: 'Loading tools', detail: input.query || '' };
    case 'mcp__ccd_turn__update_plan': return { category: 'plan', label: 'Updating the plan', detail: '' };
    case 'mcp__ccd_turn__wrap_up': return { category: 'say', label: `Wrapping up: ${oneLine(input.recap, 90)}`, detail: input.recap || '' };
  }
  if (lower.includes('browser') || lower.includes('chrome') || lower.includes('computer')) {
    const act = input.action || (input.actions ? `${input.actions.length} actions` : '') || input.url || n.split('__').pop();
    return { category: 'browser', label: `Browser: ${oneLine(act, 60)}`, detail: JSON.stringify(input).slice(0, 1500) };
  }
  if (n.startsWith('mcp__')) {
    const parts = n.split('__');
    return { category: 'other', label: `Calling ${parts.slice(2).join(' ') || n}`, detail: JSON.stringify(input).slice(0, 1500) };
  }
  return { category: 'other', label: `Using ${n}`, detail: JSON.stringify(input).slice(0, 1500) };
}

class Builder {
  constructor() {
    this.steps = [];
    this.byToolId = new Map();
    this.seenMsgUsage = new Set();
    this.tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    this.plan = null;
    this.tasks = []; // for TaskCreate/TaskUpdate style plans
    this.title = null;
    this.firstPrompt = null;
    this.lastPrompt = null;
    this.cwd = null;
    this.gitBranch = null;
    this.model = null;
    this.costUSD = null;
    this.startedAt = null;
    this.updatedAt = null;
    this.lastStopReason = null;
    this.seq = 0;
  }

  push(step) {
    step.id = step.id || `s${this.seq++}`;
    step.status = step.status || 'ok';
    step.file = step.file || null;
    step.plan = step.plan || null;
    step.agentId = step.agentId || null;
    step.durationMs = step.durationMs == null ? null : step.durationMs;
    step.detail = trunc(step.detail || '', MAX_DETAIL);
    this.steps.push(step);
    return step;
  }

  feedLine(line) {
    if (!line || !line.trim()) return;
    let o;
    try { o = JSON.parse(line); } catch { return; }
    this.feed(o);
  }

  feed(o) {
    const ts = o.timestamp || null;
    if (ts) {
      if (!this.startedAt) this.startedAt = ts;
      this.updatedAt = ts;
    }
    if (o.cwd && !this.cwd) this.cwd = o.cwd;
    if (o.gitBranch) this.gitBranch = o.gitBranch;

    switch (o.type) {
      case 'custom-title': if (o.customTitle) this.title = o.customTitle; return;
      case 'agent-name': if (o.agentName && !this.title) this.title = o.agentName; return;
      case 'summary': if (o.summary && !this.title) this.title = o.summary; return;
      case 'last-prompt': if (o.lastPrompt) this.lastPrompt = o.lastPrompt; return;
      case 'cost-state': if (typeof o.totalCostUSD === 'number') this.costUSD = o.totalCostUSD; return;
      case 'system':
        if (o.subtype === 'compact_boundary') this.push({ ts, kind: 'system', category: 'other', label: 'Context compacted', detail: '' });
        return;
      case 'user': return this.feedUser(o, ts);
      case 'assistant': return this.feedAssistant(o, ts);
      default: return;
    }
  }

  feedUser(o, ts) {
    if (o.isMeta) return;
    const c = o.message && o.message.content;
    if (typeof c === 'string') return this.userText(c, ts, o);
    if (!Array.isArray(c)) return;
    const texts = [];
    for (const b of c) {
      if (!b) continue;
      if (b.type === 'tool_result') this.toolResult(b, ts, o);
      else if (b.type === 'text') texts.push(b.text);
    }
    if (texts.length) this.userText(texts.join('\n'), ts, o);
  }

  userText(text, ts, o) {
    if (o && o.isCompactSummary) {
      this.push({ ts, kind: 'system', category: 'other', label: 'Resumed from a summary of earlier work', detail: trunc(text, 2000) });
      return;
    }
    if (/^This session is being continued from a previous conversation/.test(text)) {
      this.push({ ts, kind: 'system', category: 'other', label: 'Resumed from a summary of earlier work', detail: trunc(text, 2000) });
      return;
    }
    if (/^\[Request interrupted/.test(text)) {
      this.push({ ts, kind: 'system', category: 'other', label: 'You interrupted', detail: '' });
      return;
    }
    const clean = stripSystemTags(text);
    if (!clean) return;
    if (!this.firstPrompt) this.firstPrompt = clean;
    this.lastPrompt = clean;
    this.push({ ts, kind: 'user', category: 'prompt', label: oneLine(clean, 140), detail: clean });
  }

  feedAssistant(o, ts) {
    const m = o.message || {};
    if (m.model && m.model !== '<synthetic>') this.model = m.model;
    if (m.stop_reason) this.lastStopReason = m.stop_reason;
    if (m.usage && m.id && !this.seenMsgUsage.has(m.id)) {
      this.seenMsgUsage.add(m.id);
      this.tokens.input += m.usage.input_tokens || 0;
      this.tokens.output += m.usage.output_tokens || 0;
      this.tokens.cacheRead += m.usage.cache_read_input_tokens || 0;
      this.tokens.cacheWrite += m.usage.cache_creation_input_tokens || 0;
    }
    const c = Array.isArray(m.content) ? m.content : [];
    for (const b of c) {
      if (!b) continue;
      if (b.type === 'text' && b.text && b.text.trim()) {
        const firstLine = b.text.trim().split('\n').find(l => l.trim()) || '';
        this.push({ ts, kind: 'text', category: 'say', label: oneLine(firstLine.replace(/^[#>*\-\s]+/, ''), 140), detail: b.text });
      } else if (b.type === 'thinking') {
        const t = b.thinking || '';
        this.push({ ts, kind: 'thinking', category: 'think', label: t ? `Thinking: ${oneLine(t, 100)}` : 'Thinking', detail: t });
      } else if (b.type === 'tool_use') {
        this.toolUse(b, ts);
      }
    }
  }

  toolUse(b, ts) {
    const d = describeTool(b.name, b.input);
    const step = this.push({
      id: b.id, ts, kind: 'tool', tool: b.name, category: d.category, label: d.label || b.name,
      detail: d.detail || '', file: d.file || null, status: 'running',
    });
    this.byToolId.set(b.id, step);
    const plan = this.planFrom(b.name, b.input || {});
    if (plan) step.plan = plan;
  }

  planFrom(name, input) {
    if (name === 'TodoWrite' && Array.isArray(input.todos)) {
      this.plan = input.todos.map(t => ({ content: t.content || t.activeForm || '', status: t.status || 'pending' }));
      return clone(this.plan);
    }
    if (name === 'mcp__ccd_turn__update_plan') {
      if (Array.isArray(input.items)) {
        this.plan = input.items.map(t => ({ content: t.content || '', status: t.status || 'pending' }));
      } else if (this.plan) {
        const p = this.plan;
        if (input.advance) {
          const i = p.findIndex(t => t.status === 'in_progress');
          if (i >= 0) p[i].status = 'completed';
          const j = p.findIndex(t => t.status === 'pending');
          if (j >= 0) p[j].status = 'in_progress';
        }
        if (Array.isArray(input.done)) for (const k of input.done) if (p[k - 1]) p[k - 1].status = 'completed';
        if (typeof input.start === 'number' && p[input.start - 1]) {
          for (const t of p) if (t.status === 'in_progress') t.status = 'pending';
          p[input.start - 1].status = 'in_progress';
        }
      } else return null;
      return clone(this.plan);
    }
    if (name === 'TaskCreate') {
      this.tasks.push({ id: String(this.tasks.length + 1), content: input.subject || input.description || '', status: 'pending' });
      this.plan = this.tasks.map(t => ({ content: t.content, status: t.status }));
      return clone(this.plan);
    }
    if (name === 'TaskUpdate') {
      const t = this.tasks.find(x => x.id === String(input.taskId));
      if (t) {
        if (input.status === 'deleted') this.tasks.splice(this.tasks.indexOf(t), 1);
        else if (input.status) t.status = input.status;
        if (input.subject) t.content = input.subject;
      }
      this.plan = this.tasks.map(x => ({ content: x.content, status: x.status }));
      return clone(this.plan);
    }
    return null;
  }

  toolResult(b, ts, o) {
    const step = this.byToolId.get(b.tool_use_id);
    if (!step) return;
    step.status = b.is_error ? 'error' : 'ok';
    if (ts && step.ts) step.durationMs = Math.max(0, Date.parse(ts) - Date.parse(step.ts));
    const r = resultText(b.content);
    if (r && step.category !== 'think') {
      const room = MAX_DETAIL - step.detail.length - 4;
      if (room > 200) step.detail = step.detail + (step.detail ? '\n\n→ ' : '→ ') + trunc(r, room);
    }
    // Agent tool results carry the subagent id
    if (step.category === 'agent' && o && o.toolUseResult && o.toolUseResult.agentId) {
      step.agentId = step.agentId || o.toolUseResult.agentId;
    }
  }

  // status heuristic for the main thread
  status(mtimeMs) {
    const age = Date.now() - mtimeMs;
    const last = this.steps[this.steps.length - 1];
    const running = this.steps.slice(-30).filter(s => s.status === 'running' && s.kind === 'tool');
    if (running.some(s => s.category === 'ask')) return 'waiting';
    if (age < 8000) return 'working';
    if (running.length && age < 10 * 60 * 1000) {
      // a tool waiting long with no file activity is usually a permission prompt
      return age > 45000 && !running.some(s => s.category === 'run' || s.category === 'agent') ? 'waiting' : 'working';
    }
    if (last && last.kind === 'user' && age < 5 * 60 * 1000) return 'working';
    return 'idle';
  }
}

function clone(x) { return JSON.parse(JSON.stringify(x)); }

module.exports = { Builder, describeTool, stripSystemTags, base };
