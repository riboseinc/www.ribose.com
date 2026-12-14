#!/usr/bin/env node
// Spoke merge -> hub listing dispatch latency measurement & gate CLI (issue #242).
// Queries riboseinc/www.ribose.com deploy.yml repository_dispatch runs via `gh api`,
// computes p50 / p95 deploy latency, and emits Markdown/JSON reports.
//
// usage: node scripts/dispatch-latency.mjs [options]
import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

export const DEFAULT_REPO = 'riboseinc/www.ribose.com'
export const DEFAULT_WORKFLOW = 'deploy.yml'
export const DEFAULT_MIN_SAMPLES = 10
export const DEFAULT_LIMIT = 20
export const DEFAULT_P50_GATE_SEC = 300
export const DEFAULT_P95_GATE_SEC = 900

const USAGE = `Usage: node scripts/dispatch-latency.mjs [options]

Options:
  --min-samples <n>     Minimum required samples for gate (default: ${DEFAULT_MIN_SAMPLES})
  --limit <n>           Max recent repository_dispatch runs to inspect (default: ${DEFAULT_LIMIT})
  --p50-gate-sec <n>    p50 latency gate in seconds (default: ${DEFAULT_P50_GATE_SEC})
  --p95-gate-sec <n>    p95 latency gate in seconds (default: ${DEFAULT_P95_GATE_SEC})
  --spoke-merges <path> JSON file of spoke merges ({ site, spokeMergedAt, ... }) to correlate with hub runs
  --json                Print JSON report to stdout
  --json-out <path>     Write JSON report to file
  --markdown-out <path> Write Markdown report to file
  --summary             Append Markdown report to $GITHUB_STEP_SUMMARY even with --markdown-out
  --no-fail             Exit 0 even if the latency gate fails
  -h, --help            Show this help message
`

function parsePositiveInt(raw, name) {
  if (!/^\d+$/.test(String(raw))) {
    throw new Error(`--${name} must be a positive integer, got: ${raw}`)
  }
  const n = Number(raw)
  if (!Number.isSafeInteger(n) || n < 1) {
    throw new Error(`--${name} must be a positive integer, got: ${raw}`)
  }
  return n
}

function parsePositiveNumber(raw, name) {
  const n = Number(raw)
  if (raw === '' || raw === null || raw === undefined || !Number.isFinite(n) || n <= 0) {
    throw new Error(`--${name} must be a positive number, got: ${raw}`)
  }
  return n
}

/**
 * Parse CLI arguments for dispatch-latency.
 * @param {string[]} [argv]
 */
export function parseLatencyArgs(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv,
    options: {
      'min-samples': { type: 'string', default: String(DEFAULT_MIN_SAMPLES) },
      limit: { type: 'string', default: String(DEFAULT_LIMIT) },
      'p50-gate-sec': { type: 'string', default: String(DEFAULT_P50_GATE_SEC) },
      'p95-gate-sec': { type: 'string', default: String(DEFAULT_P95_GATE_SEC) },
      'spoke-merges': { type: 'string' },
      json: { type: 'boolean', default: false },
      'json-out': { type: 'string' },
      'markdown-out': { type: 'string' },
      summary: { type: 'boolean', default: false },
      'no-fail': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  })

  if (values.help) {
    return {
      minSamples: DEFAULT_MIN_SAMPLES,
      limit: DEFAULT_LIMIT,
      p50GateSec: DEFAULT_P50_GATE_SEC,
      p95GateSec: DEFAULT_P95_GATE_SEC,
      spokeMerges: undefined,
      json: false,
      jsonOut: undefined,
      markdownOut: undefined,
      summary: false,
      noFail: false,
      help: true,
    }
  }

  return {
    minSamples: parsePositiveInt(values['min-samples'], 'min-samples'),
    limit: parsePositiveInt(values.limit, 'limit'),
    p50GateSec: parsePositiveNumber(values['p50-gate-sec'], 'p50-gate-sec'),
    p95GateSec: parsePositiveNumber(values['p95-gate-sec'], 'p95-gate-sec'),
    spokeMerges: values['spoke-merges'],
    json: Boolean(values.json),
    jsonOut: values['json-out'],
    markdownOut: values['markdown-out'],
    summary: Boolean(values.summary),
    noFail: Boolean(values['no-fail']),
    help: false,
  }
}

