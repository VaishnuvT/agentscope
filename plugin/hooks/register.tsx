import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, ToolCallInput } from 'claude-code'

import type { Agent, Category, FileTouch, PlanItem, Step } from '../types'

// Agentscope: a live, clickable view of what Claude is doing, inside Claude.

const PANE = 'agentscope'
const MAX_STEPS = 300

const steps = atom({ plugin: 'agentscope', key: 'steps' } as const, [], { shape: 'steps-1' })
const plan = atom({ plugin: 'agentscope', key: 'plan' } as const, [], { shape: 'plan-1' })
const agents = atom({ plugin: 'agentscope', key: 'agents' } as const, [], { shape: 'agents-1' })
const files = atom({ plugin: 'agentscope', key: 'files' } as const, [], { shape: 'files-1' })
const prompt = atom({ plugin: 'agentscope', key: 'prompt' } as const, null)
const turnId = atom({ plugin: 'agentscope', key: 'turnId' } as const, null)
const view = atom({ plugin: 'agentscope', key: 'view' } as const, 'now')

// ---------- turning a tool call into plain language ----------

type Args = Record<string, unknown>
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : JSON.stringify(v))
const short = (v: unknown, n: number): string => {
  const s = str(v).replace(/\s+/g, ' ').trim()
  return s.length > n ? s.slice(0, n - 1) + '…' : s
}
const base = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? p
const host = (u: string): string => {
  const m = /^[a-z]+:\/\/([^/]+)/i.exec(u)
  return m?.[1] ?? short(u, 40)
}

type Described = { category: Category; label: string; file: string | null }

function describe(tool: string, a: Args): Described {
  const fp = str(a.file_path || a.notebook_path || a.path) || null
  switch (tool) {
    case 'Read': return { category: 'read', label: `Reading ${base(fp ?? '')}`, file: fp }
    case 'Edit':
    case 'MultiEdit':
    case 'NotebookEdit': return { category: 'edit', label: `Editing ${base(fp ?? '')}`, file: fp }
    case 'Write': return { category: 'write', label: `Writing ${base(fp ?? '')}`, file: fp }
    case 'Bash':
    case 'PowerShell':
      return { category: 'run', label: a.description ? short(a.description, 70) : `Running ${short(a.command, 60)}`, file: null }
    case 'Grep': return { category: 'search', label: `Searching for "${short(a.pattern, 40)}"`, file: null }
    case 'Glob': return { category: 'search', label: `Finding files ${short(a.pattern, 40)}`, file: null }
    case 'WebSearch': return { category: 'web', label: `Searching the web: ${short(a.query, 50)}`, file: null }
    case 'WebFetch': return { category: 'web', label: `Reading ${host(str(a.url))}`, file: null }
    case 'Agent':
    case 'Task': return { category: 'agent', label: `Delegating: ${short(a.description, 60)}`, file: null }
    case 'AskUserQuestion': return { category: 'ask', label: 'Asking you a question', file: null }
    case 'TodoWrite':
    case 'TaskCreate':
    case 'TaskUpdate':
    case 'mcp__ccd_turn__update_plan': return { category: 'plan', label: 'Updating the plan', file: null }
    case 'ExitPlanMode': return { category: 'plan', label: 'Proposing a plan', file: null }
    case 'Skill': return { category: 'other', label: `Using skill ${short(a.skill, 40)}`, file: null }
    case 'ToolSearch': return { category: 'other', label: 'Loading tools', file: null }
    case 'mcp__ccd_turn__wrap_up': return { category: 'other', label: 'Wrapping up', file: null }
  }
  const lower = tool.toLowerCase()
  if (lower.includes('browser') || lower.includes('chrome') || lower.includes('computer')) {
    return { category: 'browser', label: `Browser: ${short(a.action || a.url || tool.split('__').pop(), 50)}`, file: null }
  }
  if (tool.startsWith('mcp__')) return { category: 'other', label: `Calling ${tool.split('__').slice(2).join(' ')}`, file: null }
  return { category: 'other', label: `Using ${tool}`, file: null }
}

const planStatus = (s: unknown): PlanItem['status'] =>
  s === 'completed' || s === 'in_progress' ? s : 'pending'

