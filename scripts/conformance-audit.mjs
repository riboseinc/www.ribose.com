// Shared helpers for the network-wide URL conformance audit (issue #241).
// Loads the wire sites registry from @riboseinc/wire/sites and provides pure
// helpers for normalizing sites, filtering, parsing checker output,
// summarizing results, formatting Markdown reports, and building issue payloads.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { parse as parseYaml } from 'yaml'

const require = createRequire(import.meta.url)

function parseHttpUrl(value) {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    return { parsed, trimmed }
  } catch {
    return null
  }
}

// Normalizes a raw site entry from @riboseinc/wire/sites to { id, name, url, repo? }.
// Derives url from site.url or the origin of site.newsml if site.url is absent.
// Returns null if the entry lacks an id or a valid http/https URL.
export function normalizeAuditSite(site) {
  if (!site || typeof site !== 'object') return null
  const id = typeof site.id === 'string' ? site.id.trim() : ''
  if (!id) return null

  const directUrl = parseHttpUrl(site.url)
  const newsmlUrl = directUrl ? null : parseHttpUrl(site.newsml)
  const url = directUrl
    ? directUrl.trimmed.replace(/\/+$/, '')
    : newsmlUrl
      ? newsmlUrl.parsed.origin
      : null

  if (!url) return null

  const name = typeof site.name === 'string' && site.name.trim() ? site.name.trim() : id
  const repo = typeof site.repo === 'string' && site.repo.trim() ? site.repo.trim() : undefined
  const type = typeof site.type === 'string' && site.type.trim() ? site.type.trim() : undefined

  return {
    id,
    name,
    url,
    ...(repo ? { repo } : {}),
    ...(type ? { type } : {}),
  }
}

export function loadAuditSites() {
  const sitesPath = require.resolve('@riboseinc/wire/sites')
  const raw = readFileSync(sitesPath, 'utf8')
  const parsed = parseYaml(raw)
  const rawSites = Array.isArray(parsed?.sites) ? parsed.sites : []
  return rawSites.map(normalizeAuditSite).filter(Boolean)
}

// Resolves an optional comma-separated --only filter (matching id or name).
export function selectAuditSites(sites, only) {
  if (!only || typeof only !== 'string' || !only.trim()) return sites
  const wanted = only
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (wanted.length === 0) return sites

  const matches = (site, name) => site.id === name || site.name === name
  const unknown = wanted.filter((n) => !sites.some((s) => matches(s, n)))
  if (unknown.length > 0) {
    throw new Error(`unknown site name(s): ${unknown.join(', ')}`)
  }
  return sites.filter((s) => wanted.some((n) => matches(s, n)))
}

function normalizeCheckItem(item) {
  if (!item || typeof item !== 'object') {
    return { name: 'unknown', ok: false, message: String(item ?? 'failed') }
  }
  const name = String(item.name ?? item.id ?? item.check ?? item.label ?? 'unnamed check')
  const ok =
    typeof item.ok === 'boolean'
      ? item.ok
      : typeof item.passed === 'boolean'
        ? item.passed
        : item.status === 'pass' || item.status === 'passed'
  const message = item.message ?? item.reason ?? item.detail ?? item.error ?? undefined
  const url = typeof item.url === 'string' ? item.url : undefined
  const details = Array.isArray(item.details)
    ? item.details.map((d) => String(d)).filter(Boolean)
    : undefined
  return {
    name,
    ok,
    ...(message ? { message: String(message) } : {}),
    ...(url ? { url } : {}),
    ...(details && details.length > 0 ? { details } : {}),
  }
}

