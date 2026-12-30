import { describe, expect, it } from 'vitest'
import {
  analyzeItems,
  countWords,
  extractProse,
  formatMarkdownReport,
  formatTextReport,
  isLaunchTitle,
  isReleaseDigest,
  isReleaseRelated,
  normalizeTitle,
  seriesKey,
  titleProblems,
} from './news-quality.mjs'

describe('titleProblems', () => {
  it('flags plumbing words', () => {
    expect(titleProblems('kotoshu.org goes live')).toContain('plumbing: goes live')
    expect(titleProblems('Welcome to Claricle')).toContain('plumbing: welcome')
    expect(titleProblems('A redesign of the docs')).toContain('plumbing: redesign')
  })

  it('flags a version as the leading token', () => {
    expect(titleProblems('v0.3.77 released')).toContain('version as leading token')
    expect(titleProblems('1.2.0: the small release')).toContain('version as leading token')
    expect(titleProblems('Version 2.0 is here')).toContain('version as leading token')
  })

  it('accepts an outcome title, including ones that mention a version later', () => {
    expect(titleProblems('Introducing Signatif, a CalConnect standard for verifiable artifacts')).toEqual([])
    expect(titleProblems('LimniFS engine 0.3.73–0.3.86: smaller vaults, faster restores')).toEqual([])
    expect(titleProblems('Metanorma CLI 1.19.0 released')).toEqual([])
  })
})

describe('isReleaseRelated', () => {
  it('matches versions and release words', () => {
    expect(isReleaseRelated('Metanorma CLI 1.19.0 released')).toBe(true)
    expect(isReleaseRelated('kotoshu 1.0.0: the stability freeze')).toBe(true)
    expect(isReleaseRelated('The engine ships on npm and crates.io')).toBe(true)
  })
  it('does not match feature articles', () => {
    expect(isReleaseRelated('Rendering Mermaid and PlantUML diagrams with Sirena')).toBe(false)
    expect(isReleaseRelated('From zero to portal: organization-scale document publishing')).toBe(false)
  })
})

describe('isReleaseDigest', () => {
  it('matches release-train titles that name a version span', () => {
    expect(isReleaseDigest('LimniFS engine 0.3.73–0.3.86: smaller vaults, faster restores')).toBe(true)
    expect(isReleaseDigest('kotoshu 1.0.0 to 1.0.19: from the stability freeze to Ruby 4.1')).toBe(true)
    expect(isReleaseDigest('The 1.8.21 through 1.8.25 trains: the compiled front door')).toBe(true)
    expect(isReleaseDigest('Parsanol Ruby 1.0-1.2: a Parslet-compatible core')).toBe(true)
  })
  it('does not match single-version release posts', () => {
    expect(isReleaseDigest('LimniFS engine 0.3.87: the ratio frontier')).toBe(false)
    expect(isReleaseDigest('Ratio frontier: every source tree beats tar+xz-6 — v0.3.87')).toBe(false)
    expect(isReleaseDigest('Rendering Mermaid and PlantUML diagrams with Sirena')).toBe(false)
  })
})

describe('isLaunchTitle', () => {
  it('recognises launch and announcement titles', () => {
    expect(isLaunchTitle('Introducing UnitsML: machine-readable units of measure')).toBe(true)
    expect(isLaunchTitle('Announcing Tebako v0.11.0: decoupling runtime and application')).toBe(true)
    expect(isLaunchTitle('Introducing eikogram: the internal vector image model')).toBe(true)
    expect(isLaunchTitle('Introducing Engyon Protected Text')).toBe(true)
    expect(isLaunchTitle('Introducing NIST PubID, and the migration of publication identifiers')).toBe(true)
    expect(isLaunchTitle('Announcing PARG — a language-independent grammar language')).toBe(true)
  })

  it('does not treat feature introductions or mid-title launch words as launches', () => {
    expect(isLaunchTitle('CalConnect establishes TC UNITS, adopts UnitsML')).toBe(false)
    expect(isLaunchTitle('Introducing the Relaton MCP server')).toBe(false)
    expect(isLaunchTitle('Introducing the Metanorma collection, through the SI Brochure')).toBe(false)
    expect(isLaunchTitle('Introducing Windows Docker containers for Metanorma')).toBe(false)
    expect(isLaunchTitle('Moxml launches as an independent project at moxml.org')).toBe(false)
  })
})