/**
 * Compute linear-interpolated percentile (R-7 / Excel PERCENTILE.INC).
 *
 * Formula for n sorted elements (0-indexed) and p in [0, 100]:
 *   rank   = (p / 100) * (n - 1)
 *   lower  = Math.floor(rank)
 *   upper  = Math.ceil(rank)
 *   weight = rank - lower
 *   value  = sorted[lower] + weight * (sorted[upper] - sorted[lower])
 *
 * Returns `null` for an empty array.
 *
 * @param {number[]} sortedValues
 * @param {number} p
 * @returns {number | null}
 */
export function percentile(sortedValues, p) {
  if (!Array.isArray(sortedValues) || sortedValues.length === 0) {
    return null
  }
  if (!Number.isFinite(p) || p < 0 || p > 100) {
    throw new Error(`Percentile p must be between 0 and 100, got: ${p}`)
  }

  const sorted = [...sortedValues].sort((a, b) => a - b)
  for (const v of sorted) {
    if (!Number.isFinite(v)) {
      throw new Error(`Percentile values must be finite numbers, got: ${v}`)
    }
  }

  if (sorted.length === 1) {
    return sorted[0]
  }

  const rank = (p / 100) * (sorted.length - 1)
  const lower = Math.floor(rank)
  const upper = Math.ceil(rank)
  const weight = rank - lower
  return sorted[lower] + weight * (sorted[upper] - sorted[lower])
}

