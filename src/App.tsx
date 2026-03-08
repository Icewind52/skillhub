import {
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import clsx from 'clsx'
import { useQuery } from '@tanstack/react-query'
import { RefreshCcw } from 'lucide-react'
import {
  buildSkillScaffoldPreview,
  getCliLabel,
  scaffoldFormSchema,
  summarizeSnapshot,
} from './lib/inventory'
import { loadInventorySnapshot, toggleClaudeSkill } from './lib/runtime'
import type {
  CliInstallation,
  CliKind,
  InventorySnapshot,
  McpServerRecord,
  SkillRecord,
  SkillScaffoldForm,
} from './lib/types'

type AppTab = 'manage' | 'integrations' | 'builder' | 'mcp'
type ToggleFeedback = { skillId: string; tone: 'success' | 'error'; message: string }

const defaultScaffoldForm: SkillScaffoldForm = {
  name: 'skill-health-audit',
  description: 'auditing installed skills and surfacing adapter-specific health warnings',
  targets: ['copilot', 'codex', 'claude'],
  kind: 'skill',
  scope: 'global',
}

const healthTone: Record<SkillRecord['health'], string> = {
  healthy: 'bg-emerald-500/12 text-emerald-200 ring-emerald-500/30',
  warning: 'bg-amber-500/12 text-amber-200 ring-amber-500/30',
  'missing-meta': 'bg-orange-500/12 text-orange-200 ring-orange-500/30',
  unsupported: 'bg-slate-500/12 text-slate-200 ring-slate-500/30',
}

const enabledTone: Record<SkillRecord['enabledState'], string> = {
  enabled: 'bg-sky-500/12 text-sky-200 ring-sky-500/30',
  disabled: 'bg-rose-500/12 text-rose-200 ring-rose-500/30',
  unknown: 'bg-slate-500/12 text-slate-200 ring-slate-500/30',
}

function App() {
  const inventoryQuery = useQuery({
    queryKey: ['inventory-snapshot'],
    queryFn: loadInventorySnapshot,
  })

  const [activeTab, setActiveTab] = useState<AppTab>('manage')
  const [selectedCli, setSelectedCli] = useState<'all' | CliKind>('all')
  const [searchValue, setSearchValue] = useState('')
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null)
  const [scaffoldForm, setScaffoldForm] = useState<SkillScaffoldForm>(defaultScaffoldForm)
  const [pendingToggleSkillId, setPendingToggleSkillId] = useState<string | null>(null)
  const [toggleFeedback, setToggleFeedback] = useState<ToggleFeedback | null>(null)

  const snapshot = inventoryQuery.data
  const summary = snapshot ? summarizeSnapshot(snapshot) : null

  const skillCountsByCli = useMemo(() => {
    const counts = new Map<CliKind, number>()

    snapshot?.skills.forEach((skill) => {
      counts.set(skill.cli, (counts.get(skill.cli) ?? 0) + 1)
    })

    return counts
  }, [snapshot])

  const filteredSkills = useMemo(() => {
    if (!snapshot) {
      return []
    }

    const query = searchValue.trim().toLowerCase()

    return snapshot.skills.filter((skill) => {
      const cliMatches = selectedCli === 'all' || skill.cli === selectedCli
      if (!cliMatches) {
        return false
      }

      if (!query) {
        return true
      }

      return [skill.displayName, skill.description, skill.location, ...skill.tags]
        .join(' ')
        .toLowerCase()
        .includes(query)
    })
  }, [searchValue, selectedCli, snapshot])

  useEffect(() => {
    if (!filteredSkills.length) {
      setSelectedSkillId(null)
      return
    }

    if (!selectedSkillId || !filteredSkills.some((skill) => skill.id === selectedSkillId)) {
      setSelectedSkillId(filteredSkills[0].id)
    }
  }, [filteredSkills, selectedSkillId])

  const selectedSkill = filteredSkills.find((skill) => skill.id === selectedSkillId) ?? null
  const selectedCliDetails =
    snapshot?.clis.find((cli) => cli.cli === selectedSkill?.cli) ?? null

  const scaffoldPreview = useMemo(
    () => buildSkillScaffoldPreview(scaffoldForm),
    [scaffoldForm],
  )
  const scaffoldValidation = scaffoldFormSchema.safeParse(scaffoldForm)

  async function handleClaudeToggle(skill: SkillRecord) {
    setPendingToggleSkillId(skill.id)
    setToggleFeedback(null)

    try {
      const result = await toggleClaudeSkill(skill)
      await inventoryQuery.refetch()
      setToggleFeedback({ skillId: skill.id, tone: 'success', message: result.message })
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to toggle the selected Claude asset.'
      setToggleFeedback({ skillId: skill.id, tone: 'error', message })
    } finally {
      setPendingToggleSkillId(null)
    }
  }

  return (
    <div className="min-h-screen px-4 py-6 text-slate-100 sm:px-6">
      <div className="flex w-full min-w-0 flex-col gap-4">
        <header className="surface p-4 sm:p-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h1 className="text-xl font-semibold text-white">AI Skill Manager</h1>
              <p className="mt-1 text-sm text-slate-400">
                Simple by default, with extra tools available in tabs when you need them.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {summary ? (
                <>
                  <MetricPill label="CLIs" value={`${summary.detectedClis}/3`} />
                  <MetricPill label="Assets" value={summary.installed.toString()} />
                  <MetricPill label="Warnings" value={summary.warnings.toString()} />
                </>
              ) : null}

              <button
                type="button"
                onClick={() => void inventoryQuery.refetch()}
                disabled={inventoryQuery.isFetching}
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-slate-950/70 px-3 py-2 text-sm font-medium text-white transition hover:bg-slate-950 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCcw
                  className={clsx('h-4 w-4', inventoryQuery.isFetching && 'animate-spin')}
                />
                Refresh
              </button>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <TabButton
              active={activeTab === 'manage'}
              onClick={() => setActiveTab('manage')}
            >
              Manage
            </TabButton>
            <TabButton
              active={activeTab === 'integrations'}
              onClick={() => setActiveTab('integrations')}
            >
              Integrations
            </TabButton>
            <TabButton
              active={activeTab === 'builder'}
              onClick={() => setActiveTab('builder')}
            >
              Builder
            </TabButton>
            <TabButton active={activeTab === 'mcp'} onClick={() => setActiveTab('mcp')}>
              MCP
            </TabButton>
          </div>
        </header>

        {inventoryQuery.isPending && !snapshot ? (
          <div className="surface p-6 text-sm text-slate-300">Loading installed skills...</div>
        ) : null}

        {snapshot ? (
          <>
            <div className="px-1 text-sm text-slate-400">
              {snapshot.runtimeMode === 'tauri' ? 'Desktop backend active' : 'Preview data mode'}
              {' • '}
              {snapshot.platform}
              {' • '}
              Last scan {formatTimestamp(snapshot.generatedAt)}
            </div>

            {activeTab === 'manage' ? (
              <ManageTab
                filteredSkills={filteredSkills}
                searchValue={searchValue}
                selectedCli={selectedCli}
                selectedCliDetails={selectedCliDetails}
                selectedSkill={selectedSkill}
                skillCountsByCli={skillCountsByCli}
                snapshot={snapshot}
                onSearchChange={setSearchValue}
                onSelectCli={setSelectedCli}
                onSelectSkill={setSelectedSkillId}
                onToggleClaudeSkill={handleClaudeToggle}
                pendingToggleSkillId={pendingToggleSkillId}
                toggleFeedback={toggleFeedback}
              />
            ) : null}

            {activeTab === 'integrations' ? (
              <IntegrationsTab snapshot={snapshot} />
            ) : null}

            {activeTab === 'builder' ? (
              <BuilderTab
                form={scaffoldForm}
                preview={scaffoldPreview}
                validationSucceeded={scaffoldValidation.success}
                onChange={setScaffoldForm}
              />
            ) : null}

            {activeTab === 'mcp' ? <McpTab snapshot={snapshot} /> : null}
          </>
        ) : null}
      </div>
    </div>
  )
}