describe('normalizeTitle and seriesKey', () => {
  it('collapses case, punctuation and entities', () => {
    expect(normalizeTitle('Metanorma CLI 1.10.4 &amp; 1.10.5: Line Break')).toBe(
      'metanorma cli 1 10 4 1 10 5 line break',
    )
  })
  it('uses the first three words as the series key', () => {
    expect(seriesKey('kotoshu 1.0.17: Ruby 4.1.0 final support')).toBe('kotoshu 1 0')
    expect(seriesKey('kotoshu 1.0.15: the Ruby 4.1 platform slice')).toBe('kotoshu 1 0')
    expect(seriesKey('Short title')).toBe('short title')
  })
})

describe('extractProse and countWords', () => {
  it('prefers main, strips code and chrome, and counts words', () => {
    const html = `
      <html><head><style>body{color:red}</style></head>
      <body>
        <nav>Navigation noise</nav>
        <main><h1>Title</h1><p>One two three four.</p>
          <pre><code>const x = 1</code></pre>
          <script>var ignored = 1</script>
        </main>
        <footer>Footer noise</footer>
      </body></html>`
    expect(countWords(extractProse(html))).toBe(5)
  })

  it('handles CJK-containing prose without crashing', () => {
    expect(countWords('中文 测试 123')).toBe(3)
    expect(countWords('')).toBe(0)
  })
})