function nextPlan(tool: string, a: Args, cur: PlanItem[]): PlanItem[] | null {
  if (tool === 'TodoWrite' && Array.isArray(a.todos)) {
    return a.todos.map((t: Args) => ({ content: str(t.content || t.activeForm), status: planStatus(t.status) }))
  }
  if (tool === 'mcp__ccd_turn__update_plan') {
    if (Array.isArray(a.items)) return a.items.map((t: Args) => ({ content: str(t.content), status: planStatus(t.status) }))
    const p = cur.map(t => ({ ...t }))
    if (a.advance) {
      const i = p.findIndex(t => t.status === 'in_progress')
      const pi = p.at(i)
      if (i >= 0 && pi) p.splice(i, 1, { ...pi, status: 'completed' })
      const j = p.findIndex(t => t.status === 'pending')
      const pj = p.at(j)
      if (j >= 0 && pj) p.splice(j, 1, { ...pj, status: 'in_progress' })
    }
    if (Array.isArray(a.done)) for (const k of a.done) if (typeof k === 'number' && p.at(k - 1)) p.splice(k - 1, 1, { ...p.at(k - 1)!, status: 'completed' })
    if (typeof a.start === 'number' && p.at(a.start - 1)) {
      for (let k = 0; k < p.length; k++) if (p.at(k)!.status === 'in_progress') p.splice(k, 1, { ...p.at(k)!, status: 'pending' })
      p.splice(a.start - 1, 1, { ...p.at(a.start - 1)!, status: 'in_progress' })
    }
    return p
  }
  if (tool === 'TaskCreate') return [...cur, { content: str(a.subject || a.description), status: 'pending' }]
  if (tool === 'TaskUpdate') {
    const idx = Number(a.taskId) - 1
    const item = cur.at(idx)
    if (!item || idx < 0) return null
    const p = [...cur]
    if (a.status === 'deleted') p.splice(idx, 1)
    else p.splice(idx, 1, { content: a.subject ? str(a.subject) : item.content, status: a.status ? planStatus(a.status) : item.status })
    return p
  }
  return null
}

const ICON: Record<Category, string> = {
  read: '◇', edit: '✎', write: '✚', run: '▸', search: '⌕', web: '◎',
  plan: '☰', agent: '⧉', browser: '▣', ask: '?', other: '·',
}

// ---------- recording a tool call ----------

async function before($: EngineInterface, e: ToolCallInput): Promise<Step> {
  const a = e as unknown as Args
  const d = describe(e.tool, a)
  const now = await $.clock.now()
  const agentId = e.agentId ?? null
  const step: Step = {
    id: e.tool_use_id ?? `t${now}`, label: d.label, category: d.category,
    status: 'running', agentId, startedAt: now, file: d.file,
  }
  await update($, steps, list => [...list, step].slice(-MAX_STEPS))

  if (agentId) {
    await update($, agents, list => list.map(x => (x.id === agentId ? { ...x, steps: x.steps + 1, current: d.label } : x)))
  } else {
    const cur = await read($, plan)
    const p = nextPlan(e.tool, a, cur)
    if (p) await update($, plan, () => p)
    const done = (p ?? cur).filter(t => t.status === 'completed').length
    const total = (p ?? cur).length
    $.ui.status(`◉ ${d.label}${total ? ` · plan ${done}/${total}` : ''}`)
  }

  if (d.file) {
    const path = d.file
    await update($, files, list => {
      const old = list.find(f => f.path === path) ?? { path, reads: 0, edits: 0, writes: 0, last: now }
      const f: FileTouch = {
        ...old, last: now,
        reads: old.reads + (d.category === 'read' ? 1 : 0),
        edits: old.edits + (d.category === 'edit' ? 1 : 0),
        writes: old.writes + (d.category === 'write' ? 1 : 0),
      }
      return [...list.filter(x => x.path !== path), f].slice(-100)
    })
  }
  return step
}

