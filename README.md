# Agentscope

**See what your Claude Code agent is doing — live.**

Claude Code shows its work as a wall of scrolling terminal text. Agentscope turns it into a live mission-control view: what the agent is doing right now, its plan, every file it touches, the subagents it spawns, and what it all costs. Then export any session as a single shareable replay file.

- **Zero config.** No hooks, no API key, no login. It reads the transcripts Claude Code already writes to `~/.claude/projects`.
- **Zero dependencies.** One Node script. Nothing slows your agent down.
- **Local only.** Binds to `127.0.0.1`. Your transcripts never leave your machine unless you export a replay.

## Run it

Needs Node 18+.

```bash
npx github:VaishnuvT/agentscope
```

Or clone it and run `node server.js`.

It opens `http://localhost:4317`. Start (or keep using) Claude Code in another window and watch it update.

Options: `--port 4318`, `--no-open`, `--claude-dir <path>` (defaults to `$CLAUDE_CONFIG_DIR` or `~/.claude`).

## What you see

| View | What it shows |
| --- | --- |
| Now | The step the agent is on right now, and what you last asked |
| Storyboard | Every step as a plain-language timeline, grouped by your prompts |
| Plan | The agent's todo list with progress |
| Subagents | Who spawned whom, and which are still running |
| File map | Every file read, edited or written, grouped by folder |
| Export replay | One self-contained HTML file with playback controls, to share |

**Heads up before you share a replay:** it contains your prompts, file paths, command output and code snippets from that session. Skim it first.

## How it works

`server.js` tails the session JSONL files incrementally, `lib/parse.js` turns each entry into a normalized step (`Reading auth.ts`, `Running: npm test`, `Delegating: build the UI`), and the browser UI in `public/` gets updates over Server-Sent Events.

## Roadmap

- One-line AI summaries per turn (opt-in, Haiku)
- Hooks for instant events and permission-prompt detection
- Codex and Gemini CLI adapters
- Browser extension for claude.ai and ChatGPT
- Hosted replay links

MIT license.
