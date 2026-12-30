// Pure helpers for the news-quality check (riboseinc/site-guidelines
// 09-news-editorial-policy.md). No network, no filesystem: the CLI
// (scripts/news-quality-check.mjs) feeds it records parsed from the NewsML-G2
// feeds and fetched article pages.
//
// Checks, per the policy's quality gate:
//   title-subject     version-only titles, plumbing words
//   length            launch posts >= 2,000 words, others >= 800
//                     (a transitional floor applies during cleanup)
//   release-rate      <= 2 release-related posts per rolling 7 days
//                     (release-train digests — a version span in the title,
//                     per the policy's "the digest names the span" — are
//                     retrospective and do not count toward the cadence)
//   series-throttle   <= 2 posts sharing a 3-word title prefix in 7 days
//   canonical         the feed canonical resolves 200 with no redirect
//   duplicate-title   no duplicate or near-duplicate titles within a site
//   feed-hygiene      guid, date, withdrawn state

export const DEFAULT_FLOOR = 800
export const LAUNCH_FLOOR = 2000
export const TRANSITIONAL_FLOOR = 500
export const WINDOW_DAYS = 7
export const MAX_PER_WINDOW = 2

export const CHECK_IDS = [
  'title-subject',
  'launch-length',
  'short',
  'release-rate',
  'series-throttle',
  'canonical-redirect',
  'canonical-status',
  'canonical-missing',
  'duplicate-title',
  'guid-missing',
  'date-invalid',
  'withdrawn',
]

