# skillhub

skillhub is a cross-platform desktop app for discovering, auditing, toggling, and scaffolding AI agent skills across **GitHub Copilot CLI**, **OpenAI Codex**, and **Claude Code**.

## Current status

This repository is currently **developer-first**:

- the Tauri desktop app is implemented and runnable locally
- real local filesystem scanning works in the desktop runtime
- Claude Code global command/skill toggling is implemented
- packaged installers are **not** published yet

If you just want to explore the UI in a browser, you can run the Vite preview. If you want real filesystem discovery and toggle actions, run the Tauri desktop app.

## Features available today

- Horizontal manage view for CLIs, skills, and settings
- Integrations tab for adapter diagnostics
- MCP tab for discovered tool servers and config sources
- Claude Code toggle action for global commands and skills
- Scaffold preview for new skills and commands
- Rust backend inventory scan for user-level skill and MCP locations
- Vitest coverage for inventory summary and scaffold helpers

## Supported agent locations

### GitHub Copilot CLI

- Personal skills: `~/.copilot/skills/<skill>/SKILL.md`
- Project skills: `<workspace>/.github/skills/<skill>/SKILL.md`
- MCP config: `~/.copilot/mcp-config.json`

### OpenAI Codex

- Personal skills: `~/.codex/skills/<skill>/SKILL.md`
- Project skills: `<workspace>/.codex/skills/<skill>/SKILL.md`
- MCP config: `~/.codex/config.toml`

### Claude Code

- Personal commands: `~/.claude/commands/<command>.md`
- Personal skills: `~/.claude/skills/<skill>/SKILL.md`
- Project commands: `<workspace>/.claude/commands/<command>.md`
- MCP config: `~/.claude/.mcp.json` and `~/.claude.json`
- Disabled asset storage for app-managed toggles: `~/.claude/.ai-skill-manager/disabled`

## Tech stack

- **Desktop shell:** Tauri 2 + Rust
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4
- **Domain validation:** Zod
- **Data fetching:** TanStack Query
- **Testing:** Vitest + Testing Library

## Quick start

```bash
npm install
npm run tauri:dev
```

If you only want to preview the React UI without the native backend:

```bash
npm install
npm run dev
```

## Platform setup

### Windows

Install these first:

- Node.js LTS
- Rust via `rustup`
- Visual Studio Build Tools with:
  - **Desktop development with C++**
  - Windows 10/11 SDK
- Microsoft Edge WebView2 runtime (usually already present on Windows 11)

Recommended setup flow:

```powershell
winget install OpenJS.NodeJS.LTS
winget install Rustlang.Rustup
```

Then install Visual Studio Build Tools and select the C++ desktop workload.

Run the app:

```powershell
npm install
npm run tauri:dev
```

### macOS (Intel and Apple Silicon)

skillhub should work on both Intel Macs and Apple Silicon Macs. Tauri builds natively for the architecture you run on.

Install these first:

- Xcode Command Line Tools
- Node.js LTS
- Rust via `rustup`

Recommended setup flow:

```bash
xcode-select --install
brew install node
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

Then restart your shell and run:

```bash
npm install
npm run tauri:dev
```

### Linux

Install Node.js LTS and Rust first, then the Tauri system dependencies for your distro.

#### Arch / Manjaro / Manjaro i3

```bash
sudo pacman -Syu
sudo pacman -S --needed \
  webkit2gtk-4.1 \
  base-devel \
  openssl \
  appmenu-gtk-module \
  libappindicator-gtk3 \
  librsvg \
  xdotool \
  nodejs \
  npm

curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
```

Then run:

```bash
npm install
npm run tauri:dev
```

## Development workflow

### Run the desktop app

```bash
npm run tauri:dev
```

### Run the web-only UI

```bash
npm run dev
```

### Validate changes

```bash
npm run lint
npm run test:run
npm run build
```

## Claude toggle behavior

When you disable a Claude Code global command or skill in the app, skillhub moves it out of Claude's live folders into:

```text
~/.claude/.ai-skill-manager/disabled
```

To make an already-running Claude session notice the change, run `/reload` inside Claude Code or restart that Claude session.

## Notes

- Workspace / repo-local scanning is not implemented yet
- Copilot and Codex toggle/install flows are still pending
- The current app is local-first and does not sync state to a cloud service

## Roadmap

- Add workspace folder management and scan project-local skills plus project MCP configs
- Expand the new Claude toggle flow to Copilot and Codex, then add install actions
- Persist inventory, settings, and operation history in SQLite
- Execute build and validation commands from the app
