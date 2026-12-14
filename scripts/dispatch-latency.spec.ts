import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'
import {
  computeDeployLatency,
  correlateSpokeMergeToHubDeploy,
  evaluateLatencyGate,
  extractSamplesFromRuns,
  formatLatencyMarkdown,
  parseLatencyArgs,
  percentile,
} from './dispatch-latency.mjs'

const WORKFLOW_PATH = resolve(import.meta.dirname, '../.github/workflows/dispatch-latency.yml')

function makeSamples(latenciesSec: number[]) {
  return latenciesSec.map((latencySec, idx) => ({
    site: `site-${idx + 1}`,
    spokeMergedAt: '2026-04-01T10:00:00Z',
    hubDeployedAt: new Date(Date.parse('2026-04-01T10:00:00Z') + latencySec * 1000).toISOString(),
    latencySec,
    spokeRunUrl: null,
    hubRunUrl: `https://github.com/riboseinc/www.ribose.com/actions/runs/${1000 + idx}`,
    commitSha: `abc123${idx}`,
  }))
}

describe('parseLatencyArgs', () => {
  it('returns defaults when no arguments are passed', () => {
    expect(parseLatencyArgs([])).toEqual({
      minSamples: 10,
      limit: 20,
      p50GateSec: 300,
      p95GateSec: 900,
      json: false,
      jsonOut: undefined,
      markdownOut: undefined,
      summary: false,
      noFail: false,
      help: false,
    })
  })

  it('parses custom options and flags', () => {
    expect(
      parseLatencyArgs([
        '--min-samples',
        '15',
        '--limit',
        '30',
        '--p50-gate-sec',
        '240',
        '--p95-gate-sec',
        '600',
        '--json',
        '--json-out',
        'out.json',
        '--markdown-out',
        'out.md',
        '--summary',
        '--no-fail',
      ]),
    ).toEqual({
      minSamples: 15,
      limit: 30,
      p50GateSec: 240,
      p95GateSec: 600,
      json: true,
      jsonOut: 'out.json',
      markdownOut: 'out.md',
      summary: true,
      noFail: true,
      help: false,
    })
  })

  it('rejects non-positive integer values for --min-samples and --limit', () => {
    expect(() => parseLatencyArgs(['--min-samples', '0'])).toThrow(/positive integer/)
    expect(() => parseLatencyArgs(['--limit=-5'])).toThrow(/positive integer/)
    expect(() => parseLatencyArgs(['--min-samples', 'abc'])).toThrow(/positive integer/)
  })
})

describe('percentile', () => {
  it('returns null for an empty array', () => {
    expect(percentile([], 50)).toBeNull()
    expect(percentile([], 95)).toBeNull()
  })

  it('returns the sole value for a single-element array', () => {
    expect(percentile([42], 0)).toBe(42)
    expect(percentile([42], 50)).toBe(42)
    expect(percentile([42], 95)).toBe(42)
    expect(percentile([42], 100)).toBe(42)
  })

  it('computes exact linear-interpolated p50 and p95 for 10+ elements', () => {
    const values = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
    // n = 10:
    // p50 -> rank = 0.5 * 9 = 4.5 -> 50 + 0.5 * (60 - 50) = 55
    // p95 -> rank = 0.95 * 9 = 8.55 -> 90 + 0.55 * (100 - 90) = 95.5
    expect(percentile(values, 50)).toBe(55)
    expect(percentile(values, 95)).toBeCloseTo(95.5, 6)
  })

  it('computes exact p50 and p95 for 21 elements (integer ranks)', () => {
    const values = Array.from({ length: 21 }, (_, i) => i * 10)
    // n = 21: rank(50) = 10 -> 100, rank(95) = 19 -> 190
    expect(percentile(values, 50)).toBe(100)
    expect(percentile(values, 95)).toBe(190)
  })
})

