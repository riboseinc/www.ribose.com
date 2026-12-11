// Shared helpers for the NewsML-G2 feeds acceptance gate (issue #211).
// Loads the wire sites registry from @riboseinc/wire/sites (same source
// as src/lib/sources/spokeSource.ts) and provides pure helpers for selecting
// checkable sites and counting <newsItem elements.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { parse as parseYaml } from 'yaml'

const require = createRequire(import.meta.url)

export function loadWireSites() {
  const sitesPath = require.resolve('@riboseinc/wire/sites')
  const raw = readFileSync(sitesPath, 'utf8')
  const parsed = parseYaml(raw)
  return Array.isArray(parsed?.sites) ? parsed.sites : []
}

export function isCheckableSite(site) {
  return Boolean(site && typeof site.newsml === 'string' && site.newsml.trim().length > 0)
}

// Resolves an optional comma-separated --only filter to checkable site entries.
export function selectSites(sites, only) {
  const checkable = sites.filter(isCheckableSite)
  if (!only) return checkable
  const wanted = only
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const matches = (site, name) => site.id === name || site.name === name
  const unknown = wanted.filter((n) => !checkable.some((s) => matches(s, n)))
  if (unknown.length > 0) throw new Error(`unknown site name(s): ${unknown.join(', ')}`)
  return checkable.filter((s) => wanted.some((n) => matches(s, n)))
}

// Counts NewsML-G2 <newsItem> elements in a feed body.
export function countNewsItems(xml) {
  if (typeof xml !== 'string' || xml.length === 0) return 0
  const matches = xml.match(/<newsItem\b/g)
  return matches ? matches.length : 0
}

// Evaluates a fetched feed response against the acceptance criteria:
// HTTP 200 and at least one <newsItem> element.
export function evaluateFeed({ status, body }) {
  if (status !== 200) {
    return { ok: false, count: 0, reason: `HTTP ${status}` }
  }
  const count = countNewsItems(body)
  if (count < 1) {
    return { ok: false, count: 0, reason: '0 items' }
  }
  return { ok: true, count, reason: null }
}
