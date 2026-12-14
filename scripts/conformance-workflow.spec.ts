import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

const WORKFLOW_PATH = resolve(import.meta.dirname, '../.github/workflows/conformance-audit.yml')
const rawWorkflow = readFileSync(WORKFLOW_PATH, 'utf8')
const workflow = parse(rawWorkflow)

interface WorkflowStep {
  id?: string
  name?: string
  if?: string
  uses?: string
  run?: string
  env?: Record<string, string>
  with?: Record<string, unknown>
}

const auditSteps: WorkflowStep[] = workflow?.jobs?.audit?.steps ?? []

describe('.github/workflows/conformance-audit.yml', () => {
  it('defines a valid schedule cron trigger', () => {
    const schedules = workflow?.on?.schedule
    expect(Array.isArray(schedules)).toBe(true)
    expect(schedules.length).toBeGreaterThan(0)

    for (const entry of schedules) {
      expect(typeof entry.cron).toBe('string')
      const fields = entry.cron.trim().split(/\s+/)
      expect(fields).toHaveLength(5)
      // Validate each 5-field cron token contains only valid cron characters
      for (const field of fields) {
        expect(field).toMatch(/^[\d*,/-]+$/)
      }
    }
  })

  it('defines workflow_dispatch trigger with optional only string input', () => {
    const onlyInput = workflow?.on?.workflow_dispatch?.inputs?.only
    expect(onlyInput).toBeDefined()
    expect(onlyInput.required).toBe(false)
    expect(onlyInput.type).toBe('string')
    expect(onlyInput.default).toBe('')
  })

  it('sets minimal contents: read permissions', () => {
    expect(workflow?.permissions).toEqual({ contents: 'read' })
  })

  it('runs scripts/network-conformance-audit.mjs with markdown and json outputs', () => {
    const auditStep = auditSteps.find((s) =>
      s.run?.includes('scripts/network-conformance-audit.mjs'),
    )
    expect(auditStep).toBeDefined()
    expect(auditStep?.run).toContain('--markdown-out conformance-report.md')
    expect(auditStep?.run).toContain('--json-out conformance-report.json')
  })

  it('passes inputs.only through env rather than interpolating directly in run:', () => {
    for (const step of auditSteps) {
      if (step.run) {
        expect(step.run).not.toMatch(/\$\{\{\s*inputs\.only\s*\}\}/)
      }
    }

    const auditStep = auditSteps.find((s) =>
      s.run?.includes('scripts/network-conformance-audit.mjs'),
    )
    const envValues = Object.values(auditStep?.env ?? {})
    expect(envValues.some((v) => /\$\{\{\s*inputs\.only\s*\}\}/.test(String(v)))).toBe(true)
  })

  it('writes conformance-report.md to GITHUB_STEP_SUMMARY', () => {
    const summaryStep = auditSteps.find((s) => s.run?.includes('GITHUB_STEP_SUMMARY'))
    expect(summaryStep).toBeDefined()
    expect(summaryStep?.if).toBe('always()')
    expect(summaryStep?.run).toContain('conformance-report.md')
  })

  it('uploads conformance-report.md and conformance-report.json via actions/upload-artifact@v4', () => {
    const uploadStep = auditSteps.find((s) => s.uses === 'actions/upload-artifact@v4')
    expect(uploadStep).toBeDefined()
    expect(uploadStep?.if).toBe('always()')
    expect(uploadStep?.with?.['retention-days']).toBe(30)

    const uploadPath = String(uploadStep?.with?.path ?? '')
    expect(uploadPath).toContain('conformance-report.md')
    expect(uploadPath).toContain('conformance-report.json')
  })
})
