#!/usr/bin/env node
// Network-wide news-quality report for the NewsML-G2 feeds in
// @riboseinc/wire/sites (riboseinc/site-guidelines, 09-news-editorial-policy.md).
// For every feed item it fetches the canonical page (status, redirect, prose
// word count) and runs the policy's quality gate: title subject, length
// floors, release rate, series throttle, canonical resolution, duplicates and
// feed hygiene. Advisory while sites are cleaned up: the report formats are
// the product; pass without --no-fail to make flagged items exit 1.
//
// usage: node scripts/news-quality-check.mjs [options]
import { writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { parseNewsMessage } from 'newsmlg2-ts'
import { loadWireSites, selectSites } from './newsml-feeds.mjs'
import {
  DEFAULT_FLOOR,
  LAUNCH_FLOOR,
  analyzeItems,
  countWords,
  extractProse,
  formatMarkdownReport,
  formatTextReport,
} from './news-quality.mjs'

const USAGE = `Usage: node scripts/news-quality-check.mjs [options]

Options:
  --only <ids>         Comma-separated site IDs or names to check
  --floor <n>          Word floor for non-launch posts (default: ${DEFAULT_FLOOR}; use ${'500'} during cleanup)
  --launch-floor <n>   Word floor for launch posts (default: ${LAUNCH_FLOOR})
  --concurrency <n>    Max concurrent requests (default: 8)
  --timeout <ms>       Per-request timeout in ms (default: 15000)
  --no-canonical       Skip the canonical fetch (no length or resolution checks)
  --json               Print the JSON report to stdout
  --json-out <path>    Write the JSON report to a file
  --markdown-out <p>   Write the Markdown report to a file
  --no-fail            Exit 0 even when items are flagged (warning phase)
  -h, --help           Show this help
`

function positiveInt(raw, name) {
  if (!/^\d+$/.test(String(raw))) throw new Error(`--${name} must be a positive integer, got: ${raw}`)
  const n = Number(raw)
  if (!Number.isSafeInteger(n) || n < 1) throw new Error(`--${name} must be a positive integer, got: ${raw}`)
  return n
}

let values
try {
  ;({ values } = parseArgs({
    options: {
      only: { type: 'string' },
      floor: { type: 'string', default: String(DEFAULT_FLOOR) },
      'launch-floor': { type: 'string', default: String(LAUNCH_FLOOR) },
      concurrency: { type: 'string', default: '8' },
      timeout: { type: 'string', default: '15000' },
      'no-canonical': { type: 'boolean', default: false },
      json: { type: 'boolean', default: false },
      'json-out': { type: 'string' },
      'markdown-out': { type: 'string' },
      'no-fail': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  }))
} catch (err) {
  console.error(err.message)
  process.exit(2)
}
if (values.help) {
  process.stdout.write(USAGE)
  process.exit(0)
}

let floor, launchFloor, concurrency, timeout
try {
  floor = positiveInt(values.floor, 'floor')
  launchFloor = positiveInt(values['launch-floor'], 'launch-floor')
  concurrency = positiveInt(values.concurrency, 'concurrency')
  timeout = positiveInt(values.timeout, 'timeout')
} catch (err) {
  console.error(err.message)
  process.exit(2)
}

let sites
try {
  sites = selectSites(loadWireSites(), values.only)
} catch (err) {
  console.error(err.message)
  process.exit(2)
}

async function pool(list, limit, worker) {
  let next = 0
  const runners = Array.from({ length: Math.min(limit, list.length) }, async () => {
    while (next < list.length) {
      const i = next++
      await worker(list[i], i)
    }
  })
  await Promise.all(runners)
}

function feedRecord(site, item) {
  return {
    site: site.id,
    guid: item.itemMeta?.guid ?? null,
    title: item.contentMeta?.headline ?? '',
    canonical: item.itemMeta?.canonical ?? null,
    date: item.itemMeta?.versionCreated ?? null,
    pubStatus: item.itemMeta?.pubStatus ?? null,
  }
}

const items = []
const feedErrors = []

await pool(sites, Math.min(concurrency, 6), async (site) => {
  try {
    const res = await fetch(site.newsml, { signal: AbortSignal.timeout(timeout) })
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`)
    const message = parseNewsMessage(await res.text())
    for (const item of message.items) items.push(feedRecord(site, item))
  } catch (err) {
    feedErrors.push(`${site.id} (${site.newsml}): ${err?.message?.split('\n')[0] ?? String(err)}`)
  }
})

if (!values['no-canonical']) {
  await pool(items, concurrency, async (item) => {
    if (!item.canonical) return
    try {
      const res = await fetch(item.canonical, {
        redirect: 'manual',
        signal: AbortSignal.timeout(timeout),
      })
      if (res.status >= 300 && res.status < 400) {
        item.canonicalStatus = { status: res.status, redirectedTo: res.headers.get('location') ?? null }
        return
      }
      if (res.status !== 200) {
        item.canonicalStatus = { status: res.status }
        return
      }
      item.canonicalStatus = { status: 200 }
      item.words = countWords(extractProse(await res.text()))
    } catch (err) {
      item.canonicalStatus = { status: 0, redirectedTo: undefined }
      item.canonicalError = err?.message?.split('\n')[0] ?? String(err)
    }
  })
}

const result = analyzeItems(items, { floor, launchFloor })
result.feedErrors = feedErrors

if (values['json-out']) {
  writeFileSync(values['json-out'], JSON.stringify(result, null, 2))
}
if (values['markdown-out']) {
  writeFileSync(values['markdown-out'], `${formatMarkdownReport(result)}\n`)
}
if (values.json) {
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
} else {
  console.log(formatTextReport(result))
  for (const err of feedErrors) console.log(`feed error: ${err}`)
}

const failed = result.summary.flagged > 0 || feedErrors.length > 0
process.exit(failed && !values['no-fail'] ? 1 : 0)
