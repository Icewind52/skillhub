import type { InventorySnapshot, SkillRecord, SkillToggleResult } from './types'

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

async function invokeTauri<T>(command: string, payload?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<T>(command, payload)
}

export async function loadInventorySnapshot(): Promise<InventorySnapshot> {
  if (!isTauriRuntime()) {
    return buildPreviewSnapshot()
  }

  try {
    return await invokeTauri<InventorySnapshot>('get_inventory_snapshot')
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return buildPreviewSnapshot(`Falling back to preview inventory because the Tauri backend was unavailable: ${reason}`)
  }
}

export async function toggleClaudeSkill(skill: SkillRecord): Promise<SkillToggleResult> {
  if (!isTauriRuntime()) {
    throw new Error('Claude toggles require the desktop Tauri runtime.')
  }

  if (skill.cli !== 'claude') {
    throw new Error('Only Claude Code skills can be toggled right now.')
  }

  if (skill.kind !== 'command' && skill.kind !== 'skill') {
    throw new Error('Claude toggle only supports command and skill assets right now.')
  }

  return invokeTauri<SkillToggleResult>('toggle_claude_skill', {
    request: {
      id: skill.id,
      cli: skill.cli,
      kind: skill.kind,
      enabledState: skill.enabledState,
      location: skill.location,
    },
  })
}

