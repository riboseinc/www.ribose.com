#!/usr/bin/env node
// a11y-audit.mjs — automated accessibility audit for the built hub site.
//
// Serves dist/ from a small local static server and runs axe-core through
// Playwright Chromium across the key templates in light and dark themes.
// Rules are the WCAG 2.2 A/AA set; the audit exits non-zero when any serious
// or critical violation is found. Run `npm run build` first.
//
// Usage:
//   node scripts/a11y-audit.mjs [--dist <dir>]
//   npm run audit:a11y

import { createServer } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'

const args = process.argv.slice(2)
if (args.includes('-h') || args.includes('--help')) {
  console.log('Usage: node scripts/a11y-audit.mjs [--dist <dir>]')
  process.exit(0)
}
const distArg = args.includes('--dist') ? args[args.indexOf('--dist') + 1] : 'dist'
const DIST = resolve(distArg)

if (!existsSync(DIST) || !statSync(DIST).isDirectory()) {
  console.error(`a11y-audit: built site not found at ${DIST} — run "npm run build" first.`)
  process.exit(2)
}

const PAGES = [
  { path: '/', label: 'home' },
  { path: '/news/', label: 'news index' },
  { path: '/news/2026-12-29-expressir-introducing-expressir', label: 'article' },
  { path: '/news/zh-hant/', label: 'news zh-hant' },
  { path: '/technologies/', label: 'technologies' },
  { path: '/technologies/metanorma', label: 'suite page' },
  { path: '/platforms/', label: 'platforms' },
  { path: '/customers/', label: 'customers' },
  { path: '/community/', label: 'community' },
  { path: '/company/', label: 'company' },
  { path: '/people/', label: 'people' },
  { path: '/security/', label: 'security' },
  { path: '/security/advisories/ra-2026-12-26', label: 'advisory' },
  { path: '/for/developers', label: 'audience' },
  { path: '/press/', label: 'press' },
  { path: '/accessibility', label: 'accessibility' },
  { path: '/work/', label: 'case studies' },
  { path: '/work/geolexica', label: 'case study page' },
  { path: '/404.html', label: '404' },
]
const THEMES = ['light', 'dark']
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
  '.pdf': 'application/pdf',
}

const resolveFile = (urlPath) => {
  let rel
  try {
    rel = decodeURIComponent(urlPath.split('?')[0].split('#')[0])
  } catch {
    return null
  }
  if (!rel.startsWith('/')) return null
  let candidate = join(DIST, normalize(rel))
  if (candidate !== DIST && !candidate.startsWith(DIST + sep)) return null
  if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  if (rel.endsWith('/')) candidate = join(candidate, 'index.html')
  else candidate = `${candidate}.html`
  if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  const index = join(DIST, normalize(rel), 'index.html')
  if (index.startsWith(DIST + sep) && existsSync(index) && statSync(index).isFile()) return index
  return null
}

const notFound = join(DIST, '404.html')
const server = createServer((req, res) => {
  const file = resolveFile(req.url ?? '/')
  if (!file) {
    if (existsSync(notFound)) {
      res.writeHead(404, { 'Content-Type': MIME['.html'] })
      createReadStream(notFound).pipe(res)
    } else {
      res.writeHead(404, { 'Content-Type': MIME['.txt'] })
      res.end('Not found')
    }
    return
  }
  const type = MIME[extname(file).toLowerCase()] ?? 'application/octet-stream'
  res.writeHead(200, { 'Content-Type': type })
  createReadStream(file).pipe(res)
})

await new Promise((done) => server.listen(0, '127.0.0.1', done))
const { port } = server.address()
const base = `http://127.0.0.1:${port}`
console.log(`a11y-audit: serving ${DIST} at ${base}`)

const browser = await chromium.launch()
const contexts = {}
for (const theme of THEMES) {
  contexts[theme] = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    colorScheme: theme,
    reducedMotion: 'reduce',
  })
  await contexts[theme].addInitScript((value) => {
    try { localStorage.setItem('theme', value) } catch {}
  }, theme)
}

let scans = 0
let blockingScans = 0
let blockingViolations = 0
let loadFailures = 0

for (const { path, label } of PAGES) {
  for (const theme of THEMES) {
    const page = await contexts[theme].newPage()
    scans++
    const url = base + path
    let response
    try {
      response = await page.goto(url, { waitUntil: 'load', timeout: 45_000 })
    } catch (error) {
      loadFailures++
      console.log(`FAIL ${path} [${theme}] — load error: ${error.message}`)
      await page.close()
      continue
    }
    if (response && response.status() >= 400 && path !== '/404.html') {
      loadFailures++
      console.log(`FAIL ${path} [${theme}] — HTTP ${response.status()} (missing page in dist?)`)
      await page.close()
      continue
    }
    const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'))
    if (isDark !== (theme === 'dark')) {
      loadFailures++
      console.log(`FAIL ${path} [${theme}] — theme did not apply (dark=${isDark})`)
      await page.close()
      continue
    }
    await page.evaluate(() => document.fonts?.ready)

    let results
    try {
      results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze()
    } catch (error) {
      loadFailures++
      console.log(`FAIL ${path} [${theme}] — axe error: ${error.message}`)
      await page.close()
      continue
    }

    const blocking = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    const advisory = results.violations.filter((v) => v.impact !== 'serious' && v.impact !== 'critical')
    blockingViolations += blocking.length
    if (blocking.length > 0) blockingScans++
    const advisoryNote = advisory.length > 0
      ? `, ${advisory.length} non-blocking (${advisory.map((v) => `${v.id}:${v.impact ?? 'unknown'}`).join(', ')})`
      : ''
    console.log(`${blocking.length === 0 ? 'PASS' : 'FAIL'} ${path} [${theme}] (${label}) — ${blocking.length} serious/critical${advisoryNote}`)

    for (const v of blocking) {
      console.log(`  [${v.impact}] ${v.id} — ${v.help}`)
      console.log(`    ${v.description}`)
      for (const node of v.nodes.slice(0, 10)) {
        console.log(`    - ${node.target.join(' ')}`)
        const summary = (node.failureSummary ?? '').split('\n').map((l) => l.trim()).filter(Boolean).join(' ')
        if (summary) console.log(`      ${summary}`)
      }
      if (v.nodes.length > 10) console.log(`    … and ${v.nodes.length - 10} more node(s)`)
    }
    await page.close()
  }
}

await browser.close()
await new Promise((done) => server.close(done))

console.log('')
console.log(`a11y-audit: ${scans} scans (${PAGES.length} pages × ${THEMES.length} themes), ${blockingViolations} serious/critical violation(s) across ${blockingScans} scan(s), ${loadFailures} load failure(s).`)

if (loadFailures > 0 || blockingViolations > 0) process.exit(1)
console.log('a11y-audit: clean — no serious or critical WCAG 2.2 A/AA violations.')