function parseIsoTimestampMs(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Invalid ${label} timestamp: expected non-empty ISO string`)
  }
  const ms = Date.parse(value)
  if (!Number.isFinite(ms)) {
    throw new Error(`Invalid ${label} timestamp: ${value}`)
  }
  return ms
}

/**
 * Validate timestamps and compute deploy latency in seconds.
 *
 * @param {object} input
 * @param {string} [input.site]
 * @param {string} input.spokeMergedAt
 * @param {string} input.hubDeployedAt
 * @param {string} [input.spokeRunUrl]
 * @param {string} [input.hubRunUrl]
 * @param {string} [input.commitSha]
 */
export function computeDeployLatency({
  site,
  spokeMergedAt,
  hubDeployedAt,
  spokeRunUrl = null,
  hubRunUrl = null,
  commitSha = null,
}) {
  const spokeMs = parseIsoTimestampMs(spokeMergedAt, 'spokeMergedAt')
  const hubMs = parseIsoTimestampMs(hubDeployedAt, 'hubDeployedAt')
  const latencySec = (hubMs - spokeMs) / 1000

  if (latencySec < 0) {
    throw new Error(
      `Negative deploy latency (${latencySec}s): hubDeployedAt (${hubDeployedAt}) is before spokeMergedAt (${spokeMergedAt})`,
    )
  }

  return {
    site: site || 'unknown',
    spokeMergedAt,
    hubDeployedAt,
    latencySec,
    spokeRunUrl,
    hubRunUrl,
    commitSha,
  }
}

/**
 * Evaluate dispatch latency samples against acceptance gates.
 *
 * @param {Array<{ latencySec: number }>} samples
 * @param {{ minSamples?: number, p50GateSec?: number, p95GateSec?: number }} [options]
 */
export function evaluateLatencyGate(
  samples,
  {
    minSamples = DEFAULT_MIN_SAMPLES,
    p50GateSec = DEFAULT_P50_GATE_SEC,
    p95GateSec = DEFAULT_P95_GATE_SEC,
  } = {},
) {
  const latencies = (Array.isArray(samples) ? samples : [])
    .map((s) => s?.latencySec)
    .filter((v) => typeof v === 'number' && Number.isFinite(v))
    .sort((a, b) => a - b)

  const sampleCount = latencies.length
  const p50Sec = percentile(latencies, 50)
  const p95Sec = percentile(latencies, 95)
  const minSec = sampleCount > 0 ? latencies[0] : null
  const maxSec = sampleCount > 0 ? latencies[sampleCount - 1] : null

  const reasons = []
  if (sampleCount < minSamples) {
    reasons.push(`Insufficient samples: ${sampleCount} < ${minSamples} required`)
  }
  if (p50Sec !== null && p50Sec >= p50GateSec) {
    reasons.push(`p50 latency ${Math.round(p50Sec)}s >= ${p50GateSec}s gate`)
  }
  if (p95Sec !== null && p95Sec >= p95GateSec) {
    reasons.push(`p95 latency ${Math.round(p95Sec)}s >= ${p95GateSec}s gate`)
  }

  const passed =
    sampleCount >= minSamples &&
    p50Sec !== null &&
    p50Sec < p50GateSec &&
    p95Sec !== null &&
    p95Sec < p95GateSec

  return {
    sampleCount,
    minSamples,
    p50Sec,
    p95Sec,
    minSec,
    maxSec,
    p50GateSec,
    p95GateSec,
    passed,
    reasons,
  }
}

function formatDuration(sec) {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) {
    return '—'
  }
  const rounded = Math.round(sec)
  const mins = Math.floor(rounded / 60)
  const remSec = rounded % 60
  if (mins === 0) {
    return `${remSec}s`
  }
  if (remSec === 0) {
    return `${mins}m`
  }
  return `${mins}m ${remSec}s`
}

function formatUtc(iso) {
  if (!iso) return '—'
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return String(iso)
  return new Date(ms).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC')
}

/**
 * Render a Markdown latency report.
 *
 * @param {object} report
 */
export function formatLatencyMarkdown(report) {
  const gate = report.gate ?? {}
  const samples = Array.isArray(report.samples) ? report.samples : []
  const statusBadge = gate.passed ? 'PASS' : 'FAIL'

  const hasMergeBasis = samples.some((s) => s.measurementBasis === 'merge-to-hub')
  const hasHubOnlyBasis = samples.some((s) => s.measurementBasis === 'hub-run-only')
  const basisLabel =
    samples.length === 0
      ? 'none'
      : hasMergeBasis && !hasHubOnlyBasis
        ? 'merge-to-hub (spoke merge -> hub deploy finished)'
        : hasMergeBasis && hasHubOnlyBasis
          ? 'mixed (merge-to-hub + hub-run-only fallback)'
          : 'hub-run-only (dispatch received -> hub deploy finished; pass --spoke-merges for full merge->hub-listing latency)'

  const lines = [
    '# Spoke-to-Hub Dispatch Latency Report',
    '',
    `- **Status:** ${statusBadge}`,
    `- **Samples:** ${gate.sampleCount ?? samples.length} (min required: ${gate.minSamples ?? DEFAULT_MIN_SAMPLES})`,
    `- **Measurement basis:** ${basisLabel}`,
    `- **p50:** ${formatDuration(gate.p50Sec)} (${gate.p50Sec !== null && gate.p50Sec !== undefined ? `${Math.round(gate.p50Sec)}s` : 'n/a'}) — gate: \`< ${formatDuration(gate.p50GateSec)}\` (${gate.p50GateSec}s)`,
    `- **p95:** ${formatDuration(gate.p95Sec)} (${gate.p95Sec !== null && gate.p95Sec !== undefined ? `${Math.round(gate.p95Sec)}s` : 'n/a'}) — gate: \`< ${formatDuration(gate.p95GateSec)}\` (${gate.p95GateSec}s)`,
    `- **Range:** min ${formatDuration(gate.minSec)}, max ${formatDuration(gate.maxSec)}`,
  ]

  if (Array.isArray(gate.reasons) && gate.reasons.length > 0) {
    lines.push(`- **Gate Failures:** ${gate.reasons.join('; ')}`)
  }

  lines.push(
    '',
    '| # | Site | Spoke Merged (UTC) | Hub Live (UTC) | Latency | Hub Run |',
    '| --- | --- | --- | --- | --- | --- |',
  )

  if (samples.length === 0) {
    lines.push('| — | — | — | — | — | No completed repository_dispatch runs found |')
  } else {
    samples.forEach((s, idx) => {
      const runLink = s.hubRunUrl ? `[run](${s.hubRunUrl})` : '—'
      lines.push(
        `| ${idx + 1} | ${s.site || 'unknown'} | ${formatUtc(s.spokeMergedAt)} | ${formatUtc(s.hubDeployedAt)} | ${formatDuration(s.latencySec)} (${Math.round(s.latencySec)}s) | ${runLink} |`,
      )
    })
  }

  lines.push('')
  return lines.join('\n')
}

