#!/usr/bin/env node
// Version-check half of the stack alignment sweep (issue #217): verifies that
// every property site declares the uniform core versions (see
// property-stack.mjs). Reads package.json straight from GitHub — no clones.
// Exits non-zero if any site drifts, so it is CI-runnable as the permanent
// drift gate alongside Renovate.
//
// usage: node scripts/stack-versions-check.mjs [--only name[,name…]]
// needs: gh CLI, authenticated to the property orgs
import { parseArgs } from 'node:util'
import { TARGETS, selectSites, readRemotePkg, coreDrift } from './property-stack.mjs'

const { values } = parseArgs({
  options: { only: { type: 'string' } },
})

let sites
try {
  sites = selectSites(values.only)
} catch (err) {
  console.error(err.message)
  process.exit(2)
}

console.log(`core targets: ${Object.entries(TARGETS).map(([k, v]) => `${k} ${v}`).join(', ')}\n`)

let drifted = 0
for (const site of sites) {
  let line
  try {
    const drift = coreDrift(readRemotePkg(site.repo, site.pkgPath))
    if (drift.length === 0) {
      line = `ok     ${site.name} (${site.repo})`
    } else {
      drifted++
      line = `DRIFT  ${site.name} (${site.repo}): ${drift
        .map((d) => `${d.name} ${d.current} -> ${d.target}`)
        .join(', ')}`
    }
  } catch (err) {
    drifted++
    line = `ERROR  ${site.name} (${site.repo}): ${err.message.split('\n')[0]}`
  }
  console.log(line)
  if (site.note) console.log(`       note: ${site.note}`)
}

console.log(`\n${sites.length - drifted}/${sites.length} sites at uniform core versions`)
process.exit(drifted > 0 ? 1 : 0)
