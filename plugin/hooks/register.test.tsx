import { expect, test } from 'claude-code/testing'

const PANE = {
  plugin: 'agentscope',
  component: 'Pane',
  requestId: 'agentscope',
  props: {
    title: 'Agentscope',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

test('the panel shows the current step and plan, and a plan item asks Claude', async ($, on) => {
  const sent: string[] = []
  on('command.register', () => ({ value: { command: 'scope' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.status', () => ({ value: undefined }))
  let t = 1000
  on('clock.now', () => ({ value: (t += 500) }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: {} }))
  on('prompt.submit', (_, e) => {
    sent.push(e.text)
    return { text: e.text }
  })

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({
    tool: 'TodoWrite',
    todos: [
      { content: 'Write the parser', status: 'completed', activeForm: 'x' },
      { content: 'Build the UI', status: 'in_progress', activeForm: 'x' },
      { content: 'Ship it', status: 'pending', activeForm: 'x' },
    ],
  })
  await $.tool.call({ tool: 'Edit', file_path: 'C:\\proj\\server.js', old_string: 'a', new_string: 'b', replace_all: false })

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ type: 'Text', text: /Editing server\.js/ }))?.text).toContain('Editing server.js')
    expect((await ui.find({ type: 'Text', text: /Build the UI/ }))?.text).toContain('Build the UI')
    await ui.unmount()
  }

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'p2' })
  expect(sent.some(t => t.includes('Do this plan step next: "Ship it"'))).toBe(true)
  await ui.unmount()
})