/**
 * Correlate spoke merge records with the earliest subsequent successful hub
 * repository_dispatch deploy run to measure true merge -> hub-listing latency.
 *
 * @param {Array<{ site: string, spokeMergedAt: string, spokeRunUrl?: string, commitSha?: string }>} spokeMerges
 * @param {Array<Record<string, any>>} hubRuns
 */
export function correlateSpokeMergeToHubDeploy(spokeMerges, hubRuns) {
  if (!Array.isArray(spokeMerges) || !Array.isArray(hubRuns)) return []

  const eligibleHubRuns = hubRuns
    .filter((r) => r && typeof r === 'object' && (!r.conclusion || r.conclusion === 'success'))
    .map((r) => ({
      run: r,
      createdMs: Date.parse(r.created_at),
      deployedAt: r.hubDeployedAt || r.updated_at,
    }))
    .filter((r) => Number.isFinite(r.createdMs) && typeof r.deployedAt === 'string')
    .sort((a, b) => a.createdMs - b.createdMs)

  const usedRunIds = new Set()
  const samples = []

  const sortedMerges = [...spokeMerges]
    .filter((m) => m && typeof m === 'object' && typeof m.spokeMergedAt === 'string')
    .sort((a, b) => Date.parse(a.spokeMergedAt) - Date.parse(b.spokeMergedAt))

  for (const merge of sortedMerges) {
    const mergedMs = Date.parse(merge.spokeMergedAt)
    if (!Number.isFinite(mergedMs)) continue

    const match = eligibleHubRuns.find((candidate, idx) => {
      const key = candidate.run.id ?? idx
      if (usedRunIds.has(key)) return false
      return candidate.createdMs >= mergedMs
    })
    if (!match) continue

    const matchKey = match.run.id ?? eligibleHubRuns.indexOf(match)
    usedRunIds.add(matchKey)

    try {
      const sample = computeDeployLatency({
        site: merge.site || match.run.site || 'unknown',
        spokeMergedAt: merge.spokeMergedAt,
        hubDeployedAt: match.deployedAt,
        spokeRunUrl: merge.spokeRunUrl ?? null,
        hubRunUrl: match.run.html_url ?? null,
        commitSha: merge.commitSha ?? match.run.head_sha ?? null,
      })
      samples.push({ ...sample, measurementBasis: 'merge-to-hub' })
    } catch {
      // Skip malformed or negative-latency pair
    }
  }

  return samples
}

/**
 * Convert GitHub Actions workflow_runs API items into latency samples.
 *
 * @param {Array<Record<string, any>>} runs
 */