describe('analyzeItems', () => {
  const base = (over = {}) => ({
    site: 'demo',
    guid: 'urn:calconnect:news:2026-01-01:demo:p',
    title: 'A real feature article about something worth reading',
    canonical: 'https://example.org/blog/2026-01-01-p/',
    date: '2026-01-01T00:00:00+00:00',
    words: 900,
    canonicalStatus: { status: 200 },
    ...over,
  })

  it('leaves clean items unflagged', () => {
    const result = analyzeItems([base()])
    expect(result.summary.flagged).toBe(0)
    expect(result.sites[0].items[0].flags).toEqual([])
  })

  it('flags a short non-launch post and a short launch post at different floors', () => {
    const result = analyzeItems([
      base({ guid: 'g1', title: 'A small note on release practice', words: 600 }),
      base({
        guid: 'g2',
        date: '2026-02-01T00:00:00+00:00',
        title: 'Introducing Widget: fast paths for everyone',
        words: 1500,
      }),
    ])
    const flags = result.sites[0].items.flatMap((i) => i.flags.map((f) => f.check))
    expect(flags).toContain('short')
    expect(flags).toContain('launch-length')
  })

  it('applies the normal floor to "Introducing the …" feature articles', () => {
    const short = analyzeItems([
      base({ guid: 'g1', date: '2026-02-01T00:00:00+00:00', title: 'Introducing the Widget hub', words: 600 }),
    ])
    expect(short.sites[0].items[0].flags.map((f) => f.check)).toContain('short')
    expect(short.sites[0].items[0].flags.map((f) => f.check)).not.toContain('launch-length')

    const fine = analyzeItems([
      base({ guid: 'g1', date: '2026-02-01T00:00:00+00:00', title: 'Introducing the Widget hub', words: 900 }),
    ])
    expect(fine.sites[0].items[0].flags).toEqual([])
  })

  it('flags duplicate titles within a site', () => {
    const result = analyzeItems([
      base({ guid: 'g1', date: '2022-03-13T00:00:00+00:00', title: 'Validating against ISO House Style' }),
      base({ guid: 'g2', date: '2023-05-11T00:00:00+00:00', title: 'Validating against ISO house style' }),
    ])
    expect(result.sites[0].byCheck['duplicate-title']).toBe(2)
  })

  it('flags more than two release-related posts in a rolling seven days', () => {
    const result = analyzeItems([
      base({ guid: 'g1', date: '2026-03-01T00:00:00+00:00', title: 'Widget CLI 1.2.0 released' }),
      base({ guid: 'g2', date: '2026-03-03T00:00:00+00:00', title: 'Widget CLI 1.2.1 released' }),
      base({ guid: 'g3', date: '2026-03-05T00:00:00+00:00', title: 'Widget CLI 1.2.2 released' }),
    ])
    expect(result.sites[0].byCheck['release-rate']).toBe(3)
  })

  it('does not flag release posts spread beyond the window', () => {
    const result = analyzeItems([
      base({ guid: 'g1', date: '2026-03-01T00:00:00+00:00', title: 'Widget CLI 1.2.0 released' }),
      base({ guid: 'g2', date: '2026-03-10T00:00:00+00:00', title: 'Widget CLI 1.2.1 released' }),
      base({ guid: 'g3', date: '2026-03-20T00:00:00+00:00', title: 'Widget CLI 1.2.2 released' }),
    ])
    expect(result.sites[0].byCheck['release-rate']).toBeUndefined()
  })

  it('does not count release-train digests toward the release rate', () => {
    const result = analyzeItems([
      base({ guid: 'g1', date: '2026-12-28T00:00:00+00:00', title: 'Widget 1.0.0 to 1.0.19: the stable line' }),
      base({ guid: 'g2', date: '2026-12-28T00:00:00+00:00', title: 'Widget 0.7.0 to 0.11.1: model tiers' }),
      base({ guid: 'g3', date: '2026-12-28T00:00:00+00:00', title: 'Widget 0.2.0 to 0.5.0: faster sweeps' }),
      base({ guid: 'g4', date: '2026-12-29T00:00:00+00:00', title: 'Widget 1.0.20: the precompiled engine' }),
    ])
    expect(result.sites[0].byCheck['release-rate']).toBeUndefined()
  })

  it('still flags three non-digest release posts in the window alongside digests', () => {
    const result = analyzeItems([
      base({ guid: 'g1', date: '2026-12-28T00:00:00+00:00', title: 'Widget 1.0.0 to 1.0.19: the stable line' }),
      base({ guid: 'g2', date: '2026-12-28T00:00:00+00:00', title: 'Widget 2.0.0 released' }),
      base({ guid: 'g3', date: '2026-12-28T00:00:00+00:00', title: 'Widget 2.0.1 released' }),
      base({ guid: 'g4', date: '2026-12-29T00:00:00+00:00', title: 'Widget 2.1.0 shipped' }),
    ])
    expect(result.sites[0].byCheck['release-rate']).toBe(3)
  })

  it('flags more than two posts sharing a three-word title prefix in seven days', () => {
    const result = analyzeItems([
      base({ guid: 'g1', date: '2026-04-01T00:00:00+00:00', title: 'Widget notes release: one' }),
      base({ guid: 'g2', date: '2026-04-02T00:00:00+00:00', title: 'Widget notes release: two' }),
      base({ guid: 'g3', date: '2026-04-03T00:00:00+00:00', title: 'Widget notes release: three' }),
    ])
    expect(result.sites[0].byCheck['series-throttle']).toBe(3)
  })

  it('flags redirecting canonicals, dead canonicals, missing guids and withdrawals', () => {
    const result = analyzeItems([
      base({
        guid: null,
        canonical: 'https://example.org/blog/old/',
        canonicalStatus: { status: 301, redirectedTo: 'https://example.org/blog/new/' },
      }),
      base({
        guid: 'g2',
        date: '2026-05-02T00:00:00+00:00',
        canonical: 'https://example.org/blog/gone/',
        canonicalStatus: { status: 404 },
      }),
      base({
        guid: 'g3',
        date: '2026-05-03T00:00:00+00:00',
        pubStatus: 'withdrawn',
      }),
    ])
    const checks = result.sites[0].items.flatMap((i) => i.flags.map((f) => f.check))
    expect(checks).toContain('guid-missing')
    expect(checks).toContain('canonical-redirect')
    expect(checks).toContain('canonical-status')
    expect(checks).toContain('withdrawn')
  })

  it('groups release rate, series throttle and duplicates per site', () => {
    const result = analyzeItems([
      base({ site: 'a', guid: 'a1', date: '2026-04-01T00:00:00+00:00', title: 'Widget notes release: one' }),
      base({ site: 'b', guid: 'b1', date: '2026-04-01T00:00:00+00:00', title: 'Widget notes release: two' }),
      base({ site: 'b', guid: 'b2', date: '2026-04-02T00:00:00+00:00', title: 'Widget notes release: three' }),
    ])
    // Three posts share the prefix across the network, but no site has more
    // than two in the window, so the throttle does not flag.
    expect(result.summary.byCheck['series-throttle']).toBeUndefined()
  })

  it('formats both reports with the summary line', () => {
    const result = analyzeItems([base({ title: 'Welcome to the project' })])
    expect(formatTextReport(result)).toContain('news-quality-check — 1 sites, 1 items')
    expect(formatTextReport(result)).toContain('title-subject')
    expect(formatMarkdownReport(result)).toContain('# News quality report')
    expect(formatMarkdownReport(result)).toContain('| title-subject |')
  })
})
