#!/usr/bin/env node
// Spoke dispatch coverage check script (issue #242).
// Enumerates all checkable NewsML-G2 spoke sites from @riboseinc/wire/sites,
// inspects each spoke repository's workflow for non-blocking spoke.yaml-driven
// hub dispatch, queries recent repository_dispatch runs on riboseinc/www.ribose.com,
// and emits Markdown/JSON coverage reports.
//
// usage: node scripts/dispatch-coverage.mjs [options]
import { execFile } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { parse as parseYaml } from 'yaml'
import { isCheckableSite, loadWireSites, selectSites } from './newsml-feeds.mjs'

const HUB_REPO = 'riboseinc/www.ribose.com'

const REPO_OVERRIDES_BY_ID = {
  'metanorma-org': 'metanorma/metanorma.org',
  'tebako-org': 'tamatebako/tebako.org',
  'relaton-org': 'relaton/relaton.org',
  'capsium-org': 'capsiums/capsium.github.io',
  'metfont-org': 'MetFont/metfont.github.io',
  'ribose-com': 'riboseinc/www.ribose.com',
}

const REPO_OVERRIDES_BY_HOST = {
  'metanorma.org': 'metanorma/metanorma.org',
  'tebako.org': 'tamatebako/tebako.org',
  'relaton.org': 'relaton/relaton.org',
  'capsium.org': 'capsiums/capsium.github.io',
  'metfont.org': 'MetFont/metfont.github.io',
  'ribose.com': 'riboseinc/www.ribose.com',
}

