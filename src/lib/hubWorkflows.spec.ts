import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse as parseYaml } from 'yaml'
import { describe, expect, it } from 'vitest'

interface WorkflowStep {
  name?: string
  if?: string
  run?: string
  uses?: string
  env?: Record<string, string>
}

interface WorkflowJob {
  if?: string
  needs?: string | string[]
  env?: Record<string, string>
  steps?: WorkflowStep[]
}

interface DeployWorkflow {
  on?: {
    schedule?: Array<{ cron?: string }>
    repository_dispatch?: { types?: string[] }
    push?: { branches?: string[] }
    workflow_dispatch?: unknown
  }
  concurrency?: {
    group?: string
    'cancel-in-progress'?: boolean
  }
  jobs?: Record<string, WorkflowJob>
}

const deployYmlPath = resolve(process.cwd(), '.github/workflows/deploy.yml')
const workflow = parseYaml(readFileSync(deployYmlPath, 'utf8')) as DeployWorkflow

describe('deploy.yml hub contract (#215, #216)', () => {
  it('schedules a daily rebuild at 04:00 UTC', () => {
    expect(workflow.on?.schedule).toEqual([{ cron: '0 4 * * *' }])
  })

  it('accepts only spoke-published repository_dispatch events', () => {
    expect(workflow.on?.repository_dispatch?.types).toEqual(['spoke-published'])
  })

  it('preserves push branches and workflow_dispatch trigger', () => {
    expect(workflow.on?.push?.branches).toEqual(['main', 'staging'])
    expect('workflow_dispatch' in (workflow.on ?? {})).toBe(true)
  })

  it('configures workflow-level concurrency without cancelling in-progress runs', () => {
    expect(workflow.concurrency).toBeDefined()
    expect(typeof workflow.concurrency?.group).toBe('string')
    expect(workflow.concurrency?.group?.trim().length).toBeGreaterThan(0)
    expect(workflow.concurrency?.['cancel-in-progress']).toBe(false)
  })

  it('runs scripts/dispatch-guard.mjs in a guard job without a job-level if', () => {
    const guard = workflow.jobs?.guard
    expect(guard).toBeDefined()
    expect(guard?.if).toBeUndefined()
    const guardStep = (guard?.steps ?? []).find(
      (step) => typeof step.run === 'string' && step.run.includes('scripts/dispatch-guard.mjs'),
    )
    expect(guardStep).toBeDefined()
  })

  it('gates build behind guard and sets WIRE_REFRESH for schedule and repository_dispatch', () => {
    const build = workflow.jobs?.build
    expect(build).toBeDefined()
    const needs = Array.isArray(build?.needs)
      ? build.needs
      : build?.needs
        ? [build.needs]
        : []
    expect(needs).toContain('guard')

    const wireRefresh = build?.env?.WIRE_REFRESH
    expect(typeof wireRefresh).toBe('string')
    expect(wireRefresh).toContain('github.event_name')
    expect(wireRefresh).toContain('schedule')
    expect(wireRefresh).toContain('repository_dispatch')
  })

  it('preserves the Cloudflare Pages wrangler deploy step and secrets', () => {
    const buildSteps = workflow.jobs?.build?.steps ?? []
    const deployStep = buildSteps.find(
      (step) => typeof step.run === 'string' && step.run.includes('wrangler') && step.run.includes('pages deploy'),
    )
    expect(deployStep).toBeDefined()
    expect(deployStep?.run).toContain('--project-name ribose-com')
    expect(deployStep?.run).toContain('--branch "${{ github.ref_name }}"')
    expect(deployStep?.env?.CLOUDFLARE_API_TOKEN).toBe('${{ secrets.CLOUDFLARE_API_TOKEN }}')
    expect(deployStep?.env?.CLOUDFLARE_ACCOUNT_ID).toBe('${{ secrets.CLOUDFLARE_ACCOUNT_ID }}')
  })
})

const buildYmlPath = resolve(process.cwd(), '.github/workflows/build.yml')
const buildWorkflow = parseYaml(readFileSync(buildYmlPath, 'utf8')) as DeployWorkflow

describe('build.yml PR contract', () => {
  it('refreshes the wire for the build so conformance sees the wire as it is now', () => {
    const steps = buildWorkflow.jobs?.build?.steps ?? []
    const buildStep = steps.find((step) => step.run === 'npm run build')
    expect(buildStep).toBeDefined()
    expect(buildStep?.env?.WIRE_REFRESH).toBe('1')
  })
})
