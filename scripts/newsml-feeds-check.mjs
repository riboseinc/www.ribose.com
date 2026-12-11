#!/usr/bin/env node
// Acceptance gate for the NewsML-G2 feeds policy (issue #211): verifies that
// every property site with a `newsml:` URL in @riboseinc/wire/sites serves
// HTTP 200 with at least one NewsML-G2 <newsItem> element.
//
// usage: node scripts/newsml-feeds-check.mjs [--only id[,id…]]
import { parseArgs } from 'node:util'
import { loadWireSites, selectSites, evaluateFeed } from './newsml-feeds.mjs'

const { values } = parseArgs({
  options: { only: { type: 'string' } },
})

let sites
try {
  sites = selectSites(loadWireSites(), values.only)
} catch (err) {
  console.error(err.message)
  process.exit(2)
}

async function checkSite(site) {
  try {
    const res = await fetch(site.newsml, { signal: AbortSignal.timeout(15_000) })
    const body = res.status === 200 ? await res.text() : ''
    const result = evaluateFeed({ status: res.status, body })
    if (result.ok) {
      return { ok: true, line: `ok     ${site.id} (${site.newsml}): ${result.count} items` }
    }
    return { ok: false, line: `fail   ${site.id} (${site.newsml}): ${result.count} items (${result.reason})` }
  } catch (err) {
    const msg = err?.message?.split('\n')[0] ?? String(err)
    return { ok: false, line: `fail   ${site.id} (${site.newsml}): 0 items (${msg})` }
  }
}

const results = await Promise.all(sites.map(checkSite))

let failed = 0
for (const r of results) {
  if (!r.ok) failed++
  console.log(r.line)
}

console.log(`\n${sites.length - failed}/${sites.length} feeds serving NewsML-G2`)
process.exit(failed > 0 ? 1 : 0)
