#!/usr/bin/env node
// Sweep half of the stack alignment (issue #217, part 1): normalizes every
// property site's *declared* core deps to the uniform versions in
// property-stack.mjs, refreshes the lockfile, and opens one bump PR per repo.
// Sites that declare only a subset of the core four keep their shape —
// nothing is added, only aligned. Dry-run by default; --apply does the work.
//
// usage: node scripts/stack-align-sweep.mjs [--apply] [--only name[,name…]]
// needs: gh CLI with push access to the property orgs, npm, git
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import { TARGETS, selectSites, readRemotePkg } from './property-stack.mjs'

const { values } = parseArgs({
  options: { apply: { type: 'boolean' }, only: { type: 'string' } },
})

const BRANCH = 'chore/stack-alignment'
const PR_TITLE = 'chore: align core stack versions to network targets'
const ISSUE = 'https://github.com/riboseinc/www.ribose.com/issues/217'

let sites
try {
  sites = selectSites(values.only)
} catch (err) {
  console.error(err.message)
  process.exit(2)
}

function run(cmd, args, cwd) {
  return execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

// Planned edits: every declared core dep whose range differs from the target.
function plannedChanges(pkg) {
  const changes = []
  for (const section of ['dependencies', 'devDependencies']) {
    for (const [name, target] of Object.entries(TARGETS)) {
      const current = pkg[section]?.[name]
      if (current !== undefined && current !== target) changes.push({ name, section, current, target })
    }
  }
  return changes
}

function applyChanges(pkgPath, pkg, changes) {
  for (const { name, section, target } of changes) pkg[section][name] = target
  const raw = readFileSync(pkgPath, 'utf8')
  const indent = raw.match(/\n([ \t]+)"/)?.[1] ?? '  '
  writeFileSync(pkgPath, JSON.stringify(pkg, null, indent) + (raw.endsWith('\n') ? '\n' : ''))
}

function sweepSite(site) {
  const pkg = readRemotePkg(site.repo, site.pkgPath)
  const changes = plannedChanges(pkg)
  if (changes.length === 0) return 'aligned'
  const summary = changes.map((c) => `${c.name} ${c.current} -> ${c.target}`).join(', ')
  if (!values.apply) return `would bump: ${summary}`

  const dir = mkdtempSync(join(tmpdir(), 'stack-sweep-'))
  try {
    run('gh', ['repo', 'clone', site.repo, dir])
    run('git', ['checkout', '-b', BRANCH], dir)
    const relPkg = site.pkgPath ?? 'package.json'
    const pkgDir = dirname(relPkg)
    const pkgPath = join(dir, relPkg)
    applyChanges(pkgPath, pkg, changes)
    run('npm', ['install', '--package-lock-only', '--ignore-scripts'], join(dir, pkgDir))
    const staged = ['package.json', 'package-lock.json']
      .map((f) => join(pkgDir, f))
      .filter((f) => existsSync(join(dir, f)))
    run('git', ['add', ...staged], dir)
    const body = changes.map((c) => `- ${c.name} ${c.current} -> ${c.target}`).join('\n')
    run('git', ['commit', '-m', 'chore: align core stack versions', '-m', body, '-m', `Refs: ${ISSUE}`], dir)
    run('git', ['push', '-u', 'origin', BRANCH], dir)
    run(
      'gh',
      [
        'pr', 'create',
        '--repo', site.repo,
        '--title', PR_TITLE,
        '--body',
        [
          `One-time stack alignment sweep (part 1 of ${ISSUE}).`,
          '',
          'Declared core deps normalized to the network-uniform versions:',
          '',
          body,
          '',
          '`package-lock.json` refreshed via `npm install --package-lock-only`.',
          '',
          'Merge when CI builds green — Renovate (part 2) keeps this aligned from here on.',
        ].join('\n'),
      ],
      dir
    )
    rmSync(dir, { recursive: true, force: true })
    return `PR opened: ${summary}`
  } catch (err) {
    return `FAILED (${err.message.split('\n')[0]}), workdir kept at ${dir}`
  }
}

const counts = { aligned: 0, bumped: 0, failed: 0 }
for (const site of sites) {
  let result
  try {
    result = sweepSite(site)
  } catch (err) {
    result = `FAILED (${err.message.split('\n')[0]})`
  }
  const status = result === 'aligned' ? 'aligned' : result.startsWith('FAILED') ? 'failed' : 'bumped'
  counts[status]++
  console.log(`${status.padEnd(7)} ${site.name} (${site.repo})${result === 'aligned' ? '' : `: ${result}`}`)
  if (site.note) console.log(`        note: ${site.note}`)
}

console.log(
  `\n${counts.aligned} aligned, ${counts.bumped} ${values.apply ? 'PRs opened' : 'needing bumps'}, ${counts.failed} failed`
)
process.exit(counts.failed > 0 ? 1 : 0)
