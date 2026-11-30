export type Category =
  | 'read' | 'edit' | 'write' | 'run' | 'search' | 'web'
  | 'plan' | 'agent' | 'browser' | 'ask' | 'other'

export type Step = {
  id: string
  label: string
  category: Category
  status: 'running' | 'ok' | 'error'
  agentId: string | null
  startedAt: number
  file: string | null
}

export type PlanItem = { content: string; status: 'pending' | 'in_progress' | 'completed' }

export type Agent = {
  id: string
  toolUseId: string
  description: string
  type: string
  status: 'running' | 'done' | 'failed'
  steps: number
  current: string | null
}

export type FileTouch = { path: string; reads: number; edits: number; writes: number; last: number }

declare module 'claude-code' {
  interface PluginState {
    agentscope: {
      steps: Shaped<Step[]>
      plan: Shaped<PlanItem[]>
      agents: Shaped<Agent[]>
      files: Shaped<FileTouch[]>
      prompt: string | null
      turnId: string | null
      view: 'now' | 'files'
    }
  }
}