const USAGE = `Usage: node scripts/dispatch-coverage.mjs [options]

Options:
  --days <n>            Trailing window in days (positive integer, default: 30)
  --only <ids>          Comma-separated site IDs or names to check
  --concurrency <n>     Max concurrent GitHub API checks (default: 4)
  --json                Print JSON report to stdout
  --json-out <path>     Write JSON report to file
  --markdown-out <path> Write Markdown report to file
  --no-fail             Exit 0 even when some sites are not dispatch-capable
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

export function parseCoverageArgs(argv = process.argv.slice(2)) {
  const { values } = parseArgs({
    args: argv,
    options: {
      days: { type: 'string', default: '30' },
      only: { type: 'string' },
      concurrency: { type: 'string', default: '4' },
      json: { type: 'boolean', default: false },
      'json-out': { type: 'string' },
      'markdown-out': { type: 'string' },
      'no-fail': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  })

  const days = parsePositiveInt(values.days, 'days')
  const concurrency = parsePositiveInt(values.concurrency, 'concurrency')

  return {
    days,
    only: values.only,
    concurrency,
    json: Boolean(values.json),
    jsonOut: values['json-out'],
    markdownOut: values['markdown-out'],
    noFail: Boolean(values['no-fail']),
    help: Boolean(values.help),
  }
}

export function inferRepoFromSite(site) {
  if (!site || typeof site !== 'object') return null

  if (typeof site.repo === 'string' && site.repo.trim().includes('/')) {
    return site.repo.trim()
  }

  const id = typeof site.id === 'string' ? site.id.trim() : ''
  if (id && REPO_OVERRIDES_BY_ID[id]) {
    return REPO_OVERRIDES_BY_ID[id]
  }

  if (typeof site.url === 'string' && site.url.trim().length > 0) {
    let parsed
    try {
      parsed = new URL(site.url.trim())
    } catch {
      return null
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }

    const host = parsed.hostname.toLowerCase()
    if (!host || host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host) || !host.includes('.')) {
      return null
    }

    if (host.endsWith('.github.io')) {
      const owner = host.slice(0, -'.github.io'.length)
      if (owner && !owner.includes('.')) {
        return `${owner}/${host}`
      }
      return null
    }

    const bare = host.replace(/^www\./, '')
    if (REPO_OVERRIDES_BY_HOST[bare]) {
      return REPO_OVERRIDES_BY_HOST[bare]
    }

    const parts = bare.split('.')
    if (parts.length >= 2 && parts[0]) {
      return `${parts[0]}/${parts[0]}.github.io`
    }
  }

  return null
}

function collectJobSteps(doc) {
  const jobs = []
  if (!doc || typeof doc !== 'object' || !doc.jobs || typeof doc.jobs !== 'object') {
    return jobs
  }
  for (const [jobId, job] of Object.entries(doc.jobs)) {
    if (!job || typeof job !== 'object') continue
    const steps = Array.isArray(job.steps) ? job.steps : []
    jobs.push({ jobId, job, steps })
  }
  return jobs
}

export function analyzeWorkflowDispatchCapability(workflowYaml) {
  if (typeof workflowYaml !== 'string' || workflowYaml.trim().length === 0) {
    return {
      hasDispatch: false,
      eventTypeMatches: false,
      readsConfig: false,
      nonBlocking: false,
      surfacesFailure: false,
      reasons: ['workflow YAML is missing or empty'],
    }
  }

  let doc
  try {
    doc = parseYaml(workflowYaml)
  } catch (err) {
    return {
      hasDispatch: false,
      eventTypeMatches: false,
      readsConfig: false,
      nonBlocking: false,
      surfacesFailure: false,
      reasons: [`invalid workflow YAML: ${err instanceof Error ? err.message : String(err)}`],
    }
  }

  if (!doc || typeof doc !== 'object') {
    return {
      hasDispatch: false,
      eventTypeMatches: false,
      readsConfig: false,
      nonBlocking: false,
      surfacesFailure: false,
      reasons: ['workflow YAML did not parse to an object'],
    }
  }

  const dispatchTargetRe = /riboseinc\/www\.ribose\.com\/dispatches\b/
  const jobs = collectJobSteps(doc)

  let matchedJob = null
  let dispatchSteps = []

  for (const entry of jobs) {
    const matching = entry.steps.filter(
      (step) => step && typeof step === 'object' && typeof step.run === 'string' && dispatchTargetRe.test(step.run),
    )
    if (matching.length > 0) {
      matchedJob = entry
      dispatchSteps = matching
      break
    }
  }

  const hasDispatch = dispatchSteps.length > 0 || dispatchTargetRe.test(workflowYaml)
  if (!hasDispatch) {
    return {
      hasDispatch: false,
      eventTypeMatches: false,
      readsConfig: false,
      nonBlocking: false,
      surfacesFailure: false,
      reasons: ['missing POST to riboseinc/www.ribose.com/dispatches'],
    }
  }

  const stepRuns = dispatchSteps.map((s) => s.run).join('\n')
  const jobRuns = matchedJob
    ? matchedJob.steps
        .filter((s) => s && typeof s === 'object' && typeof s.run === 'string')
        .map((s) => s.run)
        .join('\n')
    : workflowYaml

  const eventTypeMatches = /spoke-published/.test(stepRuns || workflowYaml)

  const readsSpokeYaml = /\bspoke\.yaml\b/.test(jobRuns)
  const hasHardcodedSite = /["']site["']\s*:\s*["'][a-z0-9-]+["']/i.test(stepRuns || workflowYaml)
  const readsConfig = readsSpokeYaml && !hasHardcodedSite

  const stepContinueOnError = dispatchSteps.some(
    (s) => s['continue-on-error'] === true || s['continue-on-error'] === 'true',
  )
  const jobContinueOnError = Boolean(
    matchedJob?.job &&
      (matchedJob.job['continue-on-error'] === true || matchedJob.job['continue-on-error'] === 'true'),
  )
  const handlesCurlFailureInScript =
    /\bif\s+!\s+curl\b/.test(stepRuns) ||
    /\bcurl\b[\s\S]*\|\|/.test(stepRuns) ||
    /\bset\s+\+e\b/.test(stepRuns)
  const nonBlocking = stepContinueOnError || jobContinueOnError || handlesCurlFailureInScript

  const surfacesFailure =
    /GITHUB_STEP_SUMMARY/.test(jobRuns) || /::warning::/.test(jobRuns)

  const reasons = []
  if (!eventTypeMatches) {
    reasons.push('dispatch payload does not use event_type "spoke-published"')
  }
  if (!readsConfig) {
    reasons.push('site ID is hardcoded instead of read from spoke.yaml')
  }
  if (!nonBlocking) {
    reasons.push('dispatch step is blocking (fails deploy on dispatch error)')
  }
  if (!surfacesFailure) {
    reasons.push('dispatch failure is not surfaced to $GITHUB_STEP_SUMMARY or ::warning::')
  }

  return {
    hasDispatch,
    eventTypeMatches,
    readsConfig,
    nonBlocking,
    surfacesFailure,
    reasons,
  }
}

function extractDispatchTimestamp(entry) {
  if (typeof entry === 'string') {
    const ms = Date.parse(entry)
    return Number.isNaN(ms) ? null : ms
  }
  if (!entry || typeof entry !== 'object') return null
  const raw = entry.created_at ?? entry.createdAt ?? entry.timestamp ?? entry.at
  if (typeof raw !== 'string' || !raw.trim()) return null
  const ms = Date.parse(raw)
  return Number.isNaN(ms) ? null : ms
}

function dispatchMatchesSite(entry, siteId) {
  if (!entry || typeof entry !== 'object') return false
  const explicitSite = entry.site ?? entry.siteId ?? entry.client_payload?.site
  if (typeof explicitSite === 'string' && explicitSite.trim().length > 0) {
    return explicitSite.trim() === siteId
  }
  return false
}

export function evaluateSiteCoverage({
  site,
  repo,
  workflowAnalysis,
  recentDispatches = [],
  windowDays = 30,
  now = new Date(),
}) {
  const id = site?.id ?? ''
  const name = site?.name ?? id
  const url = site?.url ?? ''
  const resolvedRepo = repo !== undefined ? repo : inferRepoFromSite(site)

  const nowMs =
    now instanceof Date ? now.getTime() : typeof now === 'number' ? now : Date.parse(String(now))
  const cutoffMs = nowMs - windowDays * 24 * 60 * 60 * 1000

  const timestamps = (Array.isArray(recentDispatches) ? recentDispatches : [])
    .filter((d) => dispatchMatchesSite(d, id))
    .map(extractDispatchTimestamp)
    .filter((ms) => ms !== null)
    .sort((a, b) => b - a)

  const inWindow = timestamps.filter((ms) => ms >= cutoffMs && ms <= nowMs)
  const dispatchCountInWindow = inWindow.length
  const lastDispatchAt = timestamps.length > 0 ? new Date(timestamps[0]).toISOString() : null

  if (!resolvedRepo) {
    return {
      id,
      name,
      url,
      repo: null,
      status: 'exception',
      dispatchCountInWindow,
      lastDispatchAt,
      workflowCapable: false,
      reason: 'could not infer GitHub repository from site metadata',
    }
  }

  if (!workflowAnalysis || typeof workflowAnalysis !== 'object') {
    return {
      id,
      name,
      url,
      repo: resolvedRepo,
      status: 'exception',
      dispatchCountInWindow,
      lastDispatchAt,
      workflowCapable: false,
      reason: 'workflow analysis unavailable',
    }
  }

  if (typeof workflowAnalysis.error === 'string' && workflowAnalysis.error.trim().length > 0) {
    return {
      id,
      name,
      url,
      repo: resolvedRepo,
      status: 'exception',
      dispatchCountInWindow,
      lastDispatchAt,
      workflowCapable: false,
      reason: workflowAnalysis.error.trim(),
    }
  }

  const workflowCapable = Boolean(
    workflowAnalysis.hasDispatch &&
      workflowAnalysis.eventTypeMatches &&
      workflowAnalysis.readsConfig &&
      workflowAnalysis.nonBlocking &&
      workflowAnalysis.surfacesFailure,
  )

  if (workflowCapable) {
    return {
      id,
      name,
      url,
      repo: resolvedRepo,
      status: 'dispatch-capable',
      dispatchCountInWindow,
      lastDispatchAt,
      workflowCapable: true,
      reason: '',
    }
  }

  const reasons = Array.isArray(workflowAnalysis.reasons)
    ? workflowAnalysis.reasons.map((r) => String(r).trim()).filter(Boolean)
    : []

  return {
    id,
    name,
    url,
    repo: resolvedRepo,
    status: 'not-capable',
    dispatchCountInWindow,
    lastDispatchAt,
    workflowCapable: false,
    reason: reasons.length > 0 ? reasons.join('; ') : 'workflow does not meet dispatch capability requirements',
  }
}

export function buildCoverageReport({
  sites = [],
  evaluations = [],
  windowDays = 30,
  generatedAt = new Date().toISOString(),
}) {
  const totalSites = Array.isArray(sites) && sites.length > 0 ? sites.length : evaluations.length
  const capableCount = evaluations.filter((e) => e.status === 'dispatch-capable').length
  const notCapableCount = evaluations.filter((e) => e.status === 'not-capable').length
  const exceptionCount = evaluations.filter((e) => e.status === 'exception').length
  const allCapable = capableCount === totalSites
  const everyNonCapableDocumented = evaluations.every(
    (e) =>
      e.status === 'dispatch-capable' ||
      (typeof e.reason === 'string' && e.reason.trim().length > 0),
  )
  const gatePassed = allCapable

  return {
    generatedAt,
    windowDays,
    totalSites,
    capableCount,
    notCapableCount,
    exceptionCount,
    allCapable,
    everyNonCapableDocumented,
    gatePassed,
    sites: evaluations,
  }
}

function escapeCell(value) {
  return String(value ?? '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
}

export function formatCoverageMarkdown(report) {
  const lines = [
    '# Spoke Dispatch Coverage Report',
    '',
    `- **Generated**: ${report.generatedAt}`,
    `- **Trailing window**: ${report.windowDays} days`,
    `- **Dispatch-capable**: ${report.capableCount}/${report.totalSites}`,
    `- **Not capable**: ${report.notCapableCount}`,
    `- **Exceptions**: ${report.exceptionCount}`,
    `- **Gate passed**: ${report.gatePassed ? 'yes' : 'no'}`,
    '',
    `| Site ID | Name | Repo | Status | Dispatches (${report.windowDays}d) | Last Dispatch | Reason / Notes |`,
    '| --- | --- | --- | --- | ---: | --- | --- |',
  ]

  for (const s of report.sites) {
    lines.push(
      `| ${escapeCell(s.id)} | ${escapeCell(s.name)} | ${escapeCell(s.repo ?? '—')} | ${escapeCell(s.status)} | ${s.dispatchCountInWindow} | ${escapeCell(s.lastDispatchAt ?? '—')} | ${escapeCell(s.reason || '—')} |`,
    )
  }

  return lines.join('\n') + '\n'
}

function ghApiJson(endpoint) {
  return new Promise((resolvePromise, rejectPromise) => {
    execFile('gh', ['api', endpoint], { maxBuffer: 10 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        const detail = (stderr && stderr.trim().split('\n')[0]) || err.message || String(err)
        rejectPromise(new Error(detail))
        return
      }
      try {
        resolvePromise(JSON.parse(stdout))
      } catch (parseErr) {
        rejectPromise(new Error(`invalid JSON from gh api ${endpoint}: ${parseErr.message}`))
      }
    })
  })
}

export function selectBestWorkflowAnalysis(analyses) {
  const valid = (Array.isArray(analyses) ? analyses : []).filter(
    (a) => a && typeof a === 'object' && !a.error,
  )
  if (valid.length === 0) return null

  const score = (a) =>
    (a.hasDispatch ? 16 : 0) +
    (a.eventTypeMatches ? 8 : 0) +
    (a.readsConfig ? 4 : 0) +
    (a.nonBlocking ? 2 : 0) +
    (a.surfacesFailure ? 1 : 0)

  return valid.reduce((best, cur) => (score(cur) > score(best) ? cur : best), valid[0])
}

async function fetchRecentHubDispatches() {
  try {
    const data = await ghApiJson(
      `repos/${HUB_REPO}/actions/workflows/deploy.yml/runs?event=repository_dispatch&per_page=100`,
    )
    return {
      runs: Array.isArray(data?.workflow_runs) ? data.workflow_runs : [],
      error: null,
    }
  } catch (err) {
    return {
      runs: [],
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

async function fetchSpokeWorkflowAnalysis(repo) {
  if (!repo) return null

  let workflowFiles = []
  try {
    const entries = await ghApiJson(`repos/${repo}/contents/.github/workflows`)
    if (Array.isArray(entries)) {
      workflowFiles = entries
        .filter(
          (e) =>
            e &&
            e.type === 'file' &&
            typeof e.path === 'string' &&
            /\.(ya?ml)$/i.test(e.name ?? e.path),
        )
        .map((e) => e.path)
    }
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    return { error: `failed to list .github/workflows (${detail})` }
  }

  if (workflowFiles.length === 0) {
    return { error: 'no workflow YAML files found in .github/workflows' }
  }

  const analyses = []
  let lastError = null

  for (const path of workflowFiles) {
    try {
      const data = await ghApiJson(`repos/${repo}/contents/${path}`)
      if (typeof data?.content === 'string' && data.content.trim().length > 0) {
        const yaml = Buffer.from(data.content, 'base64').toString('utf8')
        analyses.push({ ...analyzeWorkflowDispatchCapability(yaml), workflowPath: path })
      } else {
        lastError = `empty or >1MB content for ${path}`
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err)
    }
  }

  const best = selectBestWorkflowAnalysis(analyses)
  if (best) return best

  return { error: `failed to fetch workflow (${lastError ?? 'no readable workflows'})` }
}

async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length)
  let nextIndex = 0

  async function runWorker() {
    while (nextIndex < items.length) {
      const idx = nextIndex++
      results[idx] = await worker(items[idx])
    }
  }

  const workerCount = Math.min(limit, Math.max(1, items.length))
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()))
  return results
}

async function runCli() {
  let args
  try {
    args = parseCoverageArgs(process.argv.slice(2))
  } catch (err) {
    console.error(err.message)
    process.exit(2)
  }

  if (args.help) {
    process.stdout.write(USAGE)
    process.exit(0)
  }

  let sites
  try {
    const allSites = loadWireSites()
    sites = args.only ? selectSites(allSites, args.only) : allSites.filter(isCheckableSite)
  } catch (err) {
    console.error(err.message)
    process.exit(2)
  }

  const now = new Date()
  const hubDispatches = await fetchRecentHubDispatches()
  if (hubDispatches.error) {
    console.error(`warning: failed to fetch hub repository_dispatch runs: ${hubDispatches.error}`)
  }

  const evaluations = await runWithConcurrency(sites, args.concurrency, async (site) => {
    const repo = inferRepoFromSite(site)
    const workflowAnalysis = repo ? await fetchSpokeWorkflowAnalysis(repo) : null
    return evaluateSiteCoverage({
      site,
      repo,
      workflowAnalysis,
      recentDispatches: hubDispatches.runs,
      windowDays: args.days,
      now,
    })
  })

  const report = buildCoverageReport({
    sites,
    evaluations,
    windowDays: args.days,
    generatedAt: now.toISOString(),
  })

  const markdown = formatCoverageMarkdown(report)

  if (args.jsonOut) {
    mkdirSync(dirname(args.jsonOut), { recursive: true })
    writeFileSync(args.jsonOut, JSON.stringify(report, null, 2) + '\n', 'utf8')
  }

  if (args.markdownOut) {
    mkdirSync(dirname(args.markdownOut), { recursive: true })
    writeFileSync(args.markdownOut, markdown, 'utf8')
  }

  if (args.json) {
    process.stdout.write(JSON.stringify(report, null, 2) + '\n')
  } else {
    process.stdout.write(markdown)
  }

  process.exitCode = report.allCapable || args.noFail ? 0 : 1
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  await runCli()
}
