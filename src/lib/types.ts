export const cliKinds = ['copilot', 'codex', 'claude'] as const
export type CliKind = (typeof cliKinds)[number]

export const skillKinds = ['skill', 'command', 'prompt'] as const
export type SkillKind = (typeof skillKinds)[number]

export const enabledStates = ['enabled', 'disabled', 'unknown'] as const
export type EnabledState = (typeof enabledStates)[number]

export const healthStates = ['healthy', 'warning', 'missing-meta', 'unsupported'] as const
export type SkillHealth = (typeof healthStates)[number]

export interface ScopeRoot {
  label: string
  path: string
  scope: 'global' | 'project' | 'plugin'
  exists: boolean
}

export interface CliInstallation {
  cli: CliKind
  displayName: string
  detected: boolean
  runtimeDetected: boolean
  installedCount: number
  toggleModel: 'native' | 'filesystem' | 'unsupported'
  scopeRoots: ScopeRoot[]
  nativeCommands: string[]
  notes: string[]
}

export interface AdapterDescriptor {
  cli: CliKind
  displayName: string
  supportedKinds: SkillKind[]
  toggleMode: 'native' | 'filesystem' | 'unsupported'
  defaultRoots: string[]
  notes: string[]
}

export interface SkillRecord {
  id: string
  cli: CliKind
  kind: SkillKind
  displayName: string
  description: string
  enabledState: EnabledState
  health: SkillHealth
  source: 'global' | 'project' | 'plugin' | 'preview'
  location: string
  manifestPath?: string
  notes: string[]
  tags: string[]
}

export interface SkillToggleResult {
  skillId: string
  enabledState: EnabledState
  location: string
  message: string
}

export interface InventorySnapshot {
  platform: string
  generatedAt: string
  runtimeMode: 'tauri' | 'web-preview'
  clis: CliInstallation[]
  skills: SkillRecord[]
  mcpConfigs: McpConfigRecord[]
  mcpServers: McpServerRecord[]
  adapterCapabilities: AdapterDescriptor[]
  recommendations: string[]
}

export type McpScope = 'global' | 'project' | 'managed' | 'preview'
export type McpFormat = 'json' | 'toml' | 'unknown'
export type McpTransport = 'local' | 'http' | 'sse' | 'stdio' | 'unknown'

export interface McpConfigRecord {
  id: string
  cli: CliKind
  label: string
  path: string
  scope: McpScope
  format: McpFormat
  exists: boolean
}

export interface McpServerRecord {
  id: string
  cli: CliKind
  displayName: string
  transport: McpTransport
  source: McpScope
  configPath: string
  enabledState: EnabledState
  health: SkillHealth
  command?: string
  endpoint?: string
  argsCount: number
  notes: string[]
}

export interface SkillScaffoldForm {
  name: string
  description: string
  targets: CliKind[]
  kind: SkillKind
  scope: 'global' | 'project'
}

export interface SkillScaffoldPreview {
  slug: string
  targetPaths: Array<{
    cli: CliKind
    path: string
  }>
  files: Array<{
    path: string
    content: string
  }>
  warnings: string[]
}