describe('computeDeployLatency', () => {
  it('computes latency in seconds for valid ISO timestamps', () => {
    const result = computeDeployLatency({
      site: 'pubid',
      spokeMergedAt: '2026-04-01T10:00:00Z',
      hubDeployedAt: '2026-04-01T10:03:15Z',
      spokeRunUrl: 'https://github.com/riboseinc/pubid/actions/runs/1',
      hubRunUrl: 'https://github.com/riboseinc/www.ribose.com/actions/runs/2',
      commitSha: 'deadbeef',
    })

    expect(result).toEqual({
      site: 'pubid',
      spokeMergedAt: '2026-04-01T10:00:00Z',
      hubDeployedAt: '2026-04-01T10:03:15Z',
      latencySec: 195,
      spokeRunUrl: 'https://github.com/riboseinc/pubid/actions/runs/1',
      hubRunUrl: 'https://github.com/riboseinc/www.ribose.com/actions/runs/2',
      commitSha: 'deadbeef',
    })
  })

  it('throws on invalid timestamps', () => {
    expect(() =>
      computeDeployLatency({
        site: 'pubid',
        spokeMergedAt: 'not-a-date',
        hubDeployedAt: '2026-04-01T10:03:15Z',
      }),
    ).toThrow(/Invalid spokeMergedAt/)

    expect(() =>
      computeDeployLatency({
        site: 'pubid',
        spokeMergedAt: '2026-04-01T10:00:00Z',
        hubDeployedAt: '',
      }),
    ).toThrow(/Invalid hubDeployedAt/)
  })

  it('throws on negative latency when hubDeployedAt is before spokeMergedAt', () => {
    expect(() =>
      computeDeployLatency({
        site: 'pubid',
        spokeMergedAt: '2026-04-01T10:05:00Z',
        hubDeployedAt: '2026-04-01T10:03:00Z',
      }),
    ).toThrow(/Negative deploy latency/)
  })
})

describe('evaluateLatencyGate', () => {
  it('passes when 10+ samples have p50 < 300s and p95 < 900s', () => {
    const samples = makeSamples([90, 110, 120, 130, 140, 150, 160, 180, 200, 250])
    const gate = evaluateLatencyGate(samples)

    expect(gate.passed).toBe(true)
    expect(gate.sampleCount).toBe(10)
    expect(gate.p50Sec).toBeLessThan(300)
    expect(gate.p95Sec).toBeLessThan(900)
    expect(gate.minSec).toBe(90)
    expect(gate.maxSec).toBe(250)
    expect(gate.reasons).toEqual([])
  })

  it('fails when fewer than 10 samples exist even if latency is fast', () => {
    const samples = makeSamples([60, 70, 80, 90, 100])
    const gate = evaluateLatencyGate(samples)

    expect(gate.passed).toBe(false)
    expect(gate.sampleCount).toBe(5)
    expect(gate.reasons.some((r) => r.includes('Insufficient samples: 5 < 10'))).toBe(true)
  })

  it('fails when p50 >= 300s (5 min)', () => {
    const samples = makeSamples([250, 280, 290, 300, 310, 320, 330, 340, 350, 360])
    const gate = evaluateLatencyGate(samples)

    expect(gate.passed).toBe(false)
    expect(gate.p50Sec).toBeGreaterThanOrEqual(300)
    expect(gate.reasons.some((r) => r.includes('p50 latency'))).toBe(true)
  })

  it('fails when p95 >= 900s (15 min)', () => {
    const samples = makeSamples([100, 110, 120, 130, 140, 150, 160, 170, 850, 950])
    const gate = evaluateLatencyGate(samples)

    expect(gate.passed).toBe(false)
    expect(gate.p95Sec).toBeGreaterThanOrEqual(900)
    expect(gate.reasons.some((r) => r.includes('p95 latency'))).toBe(true)
  })
})

describe('extractSamplesFromRuns', () => {
  it('extracts successful repository_dispatch runs and skips failed or invalid ones', () => {
    const runs = [
      {
        conclusion: 'success',
        created_at: '2026-04-01T10:00:00Z',
        updated_at: '2026-04-01T10:02:00Z',
        html_url: 'https://github.com/riboseinc/www.ribose.com/actions/runs/1',
        head_sha: 'sha1',
        display_title: 'deploy',
      },
      {
        conclusion: 'failure',
        created_at: '2026-04-01T11:00:00Z',
        updated_at: '2026-04-01T11:02:00Z',
        html_url: 'https://github.com/riboseinc/www.ribose.com/actions/runs/2',
      },
      {
        conclusion: 'success',
        created_at: '2026-04-01T12:05:00Z',
        updated_at: '2026-04-01T12:00:00Z',
      },
    ]

    const samples = extractSamplesFromRuns(runs)
    expect(samples).toHaveLength(1)
    expect(samples[0].latencySec).toBe(120)
    expect(samples[0].hubRunUrl).toBe('https://github.com/riboseinc/www.ribose.com/actions/runs/1')
  })
})

describe('formatLatencyMarkdown', () => {
  it('renders table headers, p50/p95 lines, and PASS badge', () => {
    const samples = makeSamples([90, 110, 120, 130, 140, 150, 160, 180, 200, 250])
    const gate = evaluateLatencyGate(samples)
    const md = formatLatencyMarkdown({ gate, samples })

    expect(md).toContain('**Status:** PASS')
    expect(md).toContain('**Samples:** 10')
    expect(md).toContain('**p50:**')
    expect(md).toContain('**p95:**')
    expect(md).toContain('< 5m')
    expect(md).toContain('< 15m')
    expect(md).toContain('| # | Site | Spoke Merged (UTC) | Hub Live (UTC) | Latency | Hub Run |')
    expect(md).toContain('| 1 | site-1 |')
  })

  it('renders FAIL badge and gate failure reasons when gate fails', () => {
    const samples = makeSamples([60, 90])
    const gate = evaluateLatencyGate(samples)
    const md = formatLatencyMarkdown({ gate, samples })

    expect(md).toContain('**Status:** FAIL')
    expect(md).toContain('**Gate Failures:**')
    expect(md).toContain('Insufficient samples: 2 < 10 required')
  })
})