// ---------- the module ----------

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'scope', description: 'Open the Agentscope panel: what Claude is doing, live' })
    void $.ui.open({ id: PANE, title: 'Agentscope' })
    return next(e)
  })

  on('command.run', { command: 'scope' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Agentscope' })
    return { text: 'Agentscope panel opened.' }
  })

  on('prompt.submit', async ($, e, next) => {
    if (!e.command && !e.isMeta && e.text.trim()) {
      const text = e.text.trim()
      await update($, prompt, () => text).catch(() => undefined)
    }
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await update($, turnId, () => e.turnId)
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const agentId = e.agentId
    if (agentId === undefined) {
      await update($, turnId, () => null)
      $.ui.status(undefined)
    } else {
      const failed = e.reason === 'error' || e.reason === 'aborted'
      await update($, agents, list =>
        list.map(x => (x.id === agentId ? { ...x, status: failed ? 'failed' : 'done', current: null } : x)))
    }
    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    const r = await next(e)
    const id = r.agentId ?? e.tool_use_id
    const agent: Agent = {
      id, toolUseId: e.tool_use_id, description: e.description || 'Subagent',
      type: e.subagentType ?? 'agent', status: 'running', steps: 0, current: null,
    }
    await update($, agents, list => [...list.filter(x => x.id !== id), agent].slice(-30)).catch(() => undefined)
    return r
  })

  on('tool.call', async ($, e, next) => {
    // Bookkeeping never blocks or breaks the tool call: any failure stays inside the panel.
    const step = await before($, e).catch(() => null)
    const r = await next(e)
    if (step) {
      const failed = 'deny' in r && r.deny !== undefined ? true : r.isError === true
      await update($, steps, list => list.map(s => (s.id === step.id ? { ...s, status: failed ? 'error' : 'ok' } : s)))
        .catch(() => undefined)
    }
    return r
  })


  // ---------- the band above the prompt ----------

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const running = await read($, turnId)
    if (!running || e.props.hasSurvey) return next(e)
    const list = await read($, steps)
    const last = [...list].reverse().find(s => !s.agentId)
    const p = await read($, plan)
    const busy = (await read($, agents)).filter(x => x.status === 'running').length
    const { Box, Text } = $.ui.resolve(e)
    return (
      <Box gap={1}>
        <Text color="green">◉</Text>
        <Text wrap="truncate">{last ? last.label : 'Thinking'}</Text>
        {p.length > 0 && <Text dimColor>· plan {p.filter(t => t.status === 'completed').length}/{p.length}</Text>}
        {busy > 0 && <Text dimColor>· {busy} subagent{busy === 1 ? '' : 's'} running</Text>}
      </Box>
    )
  })

  // ---------- the panel ----------

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button, Progress } = $.ui.resolve(e)
    const list = await read($, steps)
    const p = await read($, plan)
    const ag = await read($, agents)
    const fs = await read($, files)
    const asked = await read($, prompt)
    const running = await read($, turnId)
    const tab = await read($, view)
    const rows = e.props.scroll?.bodyRows ?? e.viewport?.rows ?? 30
    const glance = e.props.placement === 'widget'

    const mainSteps = list.filter(s => !s.agentId)
    const last = mainSteps.at(-1)
    const done = p.filter(t => t.status === 'completed').length
    const ask = (text: string) => () => $.prompt.submit({ text })

    if (glance) {
      return (
        <Box flexDirection="column">
          <Text bold>{running ? '◉ Working' : '○ Idle'}</Text>
          <Text wrap="truncate">{last ? last.label : 'Waiting for your first prompt'}</Text>
          {p.length > 0 && <Progress label="Plan" value={done} max={p.length} valueText={`${done}/${p.length}`} />}
        </Box>
      )
    }

    const now = (
      <Box flexDirection="column" gap={0}>
        <Text dimColor size="caption">{running ? '◉ WORKING NOW' : '○ IDLE'}</Text>
        <Text bold size="heading" wrap="wrap" maxLines={2}>
          {last ? `${ICON[last.category]} ${last.label}` : 'Send Claude a prompt to get started'}
        </Text>
        {asked && <Text dimColor wrap="truncate">You asked: {asked.replace(/\s+/g, ' ')}</Text>}
      </Box>
    )

    const controls = (
      <Box gap={1} flexWrap="wrap">
        {running && (
          <Button key="stop" label="Stop" hotkey="s"
            onPress={async () => { const id = await read($, turnId); if (id) await $.turn.abort({ turnId: id }) }} />
        )}
        <Button key="status" label="What are you doing?" hotkey="w"
          onPress={ask('In 2-3 short sentences: what are you doing right now, why, and what comes next?')} />
        {last && (
          <Button key="explain" label="Explain last step" hotkey="e"
            onPress={ask(`Explain in plain language why you did this step: "${last.label}". Keep it short.`)} />
        )}
        {fs.some(f => f.edits + f.writes > 0) && (
          <Button key="review" label="Review my changes" hotkey="r"
            onPress={ask('Give me a short review of every file you changed this session: what changed and why, one line per file. Flag anything risky.')} />
        )}
      </Box>
    )

    const planView = p.length > 0 && (
      <Box flexDirection="column">
        <Progress label="Plan" value={done} max={p.length} valueText={`${done} of ${p.length} done`} />
        {p.map((t, i) =>
          t.status === 'completed' ? (
            <Text key={`p${i}`} dimColor strikethrough wrap="truncate">✓ {t.content}</Text>
          ) : t.status === 'in_progress' ? (
            <Text key={`p${i}`} bold color="cyan" wrap="truncate">▶ {t.content}</Text>
          ) : (
            <Button key={`p${i}`} plain label={`○ ${t.content}`}
              onPress={ask(`Do this plan step next: "${t.content}"`)} />
          ),
        )}
      </Box>
    )

    const agentView = ag.length > 0 && (
      <Box flexDirection="column">
        <Text dimColor size="caption">SUBAGENTS · {ag.filter(x => x.status === 'running').length} running</Text>
        {ag.slice(-6).map(x => (
          <Box key={x.id} flexDirection="column">
            <Text wrap="truncate" color={x.status === 'failed' ? 'red' : undefined}>
              {x.status === 'running' ? '◐' : x.status === 'done' ? '✓' : '✗'} {x.description}
              <Text dimColor> · {x.steps} steps</Text>
            </Text>
            {x.status === 'running' && x.current && <Text dimColor wrap="truncate">   ↳ {x.current}</Text>}
          </Box>
        ))}
      </Box>
    )

    const errors = mainSteps.filter(s => s.status === 'error').slice(-2)
    const room = Math.max(4, rows - 14 - p.length - Math.min(ag.length, 6) * 2)
    const recent = mainSteps.slice(-room)
    const stepView = (
      <Box flexDirection="column">
        <Text dimColor size="caption">STEPS · {mainSteps.length}</Text>
        {recent.length === 0 && <Text dimColor>No steps yet.</Text>}
        {recent.map(s => (
          <Text key={s.id} wrap="truncate" dimColor={s.status === 'ok'} color={s.status === 'error' ? 'red' : undefined}>
            {s.status === 'running' ? '◐' : s.status === 'error' ? '✗' : ICON[s.category]} {s.label}
          </Text>
        ))}
        {errors.map(s => (
          <Button key={`fix-${s.id}`} label={`Fix: ${s.label}`}
            onPress={ask(`This step failed: "${s.label}". Explain why in one sentence, then fix it.`)} />
        ))}
      </Box>
    )

    const sorted = [...fs].sort((x, y) => y.last - x.last)
    const fileView = (
      <Box flexDirection="column">
        <Text dimColor size="caption">FILES TOUCHED · {fs.length}</Text>
        {sorted.length === 0 && <Text dimColor>No files touched yet.</Text>}
        {sorted.slice(0, Math.max(5, rows - 8)).map(f => (
          <Button key={f.path} plain
            label={`${base(f.path)}  ${f.reads ? `R${f.reads} ` : ''}${f.edits ? `E${f.edits} ` : ''}${f.writes ? `W${f.writes}` : ''}`}
            onPress={ask(`Briefly explain what ${f.path} does and what you changed in it, if anything.`)} />
        ))}
      </Box>
    )

    return (
      <Box flexDirection="column" gap={1}>
        <Box gap={1}>
          <Button key="tab-now" plain label={tab === 'now' ? '[Live]' : 'Live'} onPress={() => update($, view, () => 'now')} />
          <Button key="tab-files" plain label={tab === 'files' ? `[Files ${fs.length}]` : `Files ${fs.length}`} onPress={() => update($, view, () => 'files')} />
        </Box>
        {tab === 'files' ? fileView : (
          <Box flexDirection="column" gap={1}>
            {now}
            {controls}
            {planView}
            {agentView}
            {stepView}
          </Box>
        )}
      </Box>
    )
  })
}