function buildPreviewSnapshot(extraRecommendation?: string): InventorySnapshot {
  const recommendations = [
    'Add workspace folder support so repo-local skills and commands can be scanned alongside personal assets.',
    'Claude toggle is the first filesystem action shipped; next wire install, toggle, and uninstall actions for the remaining adapters.',
    'Persist inventory snapshots and operation history in SQLite so manual CLI changes are easy to audit.',
  ]

  if (extraRecommendation) {
    recommendations.unshift(extraRecommendation)
  }

  const home = '~'

  return {
    platform: typeof navigator === 'undefined' ? 'web-preview' : navigator.platform || 'web-preview',
    generatedAt: new Date().toISOString(),
    runtimeMode: 'web-preview',
    clis: [
      {
        cli: 'copilot',
        displayName: 'GitHub Copilot CLI',
        detected: true,
        runtimeDetected: false,
        installedCount: 2,
        toggleModel: 'native',
        scopeRoots: [
          { label: 'Personal skills', path: `${home}/.copilot/skills`, scope: 'global', exists: true },
          { label: 'Project skills', path: '<workspace>/.github/skills', scope: 'project', exists: false },
        ],
        nativeCommands: ['/skills list', '/skills', '/skills info'],
        notes: ['Uses the official GitHub skill format with SKILL.md frontmatter.'],
      },
      {
        cli: 'codex',
        displayName: 'OpenAI Codex',
        detected: true,
        runtimeDetected: false,
        installedCount: 1,
        toggleModel: 'filesystem',
        scopeRoots: [
          { label: 'Personal skills', path: `${home}/.codex/skills`, scope: 'global', exists: true },
          { label: 'Project skills', path: '<workspace>/.codex/skills', scope: 'project', exists: false },
        ],
        nativeCommands: ['codex', 'codex exec'],
        notes: ['Codex ships skill examples in the open-source repository and works best with folder-based SKILL.md assets.'],
      },
      {
        cli: 'claude',
        displayName: 'Claude Code',
        detected: true,
        runtimeDetected: false,
        installedCount: 2,
        toggleModel: 'filesystem',
        scopeRoots: [
          { label: 'Personal commands', path: `${home}/.claude/commands`, scope: 'global', exists: true },
          { label: 'Personal skills', path: `${home}/.claude/skills`, scope: 'global', exists: false },
          { label: 'Project commands', path: '<workspace>/.claude/commands', scope: 'project', exists: false },
        ],
        nativeCommands: ['/reload'],
        notes: ['This adapter normalizes both Claude custom commands and skill folders into one inventory model.'],
      },
    ],
    skills: [
      {
        id: 'copilot::skill::global::github-actions-failure-debugging',
        cli: 'copilot',
        kind: 'skill',
        displayName: 'GitHub Actions Failure Debugging',
        description: 'Guides debugging of failing workflow runs with log inspection and reproduction steps.',
        enabledState: 'unknown',
        health: 'healthy',
        source: 'global',
        location: `${home}/.copilot/skills/github-actions-failure-debugging`,
        manifestPath: `${home}/.copilot/skills/github-actions-failure-debugging/SKILL.md`,
        notes: ['Preview data uses the official GitHub skill directory layout.'],
        tags: ['ci', 'debugging'],
      },
      {
        id: 'copilot::skill::global::webapp-testing',
        cli: 'copilot',
        kind: 'skill',
        displayName: 'Webapp Testing',
        description: 'Suggests focused browser, API, and regression testing steps for frontend changes.',
        enabledState: 'enabled',
        health: 'healthy',
        source: 'global',
        location: `${home}/.copilot/skills/webapp-testing`,
        manifestPath: `${home}/.copilot/skills/webapp-testing/SKILL.md`,
        notes: ['Enabled state shown here is preview-only; the real CLI can manage toggles natively.'],
        tags: ['frontend', 'testing'],
      },
      {
        id: 'codex::skill::global::babysit-pr',
        cli: 'codex',
        kind: 'skill',
        displayName: 'PR Babysitter',
        description: 'Continuously monitors pull requests, CI, and review comments until the branch is ready to merge.',
        enabledState: 'enabled',
        health: 'healthy',
        source: 'global',
        location: `${home}/.codex/skills/babysit-pr`,
        manifestPath: `${home}/.codex/skills/babysit-pr/SKILL.md`,
        notes: ['Derived from the Codex open-source repository examples.'],
        tags: ['github', 'automation'],
      },
      {
        id: 'claude::command::global::review',
        cli: 'claude',
        kind: 'command',
        displayName: 'Review',
        description: 'Runs a consistent review workflow for local changes and summarizes high-signal issues.',
        enabledState: 'enabled',
        health: 'healthy',
        source: 'global',
        location: `${home}/.claude/commands/review.md`,
        manifestPath: `${home}/.claude/commands/review.md`,
        notes: ['Claude command markdown is normalized to the same skill inventory model.'],
        tags: ['review', 'workflow'],
      },
      {
        id: 'claude::command::global::release-checklist',
        cli: 'claude',
        kind: 'command',
        displayName: 'Release Checklist',
        description: 'Walks through release readiness checks before publishing a build.',
        enabledState: 'enabled',
        health: 'warning',
        source: 'global',
        location: `${home}/.claude/commands/release-checklist.md`,
        manifestPath: `${home}/.claude/commands/release-checklist.md`,
        notes: ['Preview marks this command with a warning to demonstrate health surfacing.'],
        tags: ['release', 'ops'],
      },
    ],
    mcpConfigs: [
      {
        id: 'copilot::global-mcp',
        cli: 'copilot',
        label: 'Global MCP config',
        path: `${home}/.copilot/mcp-config.json`,
        scope: 'global',
        format: 'json',
        exists: true,
      },
      {
        id: 'codex::global-mcp',
        cli: 'codex',
        label: 'Global Codex config',
        path: `${home}/.codex/config.toml`,
        scope: 'global',
        format: 'toml',
        exists: true,
      },
      {
        id: 'claude::global-mcp',
        cli: 'claude',
        label: 'Global Claude MCP config',
        path: `${home}/.claude/.mcp.json`,
        scope: 'global',
        format: 'json',
        exists: true,
      },
    ],
    mcpServers: [
      {
        id: 'copilot::playwright',
        cli: 'copilot',
        displayName: 'Playwright',
        transport: 'local',
        source: 'global',
        configPath: `${home}/.copilot/mcp-config.json`,
        enabledState: 'enabled',
        health: 'healthy',
        command: 'npx',
        argsCount: 1,
        notes: ['Preview MCP server discovered from the Copilot MCP config.'],
      },
      {
        id: 'codex::azure-mcp-server',
        cli: 'codex',
        displayName: 'Azure MCP Server',
        transport: 'local',
        source: 'global',
        configPath: `${home}/.codex/config.toml`,
        enabledState: 'enabled',
        health: 'healthy',
        command: 'npx',
        argsCount: 4,
        notes: ['Codex MCP servers come from config.toml [mcp_servers.<name>] sections.'],
      },
      {
        id: 'claude::linear-server',
        cli: 'claude',
        displayName: 'Linear Server',
        transport: 'http',
        source: 'global',
        configPath: `${home}/.claude/.mcp.json`,
        enabledState: 'enabled',
        health: 'healthy',
        endpoint: 'https://mcp.linear.app/mcp',
        argsCount: 0,
        notes: ['Claude MCP servers commonly live in .claude/.mcp.json or .claude.json.'],
      },
    ],
    adapterCapabilities: [
      {
        cli: 'copilot',
        displayName: 'GitHub Copilot CLI',
        supportedKinds: ['skill'],
        toggleMode: 'native',
        defaultRoots: [`${home}/.copilot/skills`, '<workspace>/.github/skills'],
        notes: ['Native CLI commands can list, inspect, add, reload, and interactively enable or disable skills.'],
      },
      {
        cli: 'codex',
        displayName: 'OpenAI Codex',
        supportedKinds: ['skill', 'prompt'],
        toggleMode: 'filesystem',
        defaultRoots: [`${home}/.codex/skills`, '<workspace>/.codex/skills'],
        notes: ['Skill presence is file-system driven today, so toggle flows likely map to move/disable semantics.'],
      },
      {
        cli: 'claude',
        displayName: 'Claude Code',
        supportedKinds: ['command', 'skill'],
        toggleMode: 'filesystem',
        defaultRoots: [`${home}/.claude/commands`, `${home}/.claude/skills`, '<workspace>/.claude/commands'],
        notes: ['Normalize both markdown commands and skill folders under one adapter so the desktop UI stays consistent.'],
      },
    ],
    recommendations,
  }
}