describe('.github/workflows/dispatch-latency.yml', () => {
  const rawWorkflow = readFileSync(WORKFLOW_PATH, 'utf8')
  const workflow = parseYaml(rawWorkflow)
  const steps: Array<{
    name?: string
    if?: string
    uses?: string
    run?: string
    env?: Record<string, string>
    with?: Record<string, unknown>
  }> = workflow?.jobs?.latency?.steps ?? []

  it('defines weekly Monday 06:00 UTC schedule and workflow_dispatch with optional inputs', () => {
    const schedules = workflow?.on?.schedule
    expect(Array.isArray(schedules)).toBe(true)
    expect(schedules).toEqual([{ cron: '0 6 * * 1' }])

    const inputs = workflow?.on?.workflow_dispatch?.inputs
    expect(inputs?.min_samples?.required).toBe(false)
    expect(inputs?.limit?.required).toBe(false)
  })

  it('sets least-privilege permissions (contents: read, actions: read)', () => {
    expect(workflow?.permissions).toEqual({
      contents: 'read',
      actions: 'read',
    })
  })

  it('sets up Node 22 with npm cache and runs npm ci', () => {
    const setupNode = steps.find((s) => s.uses?.startsWith('actions/setup-node@'))
    expect(setupNode).toBeDefined()
    expect(setupNode?.with?.['node-version']).toBe('22')
    expect(setupNode?.with?.cache).toBe('npm')

    const installStep = steps.find((s) => s.run?.trim() === 'npm ci')
    expect(installStep).toBeDefined()
  })

  it('correlates spoke merges with subsequent hub deploy runs for true merge->hub-listing latency', () => {
    const spokeMerges = [
      { site: 'fontist-org', spokeMergedAt: '2026-12-14T05:50:00Z', commitSha: 'abc123' },
      { site: 'pubid-com', spokeMergedAt: '2026-12-14T06:00:00Z', commitSha: 'def456' },
    ]
    const hubRuns = [
      {
        id: 101,
        conclusion: 'success',
        created_at: '2026-12-14T05:51:00Z',
        updated_at: '2026-12-14T05:52:30Z',
        html_url: 'https://github.com/riboseinc/www.ribose.com/actions/runs/101',
      },
      {
        id: 102,
        conclusion: 'success',
        created_at: '2026-12-14T06:01:00Z',
        updated_at: '2026-12-14T06:03:00Z',
        html_url: 'https://github.com/riboseinc/www.ribose.com/actions/runs/102',
      },
    ]

    const samples = correlateSpokeMergeToHubDeploy(spokeMerges, hubRuns)
    expect(samples).toHaveLength(2)
    expect(samples[0]).toMatchObject({
      site: 'fontist-org',
      latencySec: 150,
      measurementBasis: 'merge-to-hub',
      commitSha: 'abc123',
    })
    expect(samples[1]).toMatchObject({
      site: 'pubid-com',
      latencySec: 180,
      measurementBasis: 'merge-to-hub',
      commitSha: 'def456',
    })

    const md = formatLatencyMarkdown({ gate: evaluateLatencyGate(samples, { minSamples: 2 }), samples })
    expect(md).toContain('merge-to-hub (spoke merge -> hub deploy finished)')
  })

  it('invokes scripts/dispatch-latency.mjs with --markdown-out dispatch-latency.md and configurable gate enforcement', () => {
    const runStep = steps.find((s) => s.run?.includes('scripts/dispatch-latency.mjs'))
    expect(runStep).toBeDefined()
    expect(runStep?.run).toContain('--markdown-out dispatch-latency.md')
    expect(runStep?.run).toContain('ENFORCE_GATE')
    expect(runStep?.run).not.toMatch(/\$\{\{\s*inputs\./)
    expect(runStep?.env?.GH_TOKEN).toBe('${{ github.token }}')
    expect(workflow?.on?.workflow_dispatch?.inputs?.enforce_gate?.default).toBe(true)
  })

  it('appends dispatch-latency.md to GITHUB_STEP_SUMMARY', () => {
    const summaryStep = steps.find((s) => s.run?.includes('GITHUB_STEP_SUMMARY'))
    expect(summaryStep).toBeDefined()
    expect(summaryStep?.if).toBe('always()')
    expect(summaryStep?.run).toContain('dispatch-latency.md')
  })
})
