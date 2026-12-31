import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { activeSuites, platforms, suites } from './registry'
import { originFeeds } from './networkSites'
import { LLMS_TITLE, SITE_DESCRIPTION, llmsFullTxt, llmsTxt } from './llmsTxt'

const linksIn = (text: string): string[] =>
  [...text.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1])

const section = (text: string, heading: string): string => {
  const start = text.indexOf(`## ${heading}\n`)
  expect(start, `section ${heading}`).toBeGreaterThanOrEqual(0)
  const next = text.indexOf('\n## ', start + 1)
  return text.slice(start, next === -1 ? undefined : next)
}

const routeSource = (path: string): string[] => {
  const clean = path.replace(/^\//, '')
  if (clean === 'cve-policy' || clean === 'openpgp_keys') {
    return [`../../src/content/pages/${clean}.adoc`]
  }
  return [`../../src/pages/${clean}/index.astro`, `../../src/pages/${clean}.astro`]
}

describe('llmsTxt', () => {
  const text = llmsTxt()

  it('follows the llmstxt.org skeleton: H1, blockquote summary, H2 sections', () => {
    const lines = text.split('\n')
    expect(lines[0]).toBe(`# ${LLMS_TITLE}`)
    expect(lines[1]).toBe('')
    expect(lines[2]).toBe(`> ${SITE_DESCRIPTION}`)
    expect(text.match(/^# /gm)).toHaveLength(1)
    expect(text.endsWith('\n')).toBe(true)
    for (const heading of ['Platforms', 'Products', 'Company', 'Security', 'News and feeds', 'Per-origin news feeds', 'Optional']) {
      expect(text, heading).toContain(`## ${heading}\n`)
    }
  })

  it('lists every active suite in Products and excludes deprecated ones', () => {
    const products = section(text, 'Products')
    for (const suite of activeSuites()) {
      expect(products).toContain(`[${suite.name}](https://www.ribose.com/technologies/${suite.id})`)
    }
    for (const retired of suites.filter((s) => !activeSuites().includes(s))) {
      expect(products, retired.id).not.toContain(`/technologies/${retired.id})`)
    }
    expect(text).not.toContain('/technologies/cryptode)')
    expect(text).not.toContain('/technologies/ribose-platform)')
  })

  it('lists every platform with its tagline', () => {
    const sectionText = section(text, 'Platforms')
    for (const platform of platforms) {
      expect(sectionText).toContain(`[${platform.name}](https://www.ribose.com/platforms/${platform.id}): ${platform.tagline.replace(/\s+/g, ' ').trim()}`)
    }
  })

  it('links the company, security, news, and feed pages', () => {
    for (const path of [
      '/company', '/people', '/customers', '/community', '/company/awards',
      '/security', '/security/advisories', '/cve-policy', '/openpgp_keys',
      '/news', '/news/feed.xml', '/news/feed.json', '/news-data/feed.json', '/news-data/newsml.xml',
      '/news/feeds', '/news/feeds.opml', '/network',
      '/registry.json', '/llms-full.txt',
      '/.well-known/api-catalog', '/schemas/registry.schema.json',
      '/schemas/news.schema.json', '/schemas/feed-ninjs.schema.json',
      '/schemas/feed-jsonfeed.schema.json',
    ]) {
      expect(text).toContain(`https://www.ribose.com${path}`)
    }
  })

  it('links existing page sources for the company/security/news pages', () => {
    for (const path of ['/company', '/people', '/customers', '/community', '/company/awards', '/security', '/security/advisories', '/cve-policy', '/openpgp_keys', '/news']) {
      const sources = routeSource(path)
      expect(sources.some((src) => existsSync(new URL(src, import.meta.url))), `${path} → ${sources.join(' | ')}`).toBe(true)
    }
  })

  it('lists every per-origin NewsML-G2 feed', () => {
    const feeds = originFeeds()
    expect(feeds.length).toBeGreaterThan(3)
    for (const feed of feeds) expect(text).toContain(`(${feed.feed})`)
  })

  it('uses absolute, valid URLs throughout', () => {
    const links = linksIn(text)
    expect(links.length).toBeGreaterThan(50)
    for (const link of links) {
      expect(link, link).toMatch(/^https:\/\//)
      expect(() => new URL(link)).not.toThrow()
    }
  })

  it('has no unresolved registry placeholders', () => {
    expect(text).not.toContain('todo:')
    expect(text).not.toContain('undefined')
  })
})

describe('llmsFullTxt', () => {
  const text = llmsFullTxt()

  it('opens with the title and summary and is deterministic', () => {
    expect(text.startsWith(`# ${LLMS_TITLE}\n\n> ${SITE_DESCRIPTION}\n`)).toBe(true)
    expect(text).toBe(llmsFullTxt())
    expect(text.endsWith('\n')).toBe(true)
  })

  it('carries the company facts from the company page', () => {
    expect(text).toContain('Founded: 2012')
    expect(text).toContain('London W1W 5PF')
    expect(text).toContain('Hong Kong')
    expect(text).toContain('support@ribose.com')
    expect(text).toContain('https://github.com/riboseinc')
  })

  it('gives every active suite its tagline, page, and GitHub organization', () => {
    for (const suite of activeSuites()) {
      expect(text).toContain(`### ${suite.name}`)
      expect(text).toContain(`- Page: https://www.ribose.com/technologies/${suite.id}`)
      expect(text).toContain(`- GitHub organization: https://github.com/${suite.org}`)
      expect(text).toContain(suite.tagline.replace(/\s+/g, ' ').trim())
    }
    expect(text).not.toContain('### Cryptode')
    expect(text).not.toContain('/technologies/cryptode')
    expect(text).not.toContain('/technologies/ribose-platform')
  })

  it('describes every platform with its story', () => {
    for (const platform of platforms) {
      expect(text).toContain(`### ${platform.name}`)
      expect(text).toContain(`- Page: https://www.ribose.com/platforms/${platform.id}`)
      expect(text).toContain(platform.tagline.replace(/\s+/g, ' ').trim())
    }
    expect(text).toContain('SMART+:')
  })

  it('lists every feed format, per-origin feed, registry, and license', () => {
    for (const path of ['/news', '/news/feed.xml', '/news/feed.json', '/news-data/feed.json', '/news-data/newsml.xml', '/registry.json', '/llms.txt', '/.well-known/api-catalog', '/schemas/registry.schema.json', '/schemas/news.schema.json', '/schemas/feed-ninjs.schema.json', '/schemas/feed-jsonfeed.schema.json']) {
      expect(text).toContain(`https://www.ribose.com${path}`)
    }
    for (const feed of originFeeds()) expect(text).toContain(feed.feed)
    expect(text).toContain('https://creativecommons.org/licenses/by/4.0/')
    expect(text).not.toContain('todo:')
    expect(text).not.toContain('undefined')
  })
})
