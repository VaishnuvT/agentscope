# Agentscope

**See what your Claude Code agent is doing — live.**

Claude Code shows its work as a wall of scrolling terminal text. Agentscope turns it into a live mission-control view: what the agent is doing right now, its plan, every file it touches, the subagents it spawns, and what it all costs. Then export any session as a single shareable replay file.

- **Zero config.** No hooks, no API key, no login. It reads the transcripts Claude Code already writes to `~/.claude/projects`.
- **Zero dependencies.** One Node script. Nothing slows your agent down.
- **Local only.** Binds to `127.0.0.1`. Your transcripts never leave your machine unless you export a replay.

## Inside Claude: the Agentscope panel (recommended)

A live, clickable panel that sits right beside the chat in Claude Code (terminal and desktop app):

- **Now:** what Claude is doing this second, and what you asked.
- **Buttons that steer Claude:** Stop · What are you doing? · Explain last step · Review my changes.
- **Clickable plan:** click any unfinished step and Claude does it next.
- **Fix buttons** on failed steps, **subagents** with their current step, and a **Files** tab (click a file to have Claude explain it).
- A status row above the prompt box: `◉ Editing server.js · plan 3/6 · 2 subagents running`.

### Install

In a Claude Code terminal session, type:

```
/plugin install agentscope --marketplace VaishnuvT/agentscope
```

Answer `y` to add the marketplace, then press Enter to pick the user scope. Or from a shell:

```bash
claude plugin install agentscope --marketplace VaishnuvT/agentscope
```

In the desktop app: click **+** next to the prompt box → **Plugins** → **Add marketplace** → `VaishnuvT/agentscope` → **Add plugin**.

The panel opens by itself in new sessions. Type `/scope` to reopen it. In the terminal it docks beside the chat when the window is at least 110 columns wide in fullscreen; otherwise it sits above the prompt.

## Outside Claude: the web dashboard and replays

The web dashboard shows every session on your computer and exports shareable replays.

## Setup (about 2 minutes)

1. Install [Node.js](https://nodejs.org) 18 or newer. Check with `node -v`.
2. Have Claude Code installed and used at least once on this computer. Agentscope reads the session history Claude Code saves locally; it doesn't connect to anything online.
3. Run:

   ```bash
   npx github:VaishnuvT/agentscope
   ```

   Type `y` if npx asks to install it. Your browser opens `http://localhost:4317`.

No account, no API key, no config file. Or clone the repo and run `node server.js`.

## Using it

1. Keep Agentscope running, and use Claude Code as normal in another window (terminal or desktop app).
2. Pick a session in the left sidebar. A green dot means Claude is working on it right now.
3. Read the page:
   - **Top card:** what Claude is doing right now, and what you last asked.
   - **Middle:** every step so far. Click a row to see the command, the edit, or the output.
   - **Right side:** the plan checklist, the subagents, and the files touched.
4. **Watch replay** plays a session back like a video. **Export replay** downloads it as one HTML file you can send to someone.
5. Press Ctrl+C in the terminal to stop it.

You only see sessions from your own computer. To show someone a session, export a replay and send the file.

Options: `--port 4318` (if 4317 is in use), `--no-open`, `--claude-dir <path>` (defaults to `$CLAUDE_CONFIG_DIR` or `~/.claude`).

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
