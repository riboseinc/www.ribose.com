// Security headers / CSP e2e: serve dist/ with the Cloudflare Pages
// public/_headers rules applied the way Pages does, then drive the built site
// in Chromium and assert the policy does not break pages, Pagefind search
// (WebAssembly), the Vue island or the theme toggle.
//
// Usage: npm run build && node e2e/headers.mjs
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const dist = join(root, 'dist')
const headersFile = join(root, 'public', '_headers')

// ---------------------------------------------------------------------------
// _headers parser + matching (Cloudflare Pages syntax subset: `*` wildcard,
// all matching rules apply, later rules override the same header name).
// ---------------------------------------------------------------------------

function parseHeadersFile(text) {
  const rules = []
  let current = null
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue
    if (/^\s/.test(raw)) {
      if (!current) continue
      const idx = raw.indexOf(':')
      if (idx === -1) continue
      current.headers.push([raw.slice(0, idx).trim(), raw.slice(idx + 1).trim()])
    } else {
      current = { pattern: raw.trim(), headers: [] }
      rules.push(current)
    }
  }
  return rules
}

const rules = parseHeadersFile(readFileSync(headersFile, 'utf8'))
const patternRegex = (pattern) =>
  new RegExp('^' + pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$')

function headersFor(pathname) {
  const out = new Map()
  for (const rule of rules) {
    if (!patternRegex(rule.pattern).test(pathname)) continue
    for (const [name, value] of rule.headers) out.set(name.toLowerCase(), [name, value])
  }
  return [...out.values()]
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.asc': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
}

function resolveFile(urlPath) {
  let decoded
  try {
    decoded = decodeURIComponent(urlPath)
  } catch {
    return null
  }
  const rel = decoded.replace(/^\/+/, '')
  const candidates =
    rel === ''
      ? ['index.html']
      : decoded.endsWith('/')
        ? [`${rel}index.html`]
        : [rel, `${rel}.html`, `${rel}/index.html`]
  for (const candidate of candidates) {
    const full = resolve(dist, candidate)
    if (full !== dist && !full.startsWith(dist + sep)) continue
    if (existsSync(full) && statSync(full).isFile()) return full
  }
  return null
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1')
  const headers = headersFor(url.pathname)
  const file = resolveFile(url.pathname)
  for (const [name, value] of headers) res.setHeader(name, value)
  if (!file) {
    res.statusCode = 404
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    res.end(readFileSync(join(dist, '404.html')))
    return
  }
  res.statusCode = 200
  res.setHeader('Content-Type', MIME[file.slice(file.lastIndexOf('.'))] ?? 'application/octet-stream')
  res.end(readFileSync(file))
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const BASE = `http://127.0.0.1:${server.address().port}`

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

let failures = 0
const check = (ok, label, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures++
}

async function fetchText(path) {
  const res = await fetch(BASE + path)
  return { res, text: await res.text() }
}

// 1. Response headers from the _headers file + per-page meta CSP
{
  const res = await fetch(BASE + '/')
  const csp = res.headers.get('content-security-policy') ?? ''
  check(res.status === 200, 'GET / is 200')
  // Issue #296: the header keeps frame-ancestors (ignored in meta CSP) and
  // the non-hashed directives. script-src/style-src live in Astro's per-page
  // meta CSP below, because multiple CSPs intersect and a header
  // default-src/script-src without the page's hashes would block the hashed
  // inline scripts.
  for (const directive of [
    "img-src 'self' data: https:",
    "font-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    'upgrade-insecure-requests',
  ]) {
    check(csp.includes(directive), `header CSP has ${directive}`)
  }
  check(!/\b(?:default|script)-src\b/.test(csp), 'header CSP leaves script-src/default-src to the meta CSP', csp)
  check(!csp.includes("'unsafe-inline'"), 'header CSP has no unsafe-inline', csp)
  check(res.headers.get('x-frame-options') === 'DENY', 'X-Frame-Options: DENY')
  check(res.headers.get('x-content-type-options') === 'nosniff', 'X-Content-Type-Options: nosniff')
  check(
    res.headers.get('referrer-policy') === 'strict-origin-when-cross-origin',
    'Referrer-Policy: strict-origin-when-cross-origin',
  )
  check(
    res.headers.get('permissions-policy') === 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Permissions-Policy denies camera/microphone/geolocation/payment/usb',
  )
  check(
    res.headers.get('strict-transport-security') === 'max-age=31536000',
    'Strict-Transport-Security: max-age=31536000 (no includeSubDomains/preload)',
  )
  check(res.headers.get('cross-origin-opener-policy') === 'same-origin', 'COOP: same-origin')

  const home = await res.text()
  const metaCsp = home.match(/<meta http-equiv="content-security-policy" content="([^"]*)"/)?.[1] ?? ''
  check(Boolean(metaCsp), 'home carries a content-security-policy meta tag')
  for (const directive of [
    "default-src 'self'",
    "img-src 'self' data: https:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    'upgrade-insecure-requests',
  ]) {
    check(metaCsp.includes(directive), `meta CSP has ${directive}`)
  }
  const directiveValue = (name) => metaCsp.match(new RegExp(`(?:^|;)\\s*${name}\\s+([^;]*)`))?.[1] ?? ''
  const scriptSrc = directiveValue('script-src')
  check(scriptSrc.includes("'self'"), 'meta script-src allows same-origin scripts', scriptSrc)
  check(scriptSrc.includes("'wasm-unsafe-eval'"), 'meta script-src allows wasm-unsafe-eval for Pagefind', scriptSrc)
  check(/'sha256-[A-Za-z0-9+/=]+'/.test(scriptSrc), 'meta script-src carries SHA-256 hashes', scriptSrc)
  check(!scriptSrc.includes("'unsafe-inline'"), 'meta script-src has no unsafe-inline', scriptSrc)
  check(!scriptSrc.includes("'unsafe-eval'"), 'meta script-src has no unsafe-eval', scriptSrc)
  const styleSrc = directiveValue('style-src')
  check(styleSrc.includes("'self'"), 'meta style-src allows same-origin stylesheets', styleSrc)
  check(
    styleSrc.includes("'unsafe-inline'"),
    'meta style-src keeps the documented inline-style exception (style attributes + ClientRouter transition styles)',
    styleSrc,
  )

  const asset = home.match(/\/_astro\/[^"']+\.(?:js|css)/)?.[0]
  check(Boolean(asset), 'home references a hashed /_astro asset', asset ?? '')
  if (asset) {
    const assetRes = await fetch(BASE + asset)
    const cache = assetRes.headers.get('cache-control') ?? ''
    check(
      cache === 'public, max-age=31536000, immutable',
      '/_astro/* Cache-Control is public, max-age=31536000, immutable',
      cache,
    )
    check(
      (assetRes.headers.get('content-security-policy') ?? '').includes("frame-ancestors 'none'"),
      '/_astro/* also carries the site CSP',
    )
  }
}

// 2. Browser checks
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await context.newPage()

const cspViolations = []
const pageErrors = []
const allConsoleErrors = []
page.on('console', (msg) => {
  const text = msg.text()
  if (msg.type() === 'error') {
    allConsoleErrors.push(text)
    if (/content security policy|refused to/i.test(text)) cspViolations.push(text)
  } else if (/content security policy|refused to/i.test(text)) {
    cspViolations.push(text)
  }
})
page.on('pageerror', (err) => pageErrors.push(err.message))
page.on('requestfailed', (req) => {
  const reason = req.failure()?.errorText ?? ''
  if (/csp|blocked/i.test(reason)) cspViolations.push(`requestfailed ${req.url()} (${reason})`)
})

// Home: load, theme toggle, client-side navigation (ClientRouter)
{
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  const title = await page.title()
  check(/Ribose/.test(title), 'home renders', title)

  const before = await page.evaluate(() => document.documentElement.classList.contains('dark'))
  await page.click('#theme-toggle')
  await page.waitForTimeout(250)
  const after = await page.evaluate(() => document.documentElement.classList.contains('dark'))
  check(before !== after, 'theme toggle switches dark mode')
  check(
    await page.evaluate(() => localStorage.getItem('theme') !== null),
    'theme choice persisted to localStorage',
  )
  await page.click('#theme-toggle')
  await page.waitForTimeout(250)
  const restored = await page.evaluate(() => document.documentElement.classList.contains('dark'))
  check(restored === before, 'theme toggle restores the previous theme')

  // ClientRouter keeps the window alive across transitions; a full reload
  // would wipe this marker.
  await page.evaluate(() => {
    window.__e2eMarker = 'kept'
  })
  await page.click('nav[aria-label="Primary"] a[href="/news"]')
  await page.waitForURL('**/news', { timeout: 10000 })
  await page.waitForTimeout(300)
  const kept = await page.evaluate(() => window.__e2eMarker)
  check(kept === 'kept', 'ClientRouter navigates home -> /news without a full reload')
  check((await page.locator('h1').count()) > 0, '/news rendered after transition')
}

// /news list
{
  await page.goto(BASE + '/news', { waitUntil: 'networkidle' })
  const cards = await page.locator('#news-grid a').count()
  check(cards > 0, '/news renders article cards', `${cards} cards`)
}

// /technologies: Vue island hydrates and filters
{
  await page.goto(BASE + '/technologies', { waitUntil: 'networkidle' })
  const status = page.locator('[role="status"]').first()
  await status.waitFor({ timeout: 10000 })
  const before = (await status.textContent())?.trim() ?? ''
  await page.fill('#tech-search', 'rnp')
  await page.waitForTimeout(300)
  const after = (await status.textContent())?.trim() ?? ''
  check(before !== after && / of /.test(after), 'Vue island hydrates and filters', `${before} -> ${after}`)
}

// Article with external images (img-src https:)
{
  await page.goto(BASE + '/news/2026-03-13-lutaml-unified-design-and-logo', {
    waitUntil: 'networkidle',
  })
  const articleTitle = await page.locator('h1').first().textContent()
  check(Boolean(articleTitle?.trim()), 'external-image article renders', (articleTitle ?? '').trim())
  const external = await page.evaluate(() => {
    const imgs = [...document.querySelectorAll('img')].filter((img) =>
      img.currentSrc.startsWith('https://'),
    )
    return { count: imgs.length, loaded: imgs.filter((img) => img.naturalWidth > 0).length }
  })
  check(external.count > 0, 'article references external images', JSON.stringify(external))
  check(
    external.loaded === external.count,
    'external article images are allowed by img-src',
    `${external.loaded}/${external.count} loaded`,
  )
}

// Search palette: Pagefind + WebAssembly under the CSP
{
  await page.click('[data-search-toggle]')
  await page.waitForSelector('#search-palette[open]', { timeout: 5000 })
  await page.fill('#sp-input', 'metanorma')
  await page.waitForFunction(
    () => {
      const box = document.getElementById('sp-results')
      if (!box || box.textContent?.includes('Quick links')) return false
      return box.querySelectorAll('a.sp-row').length > 0
    },
    null,
    { timeout: 10000 },
  )
  const rows = await page.locator('#sp-results a.sp-row').count()
  check(rows > 0, 'search palette returns Pagefind results under CSP', `${rows} results`)
  await page.keyboard.press('Escape')
}

// /search page shares the Pagefind runtime
{
  await page.goto(BASE + '/search', { waitUntil: 'networkidle' })
  await page.fill('#page-search-input', 'security')
  await page.waitForFunction(
    () => document.querySelectorAll('#page-search-results a.sp-row').length > 0,
    null,
    { timeout: 10000 },
  )
  const rows = await page.locator('#page-search-results a.sp-row').count()
  check(rows > 0, '/search returns Pagefind results under CSP', `${rows} results`)
}

// /security: links to security.txt and the CSAF distributor
{
  await page.goto(BASE + '/security', { waitUntil: 'networkidle' })
  check(
    (await page.locator('a[href="/.well-known/security.txt"]').count()) > 0,
    '/security links to /.well-known/security.txt',
  )
  check(
    (await page.locator('a[href="/.well-known/csaf/provider-metadata.json"]').count()) > 0,
    '/security links to the CSAF provider metadata',
  )
}

// Advisory pages: CSAF document + CVE JSON links
{
  await page.goto(BASE + '/security/advisories/ra-2023-04-11', { waitUntil: 'networkidle' })
  check(
    (await page.locator('a[href="/.well-known/csaf/2023/ra-2023-04-11.json"]').count()) > 0,
    'advisory page links to its CSAF document',
  )
  check(
    (await page.locator('a[href="/cves/CVE-2023-29479.json"]').count()) > 0 &&
      (await page.locator('a[href="/cves/CVE-2023-29480.json"]').count()) > 0,
    'advisory page links to both CVE JSON records',
  )
  check(
    (await page.locator('a[href="/cves/CVE-2021-33589.json"]').count()) === 0,
    'RA-2023-04-11 does not inherit the stale frontmatter CVE link',
  )

  await page.goto(BASE + '/security/advisories/ra-2026-12-26', { waitUntil: 'networkidle' })
  check(
    (await page.locator('a[href="/.well-known/csaf/2026/ra-2026-12-26.json"]').count()) > 0,
    'GHSA-only advisory page links to its CSAF document',
  )
}

// 3. Machine-readable surfaces resolve (and agree with each other)
{
  const sec = await fetchText('/.well-known/security.txt')
  check(sec.res.status === 200, 'security.txt is served')
  const fields = {}
  for (const line of sec.text.split(/\r?\n/)) {
    const match = line.match(/^([A-Za-z-]+):\s*(.+)$/)
    if (match) (fields[match[1]] ??= []).push(match[2])
  }
  check(
    fields.Contact?.some((value) => value === 'mailto:security.reports@ribose.com'),
    'security.txt Contact mailto',
  )
  check(
    fields.Contact?.some((value) => value === 'https://www.ribose.com/security'),
    'security.txt Contact web',
  )
  check(fields.Policy?.[0] === 'https://www.ribose.com/security', 'security.txt Policy')
  check(
    fields.Canonical?.[0] === 'https://www.ribose.com/.well-known/security.txt',
    'security.txt Canonical',
  )
  check(
    fields.CSAF?.[0] === 'https://www.ribose.com/.well-known/csaf/provider-metadata.json',
    'security.txt CSAF field points at provider metadata',
  )
  const expires = Date.parse(fields.Expires?.[0] ?? '')
  check(Number.isFinite(expires) && expires > Date.now(), 'security.txt Expires is in the future', fields.Expires?.[0] ?? '')
  const enc = fields.Encryption?.[0] ?? ''
  check(
    /^https:\/\/www\.ribose\.com\/openpgp\/[0-9A-F]+-[0-9A-F]+\.asc$/.test(enc),
    'security.txt Encryption points at an OpenPGP key',
    enc,
  )
  check(
    (await fetchText('/openpgp/' + enc.split('/').pop())).res.status === 200,
    'Encryption key is served',
  )

  const meta = await fetchText('/.well-known/csaf/provider-metadata.json')
  check(meta.res.status === 200, 'provider-metadata.json is served')
  const metaJson = JSON.parse(meta.text)
  check(metaJson.role === 'csaf_provider', 'provider metadata role', metaJson.role)
  check(metaJson.metadata_version === '2.0', 'provider metadata_version 2.0')
  check(metaJson.canonical_url === 'https://www.ribose.com/.well-known/csaf/provider-metadata.json', 'provider canonical_url')
  check(
    metaJson.distributions.some((d) => d.directory_url === 'https://www.ribose.com/.well-known/csaf/'),
    'provider lists the directory distribution',
  )
  const feedUrl = metaJson.distributions.find((d) => d.rolie)?.rolie?.feeds?.[0]?.url
  const feed = await fetchText('/.well-known/csaf/' + feedUrl.split('/').pop())
  check(feed.res.status === 200, 'ROLIE feed is served', feedUrl)
  const feedJson = JSON.parse(feed.text)
  check(Array.isArray(feedJson.feed?.entry) && feedJson.feed.entry.length === 4, 'ROLIE feed lists 4 advisories')

  const index = await fetchText('/.well-known/csaf/index.txt')
  const paths = index.text.trim().split('\n')
  check(paths.length === 4, 'index.txt lists 4 CSAF documents')
  for (const rel of paths) {
    const { res, text } = await fetchText('/.well-known/csaf/' + rel)
    check(res.status === 200, `CSAF document ${rel} is served`)
    const doc = JSON.parse(text)
    check(
      doc.document?.csaf_version === '2.0' &&
        doc.document?.category === 'csaf_security_advisory' &&
        doc.document?.tracking?.id &&
        Array.isArray(doc.vulnerabilities) &&
        doc.vulnerabilities.length > 0,
      `${rel} is a CSAF 2.0 security advisory`,
      doc.document?.tracking?.id,
    )
  }
  const changes = await fetchText('/.well-known/csaf/changes.csv')
  check(
    changes.text.trim().split('\n').length === 4 && changes.text.includes('2026/ra-2026-12-26.json'),
    'changes.csv lists all advisories',
  )
  const dirIndex = await fetchText('/.well-known/csaf/')
  check(dirIndex.res.status === 200 && dirIndex.text.includes('provider-metadata.json'), 'CSAF directory index page is served')
  const y2026 = await fetchText('/.well-known/csaf/2026/')
  check(y2026.res.status === 200 && y2026.text.includes('ra-2026-12-26.json'), 'CSAF year directory index page is served')

  for (const cve of ['CVE-2021-33589', 'CVE-2023-29479', 'CVE-2023-29480', 'CVE-2025-13470']) {
    const { res, text } = await fetchText(`/cves/${cve}.json`)
    check(res.status === 200 && JSON.parse(text).cveMetadata?.cveId === cve, `CVE JSON record ${cve} is served`)
  }
}

// 4. No CSP violations or uncaught page errors anywhere
check(cspViolations.length === 0, 'no CSP violations across all pages', cspViolations.slice(0, 5).join(' | '))
check(pageErrors.length === 0, 'no uncaught page errors across all pages', pageErrors.slice(0, 5).join(' | '))
const nonNetworkConsole = allConsoleErrors.filter((t) => !/Failed to load resource/i.test(t))
check(nonNetworkConsole.length === 0, 'no unexpected console errors', nonNetworkConsole.slice(0, 5).join(' | '))

await browser.close()
server.close()
console.log(failures ? `\n${failures} check(s) failed` : '\nAll header/CSP checks passed')
process.exit(failures ? 1 : 0)