// Parses the result of running site-conformance-check.mjs for a single site.
export function parseCheckerResult(site, { exitCode, stdout = '', stderr = '', error = null }) {
  const base = {
    id: site.id,
    name: site.name,
    url: site.url,
    ...(site.repo ? { repo: site.repo } : {}),
    exitCode: typeof exitCode === 'number' ? exitCode : null,
  }

  if (exitCode !== 0 && exitCode !== 1) {
    const errMsg =
      (stderr && stderr.trim().split('\n')[0]) ||
      (error?.message && error.message.split('\n')[0]) ||
      `Checker exited with code ${exitCode ?? 'unknown'}`
    return {
      ...base,
      status: 'errored',
      passed: 0,
      failed: 0,
      summary: errMsg,
      checks: [],
      error: errMsg,
    }
  }

  let parsed
  try {
    parsed = JSON.parse(stdout)
  } catch {
    const errMsg = 'Invalid JSON output from checker'
    return {
      ...base,
      status: 'errored',
      passed: 0,
      failed: 0,
      summary: errMsg,
      checks: [],
      error: errMsg,
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    const errMsg = 'Unexpected JSON structure from checker'
    return {
      ...base,
      status: 'errored',
      passed: 0,
      failed: 0,
      summary: errMsg,
      checks: [],
      error: errMsg,
    }
  }

  const rawChecks = Array.isArray(parsed.checks)
    ? parsed.checks
    : Array.isArray(parsed.results)
      ? parsed.results
      : Array.isArray(parsed.failures)
        ? parsed.failures.map((f) => ({ ...f, ok: false }))
        : []

  const checks = rawChecks.map(normalizeCheckItem)

  const passed =
    typeof parsed.summary?.passed === 'number'
      ? parsed.summary.passed
      : typeof parsed.passed === 'number'
        ? parsed.passed
        : checks.filter((c) => c.ok).length

  const failed =
    typeof parsed.summary?.failed === 'number'
      ? parsed.summary.failed
      : typeof parsed.failed === 'number'
        ? parsed.failed
        : checks.filter((c) => !c.ok).length

  const isPass = exitCode === 0 && failed === 0 && parsed.ok !== false
  const status = isPass ? 'passed' : 'failed'

  const summary =
    typeof parsed.summary === 'string' && parsed.summary.trim()
      ? parsed.summary.trim()
      : status === 'passed'
        ? `${passed}/${passed + failed} checks passed`
        : `${failed} failed, ${passed} passed`

  return {
    ...base,
    status,
    passed,
    failed,
    summary,
    checks,
    report: parsed,
  }
}

export function summarizeAudit(results) {
  let passed = 0
  let failed = 0
  let errored = 0

  for (const r of results) {
    const status = r.status ?? (r.error ? 'errored' : r.ok ? 'passed' : 'failed')
    if (status === 'passed') passed++
    else if (status === 'errored') errored++
    else failed++
  }

  return {
    total: results.length,
    passed,
    failed,
    errored,
    ok: failed === 0 && errored === 0,
  }
}

function escapeCell(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ')
}

export function formatMarkdownReport(results, { generatedAt } = {}) {
  const summary = summarizeAudit(results)
  const timestamp = generatedAt ?? new Date().toISOString()
  const lines = [
    '# Network URL Conformance Audit',
    '',
    `- **Generated:** ${timestamp}`,
    `- **Status:** ${summary.ok ? 'PASS' : 'FAIL'}`,
    `- **Total:** ${summary.total} | **Passed:** ${summary.passed} | **Failed:** ${summary.failed} | **Errored:** ${summary.errored}`,
    '',
    '| Site | URL | Status | Passed | Failed | Summary |',
    '| --- | --- | --- | ---: | ---: | --- |',
  ]

  for (const r of results) {
    const siteLabel = r.name && r.name !== r.id ? `${r.name} (\`${r.id}\`)` : `\`${r.id}\``
    const statusLabel = r.status === 'passed' ? 'PASS' : r.status === 'errored' ? 'ERROR' : 'FAIL'
    lines.push(
      `| ${escapeCell(siteLabel)} | ${escapeCell(r.url)} | ${statusLabel} | ${r.passed ?? 0} | ${r.failed ?? 0} | ${escapeCell(r.summary)} |`,
    )
  }

  const failingSites = results.filter((r) => r.status === 'failed' || r.status === 'errored')
  lines.push('', '## Failed Sites', '')

  if (failingSites.length === 0) {
    lines.push('All sites passed conformance checks.')
  } else {
    for (const r of failingSites) {
      lines.push(`### ${r.name || r.id} (\`${r.id}\`)`, '')
      lines.push(`- **URL:** ${r.url}`)
      lines.push(`- **Status:** ${r.status}`)
      if (r.error) {
        lines.push(`- **Error:** ${r.error}`)
      }
      const failedChecks = (r.checks ?? []).filter((c) => !c.ok)
      if (failedChecks.length > 0) {
        lines.push('- **Failing checks:**')
        for (const c of failedChecks) {
          const urlPart = c.url ? ` (${c.url})` : ''
          const msgPart = c.message ? `: ${c.message}` : ''
          lines.push(`  - \`${c.name}\`${urlPart}${msgPart}`)
          if (Array.isArray(c.details) && c.details.length > 0) {
            for (const detail of c.details) {
              lines.push(`    - ${detail}`)
            }
          }
        }
      }
      lines.push('')
    }
  }

  return lines.join('\n').trimEnd() + '\n'
}

export function buildIssuePayload(siteResult) {
  const siteName = siteResult.name || siteResult.id
  const title = `URL conformance audit failed for ${siteName} (${siteResult.id})`
  const failedChecks = (siteResult.checks ?? []).filter((c) => !c.ok)

  const lines = [
    `The network-wide URL conformance audit (tracked in riboseinc/www.ribose.com#241) reported a \`${siteResult.status}\` result for **${siteName}** (\`${siteResult.id}\`).`,
    '',
    `- **Site URL:** ${siteResult.url}`,
    ...(siteResult.repo ? [`- **Repository:** ${siteResult.repo}`] : []),
    `- **Summary:** ${siteResult.summary || siteResult.status}`,
  ]

  if (siteResult.error) {
    lines.push(`- **Error:** ${siteResult.error}`)
  }

  if (failedChecks.length > 0) {
    lines.push('', '### Failing Checks', '')
    for (const c of failedChecks) {
      const urlPart = c.url ? ` (${c.url})` : ''
      const msgPart = c.message ? `: ${c.message}` : ''
      lines.push(`- \`${c.name}\`${urlPart}${msgPart}`)
      if (Array.isArray(c.details) && c.details.length > 0) {
        for (const detail of c.details) {
          lines.push(`  - ${detail}`)
        }
      }
    }
  }

  lines.push(
    '',
    '### Reproduce',
    '',
    '```sh',
    `node scripts/network-conformance-audit.mjs --only ${siteResult.id}`,
    '```',
  )

  return {
    title,
    body: lines.join('\n') + '\n',
  }
}