function ManageTab({
  snapshot,
  skillCountsByCli,
  selectedCli,
  searchValue,
  filteredSkills,
  selectedSkill,
  selectedCliDetails,
  onSelectCli,
  onSearchChange,
  onSelectSkill,
  onToggleClaudeSkill,
  pendingToggleSkillId,
  toggleFeedback,
}: {
  snapshot: InventorySnapshot
  skillCountsByCli: Map<CliKind, number>
  selectedCli: 'all' | CliKind
  searchValue: string
  filteredSkills: SkillRecord[]
  selectedSkill: SkillRecord | null
  selectedCliDetails: CliInstallation | null
  onSelectCli: (value: 'all' | CliKind) => void
  onSearchChange: (value: string) => void
  onSelectSkill: (value: string) => void
  onToggleClaudeSkill: (skill: SkillRecord) => Promise<void>
  pendingToggleSkillId: string | null
  toggleFeedback: ToggleFeedback | null
}) {
  const summary = summarizeSnapshot(snapshot)

  return (
    <div className="overflow-x-auto">
      <main className="flex h-[calc(100vh-13rem)] min-w-[1120px] gap-4">
        <aside className="surface flex min-h-0 w-[250px] shrink-0 flex-col p-4">
          <div>
            <p className="eyebrow">CLIs</p>
            <p className="mt-2 text-sm text-slate-400">
              Pick a CLI on the left, then manage its skills on the right.
            </p>
          </div>

          <div className="mt-4 space-y-2 overflow-y-auto pr-1">
            <CliFilterItem
              label="All CLIs"
              description={`${summary.detectedClis}/3 detected`}
              count={snapshot.skills.length}
              active={selectedCli === 'all'}
              onClick={() => onSelectCli('all')}
            />

            {snapshot.clis.map((cli) => (
              <CliFilterItem
                key={cli.cli}
                label={cli.displayName}
                description={cli.detected ? 'Detected' : 'Not detected'}
                count={skillCountsByCli.get(cli.cli) ?? 0}
                active={selectedCli === cli.cli}
                detected={cli.detected}
                onClick={() => onSelectCli(cli.cli)}
              />
            ))}
          </div>

          <div className="surface-muted mt-4 p-4">
            <p className="eyebrow">Overview</p>
            <div className="mt-3 space-y-2 text-sm text-slate-300">
              <div className="flex items-center justify-between">
                <span>Detected CLIs</span>
                <span>{summary.detectedClis}/3</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Visible skills</span>
                <span>{filteredSkills.length}</span>
              </div>
            </div>
          </div>
        </aside>

        <section className="surface min-h-0 min-w-0 flex-1 overflow-hidden p-5">
          <div className="flex h-full min-w-[820px] gap-4">
            <div className="flex min-h-0 w-[320px] shrink-0 flex-col">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="eyebrow">Skills</p>
                  <h2 className="mt-2 text-xl font-semibold text-white">
                    {selectedCli === 'all' ? 'All installed skills' : getCliLabel(selectedCli)}
                  </h2>
                </div>
                <span className="rounded-full border border-white/10 px-2 py-0.5 text-xs text-slate-300">
                  {filteredSkills.length}
                </span>
              </div>

              <div className="mt-4">
                <label htmlFor="skill-search" className="eyebrow">
                  Search
                </label>
                <input
                  id="skill-search"
                  value={searchValue}
                  onChange={(event) => onSearchChange(event.target.value)}
                  placeholder="Filter by name, tag, or path"
                  className="mt-2 w-full rounded-lg border border-white/10 bg-slate-950/70 px-3 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-sky-400/50"
                />
              </div>

              <div className="mt-4 min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
                {filteredSkills.map((skill) => (
                  <SkillListItem
                    key={skill.id}
                    skill={skill}
                    active={selectedSkill?.id === skill.id}
                    onClick={() => onSelectSkill(skill.id)}
                  />
                ))}

                {!filteredSkills.length ? (
                  <div className="surface-muted p-4 text-sm text-slate-400">
                    No installed skills match the current filter.
                  </div>
                ) : null}
              </div>
            </div>

            <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
              {selectedSkill ? (
                <SkillSettingsPanel
                  skill={selectedSkill}
                  cliDetails={selectedCliDetails}
                  runtimeMode={snapshot.runtimeMode}
                  onToggleClaudeSkill={onToggleClaudeSkill}
                  togglePending={pendingToggleSkillId === selectedSkill.id}
                  toggleFeedback={
                    toggleFeedback?.skillId === selectedSkill.id ? toggleFeedback : null
                  }
                />
              ) : (
                <EmptyState />
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}

function SkillSettingsPanel({
  skill,
  cliDetails,
  runtimeMode,
  onToggleClaudeSkill,
  togglePending,
  toggleFeedback,
}: {
  skill: SkillRecord
  cliDetails: CliInstallation | null
  runtimeMode: InventorySnapshot['runtimeMode']
  onToggleClaudeSkill: (skill: SkillRecord) => Promise<void>
  togglePending: boolean
  toggleFeedback: ToggleFeedback | null
}) {
  const isClaudeToggleSupported =
    skill.cli === 'claude' &&
    skill.source === 'global' &&
    (skill.kind === 'command' || skill.kind === 'skill') &&
    skill.enabledState !== 'unknown'
  const toggleActionLabel = skill.enabledState === 'disabled' ? 'Enable in Claude' : 'Disable in Claude'

  return (
    <div className="space-y-4">
      <div>
        <p className="eyebrow">Settings</p>
        <h3 className="mt-2 text-2xl font-semibold text-white">{skill.displayName}</h3>
        <p className="mt-2 text-sm text-slate-400">
          {skill.description}
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <DetailBlock label="Enabled state" value={skill.enabledState} />
        <DetailBlock label="Health" value={skill.health} />
        <DetailBlock label="Type" value={skill.kind} />
        <DetailBlock label="Source" value={skill.source} />
        <DetailBlock
          label="Location"
          value={skill.location}
          mono
          className="md:col-span-2"
        />
        {skill.manifestPath ? (
          <DetailBlock
            label="Manifest"
            value={skill.manifestPath}
            mono
            className="md:col-span-2"
          />
        ) : null}
      </div>

      {cliDetails ? (
        <div className="surface-muted p-4">
          <p className="eyebrow">CLI behavior</p>
          <div className="mt-3 grid gap-4">
            <DetailBlock label="Toggle model" value={cliDetails.toggleModel} />
            <DetailBlock
              label="Native commands"
              value={
                cliDetails.nativeCommands.length
                  ? cliDetails.nativeCommands.join(', ')
                  : 'None'
              }
            />
          </div>
        </div>
      ) : null}

      {skill.notes.length ? (
        <div className="surface-muted p-4">
          <p className="eyebrow">Notes</p>
          <ul className="mt-3 space-y-2 text-sm text-slate-300">
            {skill.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {skill.tags.length ? (
        <div className="surface-muted p-4">
          <p className="eyebrow">Tags</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {skill.tags.map((tag) => (
              <Pill
                key={tag}
                className="bg-white/5 text-slate-200 ring-white/10"
              >
                {tag}
              </Pill>
            ))}
          </div>
        </div>
      ) : null}

      <div className="surface-muted p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="eyebrow">Next actions</p>
            <p className="mt-2 text-sm text-slate-300">
              {isClaudeToggleSupported
                ? "Claude toggle is live for global commands and skills. The app moves assets between Claude's live folders and a hidden managed disabled folder."
                : 'Install, toggle, and open-folder actions will land here for the other adapters next.'}
            </p>
          </div>

          {isClaudeToggleSupported ? (
            <button
              type="button"
              onClick={() => void onToggleClaudeSkill(skill)}
              disabled={togglePending || runtimeMode !== 'tauri'}
              className={clsx(
                'inline-flex items-center rounded-lg border px-3 py-2 text-sm font-medium transition',
                togglePending || runtimeMode !== 'tauri'
                  ? 'cursor-not-allowed border-white/10 bg-slate-950/40 text-slate-500'
                  : skill.enabledState === 'disabled'
                    ? 'border-emerald-400/40 bg-emerald-500/12 text-emerald-100 hover:bg-emerald-500/18'
                    : 'border-rose-400/40 bg-rose-500/12 text-rose-100 hover:bg-rose-500/18',
              )}
            >
              {togglePending ? 'Updating...' : toggleActionLabel}
            </button>
          ) : null}
        </div>

        {isClaudeToggleSupported ? (
          <p className="mt-3 text-sm text-slate-400">
            {runtimeMode === 'tauri'
              ? 'Disabled Claude assets are stored under ~/.claude/.ai-skill-manager/disabled so you can re-enable them later.'
              : 'Toggle requires the desktop backend. Launch the Tauri app to move Claude files safely.'}
          </p>
        ) : null}

        {toggleFeedback ? (
          <div
            className={clsx(
              'mt-3 rounded-lg border px-3 py-3 text-sm',
              toggleFeedback.tone === 'success'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-100'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-100',
            )}
          >
            {toggleFeedback.message}
          </div>
        ) : null}
      </div>
    </div>
  )
}

function IntegrationsTab({ snapshot }: { snapshot: InventorySnapshot }) {
  return (
    <section className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
      <div className="surface p-5">
        <div>
          <p className="eyebrow">CLI integrations</p>
          <h2 className="mt-2 text-2xl font-semibold text-white">Adapter diagnostics</h2>
          <p className="mt-2 text-sm text-slate-400">
            This is the advanced view that was removed from the main screen. It shows what
            each CLI adapter knows about roots, commands, and toggle behavior.
          </p>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {snapshot.clis.map((cli) => {
            const adapter =
              snapshot.adapterCapabilities.find((candidate) => candidate.cli === cli.cli) ?? null

            return (
              <article key={cli.cli} className="surface-muted p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-white">{cli.displayName}</h3>
                    <p className="mt-1 text-sm text-slate-400">
                      {cli.detected ? 'Detected in this environment' : 'Not currently detected'}
                    </p>
                  </div>
                  <Pill
                    className={clsx(
                      'bg-white/5 text-slate-200 ring-white/10',
                      cli.toggleModel === 'native' && 'bg-emerald-500/12 text-emerald-200 ring-emerald-500/30',
                      cli.toggleModel === 'filesystem' && 'bg-amber-500/12 text-amber-200 ring-amber-500/30',
                    )}
                  >
                    {cli.toggleModel}
                  </Pill>
                </div>

                <div className="mt-4">
                  <p className="eyebrow">Roots</p>
                  <div className="mt-2 space-y-2">
                    {cli.scopeRoots.map((root) => (
                      <div
                        key={`${cli.cli}-${root.path}`}
                        className="rounded-lg border border-white/10 bg-slate-950/60 px-3 py-3"
                      >
                        <div className="text-sm text-white">{root.label}</div>
                        <div className="mono mt-2 break-all text-slate-300">{root.path}</div>
                        <div className="mt-2 text-xs text-slate-500">
                          {root.scope} · {root.exists ? 'exists' : 'not found'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-4">
                  <p className="eyebrow">Commands</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {cli.nativeCommands.length ? (
                      cli.nativeCommands.map((command) => (
                        <Pill
                          key={command}
                          className="bg-white/5 text-slate-200 ring-white/10"
                        >
                          {command}
                        </Pill>
                      ))
                    ) : (
                      <span className="text-sm text-slate-500">None</span>
                    )}
                  </div>
                </div>

                {adapter ? (
                  <div className="mt-4">
                    <p className="eyebrow">Supported assets</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {adapter.supportedKinds.map((kind) => (
                        <Pill
                          key={`${cli.cli}-${kind}`}
                          className="bg-white/5 text-slate-200 ring-white/10"
                        >
                          {kind}
                        </Pill>
                      ))}
                    </div>
                  </div>
                ) : null}
              </article>
            )
          })}
        </div>
      </div>

      <div className="surface p-5">
        <p className="eyebrow">Notes and next steps</p>
        <div className="mt-4 space-y-4">
          {snapshot.adapterCapabilities.map((adapter) => (
            <section key={adapter.cli} className="surface-muted p-4">
              <h3 className="text-base font-semibold text-white">{adapter.displayName}</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-300">
                {adapter.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </section>
          ))}

          <section className="surface-muted p-4">
            <p className="eyebrow">Recommendations</p>
            <ul className="mt-3 space-y-2 text-sm text-slate-300">
              {snapshot.recommendations.map((recommendation) => (
                <li key={recommendation}>{recommendation}</li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </section>
  )
}

function McpTab({ snapshot }: { snapshot: InventorySnapshot }) {
  return (
    <section className="grid gap-4 xl:grid-cols-[0.82fr,1.18fr]">
      <div className="surface p-5">
        <div>
          <p className="eyebrow">MCP configuration</p>
          <h2 className="mt-2 text-2xl font-semibold text-white">Tool sources by CLI</h2>
          <p className="mt-2 text-sm text-slate-400">
            This is a read-only inventory of the MCP config files the app currently knows how to
            scan. Workspace MCP discovery can be added next.
          </p>
        </div>

        <div className="mt-5 space-y-4">
          {snapshot.clis.map((cli) => {
            const cliConfigs = snapshot.mcpConfigs.filter((config) => config.cli === cli.cli)
            const cliServers = snapshot.mcpServers.filter((server) => server.cli === cli.cli)

            return (
              <section key={cli.cli} className="surface-muted p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-white">{cli.displayName}</h3>
                    <p className="mt-1 text-sm text-slate-400">
                      {cliServers.length
                        ? `${cliServers.length} MCP server${cliServers.length === 1 ? '' : 's'} discovered`
                        : 'No MCP servers discovered yet'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Pill className="bg-white/5 text-slate-200 ring-white/10">
                      {cliConfigs.filter((config) => config.exists).length}/{cliConfigs.length} configs
                    </Pill>
                    <Pill
                      className={
                        cliServers.length
                          ? 'bg-emerald-500/12 text-emerald-200 ring-emerald-500/30'
                          : 'bg-slate-500/12 text-slate-200 ring-slate-500/30'
                      }
                    >
                      {cliServers.length} servers
                    </Pill>
                  </div>
                </div>

                <div className="mt-4 space-y-3">
                  {cliConfigs.length ? (
                    cliConfigs.map((config) => (
                      <article
                        key={config.id}
                        className="rounded-lg border border-white/10 bg-slate-950/60 px-3 py-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <div className="text-sm font-medium text-white">{config.label}</div>
                            <div className="mono mt-2 break-all text-slate-300">{config.path}</div>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Pill className="bg-white/5 text-slate-200 ring-white/10">
                              {config.format}
                            </Pill>
                            <Pill
                              className={
                                config.exists
                                  ? 'bg-emerald-500/12 text-emerald-200 ring-emerald-500/30'
                                  : 'bg-slate-500/12 text-slate-200 ring-slate-500/30'
                              }
                            >
                              {config.exists ? 'Found' : 'Missing'}
                            </Pill>
                          </div>
                        </div>
                        <div className="mt-2 text-xs text-slate-500">{config.scope}</div>
                      </article>
                    ))
                  ) : (
                    <p className="text-sm text-slate-500">No known MCP config locations for this CLI.</p>
                  )}
                </div>
              </section>
            )
          })}
        </div>
      </div>

      <div className="surface p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="eyebrow">Discovered servers</p>
            <h2 className="mt-2 text-2xl font-semibold text-white">
              {snapshot.mcpServers.length
                ? `${snapshot.mcpServers.length} MCP server${snapshot.mcpServers.length === 1 ? '' : 's'}`
                : 'No MCP servers found'}
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Servers are normalized across Copilot, Codex, and Claude so the UI can show the
              same transport, command, and endpoint details.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <MetricPill label="Configs" value={snapshot.mcpConfigs.filter((config) => config.exists).length.toString()} />
            <MetricPill label="Servers" value={snapshot.mcpServers.length.toString()} />
          </div>
        </div>

        {snapshot.mcpServers.length ? (
          <div className="mt-5 grid gap-4 2xl:grid-cols-2">
            {snapshot.mcpServers.map((server) => (
              <McpServerCard key={server.id} server={server} />
            ))}
          </div>
        ) : (
          <div className="mt-5 surface-muted p-4">
            <p className="text-sm text-slate-300">
              No MCP servers were discovered from the currently scanned user-level config files.
            </p>
            <p className="mt-2 text-sm text-slate-500">
              Add a supported config file or extend the app with workspace scanning to surface
              repo-local MCP tools.
            </p>
          </div>
        )}
      </div>
    </section>
  )
}

function McpServerCard({ server }: { server: McpServerRecord }) {
  return (
    <article className="surface-muted p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-semibold text-white">{server.displayName}</h3>
          <p className="mt-1 text-sm text-slate-400">{getCliLabel(server.cli)}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Pill className="bg-white/5 text-slate-200 ring-white/10">{server.transport}</Pill>
          <Pill className={enabledTone[server.enabledState]}>{server.enabledState}</Pill>
          <Pill className={healthTone[server.health]}>{server.health}</Pill>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <McpDetailBlock label="Config path" value={server.configPath} mono />
        <McpDetailBlock label="Source" value={server.source} />
        <McpDetailBlock label="Command" value={server.command ?? 'Not configured'} mono />
        <McpDetailBlock label="Endpoint" value={server.endpoint ?? 'Not configured'} mono />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Pill className="bg-white/5 text-slate-200 ring-white/10">
          {server.argsCount} args
        </Pill>
      </div>

      {server.notes.length ? (
        <ul className="mt-4 space-y-2 text-sm text-slate-300">
          {server.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
    </article>
  )
}

function McpDetailBlock({
  label,
  value,
  mono = false,
}: {
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div className="rounded-lg border border-white/10 bg-slate-950/60 px-3 py-3">
      <p className="eyebrow">{label}</p>
      <p className={clsx('mt-2 text-sm text-slate-200', mono && 'mono break-all')}>{value}</p>
    </div>
  )
}

function BuilderTab({
  form,
  preview,
  validationSucceeded,
  onChange,
}: {
  form: SkillScaffoldForm
  preview: ReturnType<typeof buildSkillScaffoldPreview>
  validationSucceeded: boolean
  onChange: Dispatch<SetStateAction<SkillScaffoldForm>>
}) {
  return (
    <section className="grid gap-4 xl:grid-cols-[0.85fr,1.15fr]">
      <div className="surface p-5">
        <p className="eyebrow">Skill builder</p>
        <h2 className="mt-2 text-2xl font-semibold text-white">Scaffold preview</h2>
        <p className="mt-2 text-sm text-slate-400">
          This restores the builder functionality, but keeps it out of the default manager view.
        </p>

        <div className="mt-5 space-y-4">
          <Field label="Name">
            <input
              value={form.name}
              onChange={(event) =>
                onChange((current) => ({ ...current, name: event.target.value }))
              }
              className="w-full rounded-lg border border-white/10 bg-slate-950/70 px-3 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-sky-400/50"
            />
          </Field>

          <Field label="Description">
            <textarea
              value={form.description}
              onChange={(event) =>
                onChange((current) => ({ ...current, description: event.target.value }))
              }
              rows={4}
              className="w-full rounded-lg border border-white/10 bg-slate-950/70 px-3 py-2.5 text-sm text-white outline-none transition placeholder:text-slate-500 focus:border-sky-400/50"
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Asset kind">
              <select
                value={form.kind}
                onChange={(event) =>
                  onChange((current) => ({
                    ...current,
                    kind: event.target.value as SkillScaffoldForm['kind'],
                  }))
                }
                className="w-full rounded-lg border border-white/10 bg-slate-950/70 px-3 py-2.5 text-sm text-white outline-none transition focus:border-sky-400/50"
              >
                <option value="skill">Skill folder (SKILL.md)</option>
                <option value="command">Markdown command</option>
                <option value="prompt">Prompt asset</option>
              </select>
            </Field>

            <Field label="Scope">
              <select
                value={form.scope}
                onChange={(event) =>
                  onChange((current) => ({
                    ...current,
                    scope: event.target.value as SkillScaffoldForm['scope'],
                  }))
                }
                className="w-full rounded-lg border border-white/10 bg-slate-950/70 px-3 py-2.5 text-sm text-white outline-none transition focus:border-sky-400/50"
              >
                <option value="global">Personal / global</option>
                <option value="project">Project / workspace</option>
              </select>
            </Field>
          </div>

          <Field label="Target CLIs">
            <div className="flex flex-wrap gap-2">
              {(['copilot', 'codex', 'claude'] as const).map((cli) => {
                const active = form.targets.includes(cli)

                return (
                  <button
                    key={cli}
                    type="button"
                    onClick={() =>
                      onChange((current) => ({
                        ...current,
                        targets: current.targets.includes(cli)
                          ? current.targets.filter((value) => value !== cli)
                          : [...current.targets, cli],
                      }))
                    }
                    className={clsx(
                      'rounded-lg border px-3 py-2 text-sm transition',
                      active
                        ? 'border-sky-400/50 bg-sky-400/10 text-sky-100'
                        : 'border-white/10 bg-slate-950/40 text-slate-300 hover:bg-slate-950/70',
                    )}
                  >
                    {getCliLabel(cli)}
                  </button>
                )
              })}
            </div>
          </Field>
        </div>
      </div>

      <div className="surface p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="eyebrow">Preview</p>
            <h2 className="mt-2 text-2xl font-semibold text-white">/{preview.slug}</h2>
          </div>
          <Pill
            className={
              validationSucceeded
                ? 'bg-emerald-500/12 text-emerald-200 ring-emerald-500/30'
                : 'bg-amber-500/12 text-amber-200 ring-amber-500/30'
            }
          >
            {validationSucceeded ? 'Ready' : 'Needs input'}
          </Pill>
        </div>

        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div className="surface-muted p-4">
            <p className="eyebrow">Target paths</p>
            <div className="mt-3 space-y-3">
              {preview.targetPaths.map((target) => (
                <div
                  key={`${target.cli}-${target.path}`}
                  className="rounded-lg border border-white/10 bg-slate-950/60 px-3 py-3"
                >
                  <div className="text-sm font-medium text-white">{getCliLabel(target.cli)}</div>
                  <div className="mono mt-2 break-all text-slate-300">{target.path}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="surface-muted p-4">
            <p className="eyebrow">Warnings</p>
            {preview.warnings.length ? (
              <ul className="mt-3 space-y-2 text-sm text-slate-300">
                {preview.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-slate-400">No adapter warnings.</p>
            )}
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {preview.files.map((file) => (
            <div key={file.path} className="surface-muted p-4">
              <div className="mono break-all text-slate-200">{file.path}</div>
              <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-950 px-3 py-3 text-xs text-slate-300">
                <code>{file.content}</code>
              </pre>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function MetricPill({ label, value }: { label: string; value: string }) {
  return (
    <div className="surface-muted flex items-center gap-2 px-3 py-2 text-sm">
      <span className="text-slate-400">{label}</span>
      <span className="font-medium text-white">{value}</span>
    </div>
  )
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'rounded-lg border px-3 py-2 text-sm font-medium transition',
        active
          ? 'border-sky-400/50 bg-sky-400/10 text-sky-100'
          : 'border-white/10 bg-slate-950/40 text-slate-300 hover:bg-slate-950/70',
      )}
    >
      {children}
    </button>
  )
}

function CliFilterItem({
  label,
  description,
  count,
  active,
  detected,
  onClick,
}: {
  label: string
  description: string
  count: number
  active: boolean
  detected?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'w-full rounded-xl border px-3 py-3 text-left transition',
        active
          ? 'border-sky-400/50 bg-sky-400/10'
          : 'border-white/10 bg-slate-950/40 hover:bg-slate-950/70',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {detected !== undefined ? (
              <span
                className={clsx(
                  'h-2 w-2 rounded-full',
                  detected ? 'bg-emerald-400' : 'bg-slate-600',
                )}
              />
            ) : null}
            <span className="truncate font-medium text-white">{label}</span>
          </div>
          <p className="mt-1 text-xs text-slate-400">{description}</p>
        </div>
        <span className="rounded-full border border-white/10 px-2 py-0.5 text-xs text-slate-300">
          {count}
        </span>
      </div>
    </button>
  )
}

function SkillListItem({
  skill,
  active,
  onClick,
}: {
  skill: SkillRecord
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'w-full rounded-xl border px-3 py-3 text-left transition',
        active
          ? 'border-sky-400/50 bg-sky-400/10'
          : 'border-white/10 bg-slate-950/40 hover:bg-slate-950/70',
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate font-medium text-white">{skill.displayName}</span>
        <Pill className="bg-white/5 text-slate-200 ring-white/10">{skill.kind}</Pill>
      </div>
      <p className="mt-1 text-xs text-slate-400">{getCliLabel(skill.cli)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Pill className={enabledTone[skill.enabledState]}>{skill.enabledState}</Pill>
        {skill.health !== 'healthy' ? (
          <Pill className={healthTone[skill.health]}>{skill.health}</Pill>
        ) : null}
      </div>
    </button>
  )
}

function DetailBlock({
  label,
  value,
  mono = false,
  className,
}: {
  label: string
  value: string
  mono?: boolean
  className?: string
}) {
  return (
    <div className={clsx('surface-muted p-4', className)}>
      <p className="eyebrow">{label}</p>
      <p className={clsx('mt-2 break-all text-sm text-slate-200', mono && 'mono')}>
        {value}
      </p>
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="eyebrow">{label}</span>
      <div className="mt-2">{children}</div>
    </label>
  )
}

function EmptyState() {
  return (
    <div className="flex min-h-[320px] items-center justify-center rounded-2xl border border-dashed border-white/10 bg-slate-950/40 px-6 text-center">
      <div>
        <p className="text-lg font-medium text-white">Select a skill to inspect it.</p>
        <p className="mt-2 text-sm text-slate-400">
          The detail pane shows the current path, state, and CLI-specific notes.
        </p>
      </div>
    </div>
  )
}

function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset',
        className,
      )}
    >
      {children}
    </span>
  )
}

function formatTimestamp(value: string): string {
  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

export default App