const PLUMBING_PATTERNS = [
  { word: 'release notes', re: /\brelease[- ]notes?\b/i },
  { word: 'weekly update', re: /\bweekly update\b/i },
  { word: 'status update', re: /\bstatus update\b/i },
  { word: 'changelog', re: /\bchangelog\b/i },
  { word: "what's new", re: /\bwhat['’]?s new\b/i },
  { word: 'welcome', re: /\bwelcome\b/i },
  { word: 'goes live', re: /\bgoes live\b/i },
  { word: 'redesign', re: /\bredesign(?:ed)?\b/i },
  { word: 'blog', re: /\bblog\b/i },
  { word: 'feed', re: /\bfeed\b/i },
  { word: 'site', re: /\bsite\b/i },
]

const VERSION_LEAD = /^\s*(?:v(?:ersion)?\s*)?\d+(?:\.\d+)+(?:[\w.+-]*)?(?:\s|$|:|,)/i
const VERSION_ANY = /\bv?\d+\.\d+(?:\.\d+)?\b/
const RELEASE_WORDS = /\b(?:releas(?:e|ed|es|ing)|ships?|shipped|is now available)\b/i
// A release-train digest names the span in its title: "0.3.73–0.3.86",
// "1.0.0 to 1.0.19", "1.8.21 through 1.8.25", "1.0-1.2".
const VERSION_SPAN = /\bv?\d+\.\d+(?:\.\d+)?\s*(?:[–—-]|to|through|thru)\s*v?\d+\.\d+(?:\.\d+)?\b/i
// A launch title leads with the launch verb and names the new project or
// product right after it: "Introducing Omnizip: …", "Announcing Tebako
// v0.11.0: …". Feature introductions ("Introducing the Relaton MCP
// server", "Introducing Windows Docker containers for Metanorma") are not
// launches.
const LAUNCH_LEAD = /^\s*(?:introducing|announcing|launching)\s+/i
const ARTICLE = /^(?:the|a|an)$/i
const VERSION_TOKEN = /^v?\d+(?:\.\d+)*(?:[\w.+-]*)?$/i

// Single-pass entity decoding (same shape as the hub conformance checker: a
// second decode pass would let "&amp;lt;" become "<").
export function decodeEntities(input) {
  return String(input).replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (match, entity) => {
    switch (entity.toLowerCase()) {
      case 'amp':
        return '&'
      case 'lt':
        return '<'
      case 'gt':
        return '>'
      case 'quot':
        return '"'
      case 'apos':
        return "'"
      case 'nbsp':
        return ' '
      case 'copy':
        return '©'
      case 'hellip':
        return '…'
      case 'mdash':
        return '—'
      case 'ndash':
        return '–'
      default:
        break
    }
    try {
      const lower = entity.toLowerCase()
      if (lower.startsWith('#x')) return String.fromCodePoint(Number.parseInt(lower.slice(2), 16))
      if (lower.startsWith('#')) return String.fromCodePoint(Number.parseInt(lower.slice(1), 10))
    } catch {
      // an invalid code point leaves the entity untouched
    }
    return match
  })
}

// Lowercase, entity-decoded, punctuation collapsed: the key for duplicate and
// series comparisons so "Kotoshu 1.0.0: ..." and "kotoshu 1.0.0 — ..." match.
export function normalizeTitle(title) {
  return decodeEntities(title)
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function titleTokens(title) {
  const norm = normalizeTitle(title)
  return norm ? norm.split(' ') : []
}

export function seriesKey(title) {
  return titleTokens(title).slice(0, 3).join(' ')
}

// Title rules from the policy: no plumbing words, no version as the leading
// token. Returns the list of problems (empty = fine).
export function titleProblems(title) {
  const problems = []
  for (const { word, re } of PLUMBING_PATTERNS) {
    if (re.test(title)) problems.push(`plumbing: ${word}`)
  }
  if (VERSION_LEAD.test(title)) problems.push('version as leading token')
  return problems
}

export function isReleaseRelated(title) {
  return VERSION_ANY.test(title) || RELEASE_WORDS.test(title)
}

// A release-train digest covers many versions of a train in one post; the
// policy sanctions it ("the digest names the span in the title") and it is
// retrospective, so it does not count toward the release-rate cadence.
export function isReleaseDigest(title) {
  return VERSION_SPAN.test(String(title ?? ''))
}

// A launch post introduces a new project, product or org: the launch verb
// leads and the name that follows is a proper name (capitalised words or a
// version, e.g. "Tebako v0.11.0"; brand casing like "eikogram" is fine for
// a single word). "Introducing the …" feature articles and lowercase
// common-noun phrases are not launches.
export function isLaunchTitle(title) {
  const text = String(title ?? '').trim()
  const m = LAUNCH_LEAD.exec(text)
  if (!m) return false
  const name = text
    .slice(m[0].length)
    .split(/\s*(?::|,|—|–|\s-\s)\s*/)[0]
    .trim()
  if (!name) return false
  const words = name.split(/\s+/)
  if (ARTICLE.test(words[0])) return false
  return words.slice(1).every((w) => /^[A-Z0-9]/.test(w) || VERSION_TOKEN.test(w))
}

// Tag-block scanning by index (not regex) so the stripping is the same shape
// the hub conformance checker uses and stays clear of HTML-filter regex
// limits (CodeQL js/bad-tag-filter).

function stripTagBlock(html, tagName, replacement) {
  const openToken = `<${tagName}`
  const closeToken = `</${tagName}`
  let current = html
  for (;;) {
    const lower = current.toLowerCase()
    let start = lower.indexOf(openToken)
    while (start !== -1) {
      const nextChar = lower[start + openToken.length]
      if (!nextChar || /[\s/>]/.test(nextChar)) break
      start = lower.indexOf(openToken, start + openToken.length)
    }
    if (start === -1) break
    const closeStart = lower.indexOf(closeToken, start + openToken.length)
    if (closeStart === -1) {
      current = current.slice(0, start) + replacement
      break
    }
    const closeEnd = current.indexOf('>', closeStart + closeToken.length)
    if (closeEnd === -1) {
      current = current.slice(0, start) + replacement
      break
    }
    current = current.slice(0, start) + replacement + current.slice(closeEnd + 1)
  }
  return current
}

function stripComments(html, replacement) {
  let current = html
  for (;;) {
    const start = current.indexOf('<!--')
    if (start === -1) break
    const end = current.indexOf('-->', start + 4)
    if (end === -1) {
      current = current.slice(0, start) + replacement
      break
    }
    current = current.slice(0, start) + replacement + current.slice(end + 3)
  }
  return current
}

// Inner HTML of the first <tagName ...>...</tagName> block, or null.
function firstTagBlock(html, tagName) {
  const lower = html.toLowerCase()
  const openToken = `<${tagName}`
  let start = lower.indexOf(openToken)
  while (start !== -1) {
    const nextChar = lower[start + openToken.length]
    if (!nextChar || /[\s/>]/.test(nextChar)) break
    start = lower.indexOf(openToken, start + openToken.length)
  }
  if (start === -1) return null
  const openEnd = html.indexOf('>', start)
  if (openEnd === -1) return null
  const closeStart = lower.indexOf(`</${tagName}`, openEnd + 1)
  if (closeStart === -1) return null
  return html.slice(openEnd + 1, closeStart)
}

// Article prose extraction, dependency-free. Prefers the page's main/article
// region, then strips chrome and code blocks (the policy counts prose, not
// code), decodes entities and collapses whitespace.
export function extractProse(html) {
  let region = firstTagBlock(html, 'main') ?? firstTagBlock(html, 'article')
  if (region === null) {
    region = stripTagBlock(html, 'nav', ' ')
    region = stripTagBlock(region, 'header', ' ')
    region = stripTagBlock(region, 'footer', ' ')
    region = stripTagBlock(region, 'aside', ' ')
  }
  let cleaned = stripTagBlock(region, 'script', ' ')
  cleaned = stripTagBlock(cleaned, 'style', ' ')
  cleaned = stripTagBlock(cleaned, 'svg', ' ')
  cleaned = stripTagBlock(cleaned, 'pre', ' ')
  cleaned = stripTagBlock(cleaned, 'code', ' ')
  cleaned = stripComments(cleaned, ' ')
  let prev
  do {
    prev = cleaned
    cleaned = cleaned.replace(/<[^>]+>/g, ' ')
  } while (cleaned !== prev)
  return decodeEntities(cleaned).replace(/\s+/g, ' ').trim()
}

export function countWords(text) {
  if (!text) return 0
  return text.split(/\s+/).filter((t) => /[\p{L}\p{N}]/u.test(t)).length
}

function toTime(value) {
  if (value instanceof Date) return value.getTime()
  const t = Date.parse(value)
  return Number.isNaN(t) ? null : t
}

const DAY_MS = 24 * 60 * 60 * 1000

// For each item, the indices of the items sharing its key in the 7 days
// ending at that item (inclusive): the violation cluster to flag.
function windowMembers(times, keys, days = WINDOW_DAYS) {
  const span = days * DAY_MS
  const members = times.map(() => [])
  for (let i = 0; i < times.length; i++) {
    if (times[i] === null) continue
    for (let j = 0; j <= i; j++) {
      if (times[j] === null) continue
      if (keys[j] !== keys[i]) continue
      if (times[i] - times[j] < span) members[i].push(j)
    }
  }
  return members
}

// items: [{ site, guid, title, canonical, date, words?, pubStatus?,
//           canonicalStatus?: { status, redirectedTo? } | null }]
// options: { floor = 800, launchFloor = 2000 }
// Returns:
//   { sites: [{ id, items, flagged, byCheck }], summary }
export function analyzeItems(items, options = {}) {
  const floor = options.floor ?? DEFAULT_FLOOR
  const launchFloor = options.launchFloor ?? LAUNCH_FLOOR
  const bySite = new Map()
  for (const item of items) {
    const site = item.site ?? 'unknown'
    if (!bySite.has(site)) bySite.set(site, [])
    bySite.get(site).push(item)
  }

  const sites = []
  const totals = { items: 0, flagged: 0, byCheck: {} }

  for (const [id, siteItems] of [...bySite.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const rows = siteItems.map((item) => {
      const problems = titleProblems(item.title ?? '')
      return { item, problems, flags: [] }
    })

    // Duplicate titles within the site (normalized exact match).
    const titleGroups = new Map()
    for (const row of rows) {
      const key = normalizeTitle(row.item.title ?? '')
      if (!key) continue
      if (!titleGroups.has(key)) titleGroups.set(key, [])
      titleGroups.get(key).push(row)
    }
    for (const group of titleGroups.values()) {
      if (group.length > 1) {
        for (const row of group) row.flags.push({ check: 'duplicate-title', detail: `${group.length} posts share this title` })
      }
    }

    // Release rate and series throttle: per site, ordered by date.
    const order = rows
      .map((row, idx) => ({ row, idx, time: toTime(row.item.date) }))
      .filter((r) => r.time !== null)
      .sort((a, b) => a.time - b.time)
    const times = order.map((r) => r.time)
    const releaseKeys = order.map((r) => {
      const title = r.row.item.title ?? ''
      return isReleaseRelated(title) && !isReleaseDigest(title) ? 'release' : `none-${r.idx}`
    })
    const releaseMembers = windowMembers(times, releaseKeys)
    const seriesKeysArr = order.map((r) => {
      const key = seriesKey(r.row.item.title ?? '')
      return key ? key : `solo-${r.idx}`
    })
    const seriesMembers = windowMembers(times, seriesKeysArr)
    const addFlag = (row, check, detail) => {
      if (!row.flags.some((f) => f.check === check)) row.flags.push({ check, detail })
    }
    for (let i = 0; i < order.length; i++) {
      if (releaseKeys[i] === 'release' && releaseMembers[i].length > MAX_PER_WINDOW) {
        const detail = `${releaseMembers[i].length} release-related posts within ${WINDOW_DAYS} days`
        for (const j of releaseMembers[i]) addFlag(order[j].row, 'release-rate', detail)
      }
      if (seriesMembers[i].length > MAX_PER_WINDOW) {
        const detail = `${seriesMembers[i].length} posts sharing the title prefix "${seriesKeysArr[i]}" within ${WINDOW_DAYS} days`
        for (const j of seriesMembers[i]) addFlag(order[j].row, 'series-throttle', detail)
      }
    }

    // Per-item checks: title subject, length, canonical, feed hygiene.
    for (const row of rows) {
      const { item, problems } = row
      if (problems.length > 0) {
        row.flags.push({ check: 'title-subject', detail: problems.join('; ') })
      }
      if (!item.guid) row.flags.push({ check: 'guid-missing', detail: 'feed item has no guid' })
      if (item.date === undefined || item.date === null || item.date === '' || toTime(item.date) === null) {
        row.flags.push({ check: 'date-invalid', detail: `not an ISO date: ${String(item.date)}` })
      }
      if (item.pubStatus && /withdrawn|retracted/i.test(String(item.pubStatus))) {
        row.flags.push({ check: 'withdrawn', detail: `pubStatus=${item.pubStatus}` })
      }
      if (!item.canonical) {
        row.flags.push({ check: 'canonical-missing', detail: 'feed item has no canonical link' })
      } else if (item.canonicalStatus) {
        const st = item.canonicalStatus
        if (st.redirectedTo) {
          row.flags.push({ check: 'canonical-redirect', detail: `${st.status} -> ${st.redirectedTo}` })
        } else if (st.status !== 200) {
          row.flags.push({ check: 'canonical-status', detail: `HTTP ${st.status}` })
        }
      }
      if (typeof item.words === 'number') {
        if (isLaunchTitle(item.title ?? '')) {
          if (item.words < launchFloor) {
            row.flags.push({
              check: 'launch-length',
              detail: `${item.words} words (launch floor ${launchFloor})`,
            })
          }
        } else if (item.words < floor) {
          row.flags.push({ check: 'short', detail: `${item.words} words (floor ${floor})` })
        }
      }
    }

    const byCheck = {}
    let flagged = 0
    for (const row of rows) {
      const seen = new Set()
      for (const f of row.flags) {
        if (seen.has(f.check)) continue
        seen.add(f.check)
        byCheck[f.check] = (byCheck[f.check] ?? 0) + 1
      }
      if (row.flags.length > 0) flagged++
    }
    totals.items += rows.length
    totals.flagged += flagged
    for (const [check, n] of Object.entries(byCheck)) {
      totals.byCheck[check] = (totals.byCheck[check] ?? 0) + n
    }

    sites.push({
      id,
      items: rows.map((row) => ({
        title: row.item.title ?? '',
        date: row.item.date ?? null,
        canonical: row.item.canonical ?? null,
        guid: row.item.guid ?? null,
        words: typeof row.item.words === 'number' ? row.item.words : null,
        flags: row.flags,
      })),
      flagged,
      byCheck,
    })
  }

  return { sites, summary: totals }
}

function formatDate(date) {
  const t = toTime(date)
  if (t === null) return '????-??-??'
  return new Date(t).toISOString().slice(0, 10)
}

export function formatTextReport(result) {
  const lines = []
  lines.push(`news-quality-check — ${result.sites.length} sites, ${result.summary.items} items`)
  lines.push('')
  for (const site of result.sites) {
    const mark = site.flagged > 0 ? 'WARN' : 'OK  '
    lines.push(`${mark} ${site.id} — ${site.items.length} items, ${site.flagged} flagged`)
    for (const item of site.items) {
      if (item.flags.length === 0) continue
      const detail = item.flags.map((f) => `${f.check}: ${f.detail}`).join(' | ')
      lines.push(`  ${formatDate(item.date)}  ${item.title}`)
      lines.push(`    ${detail}`)
    }
  }
  lines.push('')
  const byCheck = Object.entries(result.summary.byCheck)
    .sort((a, b) => b[1] - a[1])
    .map(([check, n]) => `${check} ${n}`)
    .join(', ')
  lines.push(`Summary: ${result.summary.items} items, ${result.summary.flagged} flagged (${byCheck || 'none'})`)
  return lines.join('\n')
}

export function formatMarkdownReport(result) {
  const lines = []
  lines.push('# News quality report')
  lines.push('')
  lines.push(
    `${result.summary.items} posts across ${result.sites.length} feeds; ${result.summary.flagged} flagged.`,
  )
  lines.push('')
  if (Object.keys(result.summary.byCheck).length > 0) {
    lines.push('| Check | Posts |')
    lines.push('| --- | --- |')
    for (const [check, n] of Object.entries(result.summary.byCheck).sort((a, b) => b[1] - a[1])) {
      lines.push(`| ${check} | ${n} |`)
    }
    lines.push('')
  }
  for (const site of result.sites) {
    if (site.flagged === 0) continue
    lines.push(`## ${site.id} (${site.flagged}/${site.items.length} flagged)`)
    lines.push('')
    for (const item of site.items) {
      if (item.flags.length === 0) continue
      const detail = item.flags.map((f) => `\`${f.check}\` ${f.detail}`).join(' · ')
      lines.push(`- ${formatDate(item.date)} — ${item.title} — ${detail}`)
    }
    lines.push('')
  }
  return lines.join('\n')
}
