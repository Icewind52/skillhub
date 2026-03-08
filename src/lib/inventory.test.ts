import { describe, expect, it } from 'vitest'
import { buildSkillScaffoldPreview, slugifyName, summarizeSnapshot } from './inventory'
import type { InventorySnapshot } from './types'

const snapshot: InventorySnapshot = {
  platform: 'test-platform',
  generatedAt: '2026-03-08T00:00:00.000Z',
  runtimeMode: 'web-preview',
  clis: [
    {
      cli: 'copilot',
      displayName: 'GitHub Copilot CLI',
      detected: true,
      runtimeDetected: false,
      installedCount: 1,
      toggleModel: 'native',
      scopeRoots: [],
      nativeCommands: [],
      notes: [],
    },
    {
      cli: 'codex',
      displayName: 'OpenAI Codex',
      detected: false,
      runtimeDetected: false,
      installedCount: 0,
      toggleModel: 'filesystem',
      scopeRoots: [],
      nativeCommands: [],
      notes: [],
    },
  ],
  skills: [
    {
      id: 'copilot::release-review',
      cli: 'copilot',
      kind: 'skill',
      displayName: 'Release Review',
      description: 'Checks release readiness.',
      enabledState: 'enabled',
      health: 'healthy',
      source: 'global',
      location: '~/.copilot/skills/release-review',
      manifestPath: '~/.copilot/skills/release-review/SKILL.md',
      notes: [],
      tags: ['release'],
    },
    {
      id: 'codex::lint-watch',
      cli: 'codex',
      kind: 'skill',
      displayName: 'Lint Watch',
      description: 'Keeps lint running in watch mode.',
      enabledState: 'unknown',
      health: 'warning',
      source: 'global',
      location: '~/.codex/skills/lint-watch',
      manifestPath: '~/.codex/skills/lint-watch/SKILL.md',
      notes: [],
      tags: ['lint'],
    },
  ],
  mcpConfigs: [],
  mcpServers: [],
  adapterCapabilities: [],
  recommendations: [],
}

describe('slugifyName', () => {
  it('normalizes arbitrary labels into portable slugs', () => {
    expect(slugifyName(' Release Audit Helper ')).toBe('release-audit-helper')
  })
})

describe('summarizeSnapshot', () => {
  it('counts detected CLIs, enabled skills, and warnings', () => {
    expect(summarizeSnapshot(snapshot)).toEqual({
      detectedClis: 1,
      installed: 2,
      enabled: 1,
      warnings: 1,
    })
  })
})

describe('buildSkillScaffoldPreview', () => {
  it('creates folder-based SKILL.md previews for Copilot and Codex', () => {
    const preview = buildSkillScaffoldPreview({
      name: 'Release Audit Helper',
      description: 'checking release health and validating preflight automation',
      targets: ['copilot', 'codex'],
      kind: 'skill',
      scope: 'global',
    })

    expect(preview.slug).toBe('release-audit-helper')
    expect(preview.files.map((file) => file.path)).toEqual([
      '~/.copilot/skills/release-audit-helper/SKILL.md',
      '~/.codex/skills/release-audit-helper/SKILL.md',
    ])
    expect(preview.warnings).toEqual([])
  })

  it('uses markdown command files for Claude command previews', () => {
    const preview = buildSkillScaffoldPreview({
      name: 'Review',
      description: 'running a standard code review workflow for local diffs',
      targets: ['claude'],
      kind: 'command',
      scope: 'project',
    })

    expect(preview.targetPaths[0]?.path).toBe('<workspace>/.claude/commands/review.md')
    expect(preview.files[0]?.content).toContain('# Review')
  })
})