export function extractSamplesFromRuns(runs) {
  if (!Array.isArray(runs)) return []
  const samples = []

  for (const run of runs) {
    if (!run || typeof run !== 'object') continue
    if (run.conclusion && run.conclusion !== 'success') continue

    const hasSpokeMergedAt = typeof run.spokeMergedAt === 'string' && run.spokeMergedAt.trim().length > 0
    const spokeMergedAt = hasSpokeMergedAt ? run.spokeMergedAt : run.created_at
    const hubDeployedAt = run.hubDeployedAt || run.updated_at
    if (!spokeMergedAt || !hubDeployedAt) continue

    try {
      const sample = computeDeployLatency({
        site: run.site || run.display_title || 'spoke',
        spokeMergedAt,
        hubDeployedAt,
        spokeRunUrl: run.spokeRunUrl ?? null,
        hubRunUrl: run.html_url ?? null,
        commitSha: run.head_sha ?? null,
      })
      samples.push({
        ...sample,
        measurementBasis: hasSpokeMergedAt ? 'merge-to-hub' : 'hub-run-only',
      })
    } catch {
      // Skip malformed or negative-latency runs
    }
  }

  return samples
}

function fetchDispatchRuns(limit, repo = DEFAULT_REPO, workflow = DEFAULT_WORKFLOW) {
  const endpoint = `repos/${repo}/actions/workflows/${workflow}/runs?event=repository_dispatch&status=completed&per_page=${limit}`
  const stdout = execFileSync('gh', ['api', endpoint], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const parsed = JSON.parse(stdout)
  return Array.isArray(parsed?.workflow_runs) ? parsed.workflow_runs : []
}

function writeFileWithDir(filePath, content) {
  mkdirSync(dirname(resolve(filePath)), { recursive: true })
  writeFileSync(filePath, content, 'utf8')
}

function runCli() {
  let args
  try {
    args = parseLatencyArgs()
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err))
    process.exit(2)
  }

  if (args.help) {
    process.stdout.write(USAGE)
    process.exit(0)
  }

  let runs
  try {
    runs = fetchDispatchRuns(args.limit)
  } catch (err) {
    console.error(
      `Failed to query GitHub Actions runs via gh api: ${err instanceof Error ? err.message : String(err)}`,
    )
    process.exit(1)
  }

  let samples
  if (args.spokeMerges) {
    try {
      const spokeMerges = JSON.parse(readFileSync(args.spokeMerges, 'utf8'))
      samples = correlateSpokeMergeToHubDeploy(spokeMerges, runs)
    } catch (err) {
      console.error(
        `Failed to read/parse --spoke-merges (${args.spokeMerges}): ${err instanceof Error ? err.message : String(err)}`,
      )
      process.exitCode = 2
      return
    }
  } else {
    samples = extractSamplesFromRuns(runs)
  }
  const gate = evaluateLatencyGate(samples, {
    minSamples: args.minSamples,
    p50GateSec: args.p50GateSec,
    p95GateSec: args.p95GateSec,
  })

  const report = {
    generatedAt: new Date().toISOString(),
    repo: DEFAULT_REPO,
    workflow: DEFAULT_WORKFLOW,
    event: 'repository_dispatch',
    gate,
    samples,
  }

  const markdown = formatLatencyMarkdown(report)
  const jsonText = `${JSON.stringify(report, null, 2)}\n`

  if (args.jsonOut) {
    writeFileWithDir(args.jsonOut, jsonText)
  }
  if (args.markdownOut) {
    writeFileWithDir(args.markdownOut, markdown)
  }

  if (args.json) {
    process.stdout.write(jsonText)
  } else if (!args.markdownOut) {
    process.stdout.write(markdown)
  }

  const stepSummaryPath = process.env.GITHUB_STEP_SUMMARY
  if (stepSummaryPath && (!args.markdownOut || args.summary)) {
    appendFileSync(stepSummaryPath, `${markdown}\n`, 'utf8')
  }

  if (!gate.passed && !args.noFail) {
    process.exitCode = 1
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  runCli()
}
