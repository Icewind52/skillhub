import { z } from 'zod'
import type { CliKind, InventorySnapshot, SkillKind, SkillScaffoldForm, SkillScaffoldPreview } from './types'
import { cliKinds, skillKinds } from './types'

export const scaffoldFormSchema = z.object({
  name: z.string().trim().min(2, 'Add a short name for the skill.'),
  description: z.string().trim().min(10, 'Describe when the CLI should use this skill.'),
  targets: z.array(z.enum(cliKinds)).min(1, 'Select at least one CLI target.'),
  kind: z.enum(skillKinds),
  scope: z.enum(['global', 'project']),
})

export function slugifyName(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function humanizeSlug(input: string): string {
  return input
    .split(/[-_]+/g)
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(' ')
}

export function getCliLabel(cli: CliKind): string {
  switch (cli) {
    case 'copilot':
      return 'GitHub Copilot CLI'
    case 'codex':
      return 'OpenAI Codex'
    case 'claude':
      return 'Claude Code'
  }
}

export function summarizeSnapshot(snapshot: InventorySnapshot) {
  const detectedClis = snapshot.clis.filter((cli) => cli.detected).length
  const enabled = snapshot.skills.filter((skill) => skill.enabledState === 'enabled').length
  const warnings = snapshot.skills.filter((skill) => skill.health !== 'healthy' || skill.enabledState === 'unknown').length

  return {
    detectedClis,
    installed: snapshot.skills.length,
    enabled,
    warnings,
  }
}

export function buildSkillScaffoldPreview(form: SkillScaffoldForm): SkillScaffoldPreview {
  const warnings: string[] = []
  const slug = slugifyName(form.name) || 'new-skill'
  const description = form.description.trim() || 'Describe when this skill should be selected.'
  const validation = scaffoldFormSchema.safeParse({
    ...form,
    name: form.name.trim(),
    description,
    targets: form.targets,
  })

  if (!validation.success) {
    warnings.push(...validation.error.issues.map((issue) => issue.message))
  }

  const targetPaths = form.targets.map((cli) => ({
    cli,
    path: resolveTargetPath(cli, slug, form.kind, form.scope),
  }))

  if (form.kind === 'command' && form.targets.some((cli) => cli === 'copilot' || cli === 'codex')) {
    warnings.push('Copilot and Codex generally expect folder-based SKILL.md assets; command mode is best suited to Claude Code.')
  }

  if (form.kind === 'skill' && form.targets.includes('claude')) {
    warnings.push('Claude Code commonly uses markdown commands; verify whether you want a skill folder or command markdown for this target.')
  }

  const files = targetPaths.flatMap(({ cli, path }) => buildFilesForTarget(cli, path, slug, description, form.kind))

  return {
    slug,
    targetPaths,
    files,
    warnings,
  }
}

function resolveTargetPath(cli: CliKind, slug: string, kind: SkillKind, scope: 'global' | 'project'): string {
  if (cli === 'copilot') {
    return scope === 'global' ? `~/.copilot/skills/${slug}` : `<workspace>/.github/skills/${slug}`
  }

  if (cli === 'codex') {
    return scope === 'global' ? `~/.codex/skills/${slug}` : `<workspace>/.codex/skills/${slug}`
  }

  if (kind === 'command') {
    return scope === 'global' ? `~/.claude/commands/${slug}.md` : `<workspace>/.claude/commands/${slug}.md`
  }

  return scope === 'global' ? `~/.claude/skills/${slug}` : `<workspace>/.claude/skills/${slug}`
}

function buildFilesForTarget(cli: CliKind, path: string, slug: string, description: string, kind: SkillKind) {
  if (cli === 'claude' && kind === 'command') {
    return [
      {
        path,
        content: buildCommandDocument(slug, description),
      },
    ]
  }

  return [
    {
      path: `${path}/SKILL.md`,
      content: buildSkillDocument(slug, description, cli),
    },
  ]
}

function buildSkillDocument(slug: string, description: string, cli: CliKind): string {
  return `---
name: ${slug}
description: ${description}
---

# ${humanizeSlug(slug)}

Use this ${cli === 'codex' ? 'Codex' : 'agent'} skill when the user asks for ${description.toLowerCase()}.

## Workflow
1. Inspect the current repository and relevant files.
2. Explain the intended approach before applying changes.
3. Implement the requested update using the existing project conventions.
4. Validate the result with the repository's existing build or test commands.
`
}

function buildCommandDocument(slug: string, description: string): string {
  return `# ${humanizeSlug(slug)}

${description}

## Inputs
- $ARGUMENTS

## Workflow
1. Clarify the goal and collect any required context.
2. Inspect the relevant files or configuration.
3. Propose the implementation plan briefly.
4. Apply the requested changes and validate the result.
`
}
