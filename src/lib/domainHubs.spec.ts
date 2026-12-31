import { describe, expect, it } from 'vitest'
import type { Article } from './article'
import { domainFeedHref, domainGroups, domainHref, domainHubFor } from './domainHubs'
import { domainById, domains } from './registry'

const article = (over: Partial<Article>): Article => ({
  urn: 'urn:ribose:news:2026-01-01:press-x',
  href: '/news/2026-01-01-press-x',
  date: '2026-01-01',
  title: 'T',
  bodyHtml: '<p>x</p>',
  authors: [],
  origin: 'ribose.com',
  canonical: 'https://www.ribose.com/news/2026-01-01-press-x',
  lang: 'en',
  story: '2026-01-01-press-x',
  ...over,
})

const stories = [
  article({ urn: 'urn:a', origin: 'Metanorma', date: '2026-01-01', href: '/news/a', story: 'a' }),
  article({ urn: 'urn:b', origin: 'Metanorma', date: '2026-03-01', href: '/news/b', story: 'b' }),
  article({ urn: 'urn:c', origin: 'PubID', date: '2026-02-01', href: '/news/c', story: 'c' }),
  article({ urn: 'urn:d', origin: 'LutaML', date: '2026-04-01', href: '/news/d', story: 'd' }),
  article({ urn: 'urn:e', origin: 'Tebako', date: '2026-05-01', href: '/news/e', story: 'e' }),
  article({ urn: 'urn:f', origin: 'Tebako', date: '2026-04-15', href: '/news/f', story: 'f' }),
  article({ urn: 'urn:g', origin: 'ribose.com', date: '2026-06-01', href: '/news/g', story: 'g' }),
  article({ urn: 'urn:h', origin: 'Mystery', date: '2026-06-02', href: '/news/h', story: 'h' }),
  article({ urn: 'urn:i', origin: 'Metanorma', date: '2015-01-01', href: '/news/i', story: 'i', archived: true }),
]

describe('domain links', () => {
  it('derives the domain page and feed paths from the domain id', () => {
    expect(domainHref('standards')).toBe('/news/domain/standards')
    expect(domainFeedHref('scientific-notation')).toBe('/news/domain/scientific-notation/feed.xml')
  })

  it('every portfolio domain id is a URL-safe slug', () => {
    for (const domain of domains) {
      expect(domain.id, domain.name).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    }
  })
})

describe('domainGroups', () => {
  const hubs = domainGroups(stories)

  it('maps origins to portfolio domains, newest story first within each domain', () => {
    expect(hubs.map((h) => h.id)).toEqual(['standards', 'infrastructure', 'modelling'])
    const standards = hubs[0]
    expect(standards.articles.map((a) => a.urn)).toEqual(['urn:b', 'urn:c', 'urn:a'])
    expect(hubs[1].articles.map((a) => a.urn)).toEqual(['urn:e', 'urn:f'])
    expect(hubs[2].articles.map((a) => a.urn)).toEqual(['urn:d'])
  })

  it('takes the domain name and description from the portfolio registry', () => {
    const standards = hubs[0]
    const domain = domainById('standards')!
    expect(standards.name).toBe(domain.name)
    expect(standards.description).toBe(domain.description)
  })

  it('keeps the origin hubs contributing to the domain, largest first', () => {
    expect(hubs[0].origins.map((o) => [o.label, o.articles.length])).toEqual([
      ['Metanorma', 2],
      ['PubID', 1],
    ])
    expect(hubs[1].origins.map((o) => o.label)).toEqual(['Tebako'])
    expect(hubs[2].origins.map((o) => o.label)).toEqual(['LutaML'])
  })

  it('skips archived stories', () => {
    expect(hubs[0].articles.some((a) => a.archived)).toBe(false)
    expect(domainGroups([article({ archived: true, origin: 'Metanorma' })])).toEqual([])
  })

  it('gives no hub to the hub-news and unknown-origin buckets', () => {
    const ids = hubs.map((h) => h.id)
    expect(ids).not.toContain('ribose')
    expect(ids).not.toContain('other')
    expect(hubs.every((h) => domainById(h.id) !== undefined)).toBe(true)
  })

  it('orders domains by story count, then by name', () => {
    const tie = domainGroups([
      article({ urn: 'urn:x', origin: 'LutaML', date: '2026-01-01', href: '/news/x', story: 'x' }),
      article({ urn: 'urn:y', origin: 'Tebako', date: '2026-01-02', href: '/news/y', story: 'y' }),
    ])
    // Information modelling sorts before Infrastructure & packaging
    expect(tie.map((h) => h.id)).toEqual(['modelling', 'infrastructure'])
  })

  it('returns no domains for an empty stream', () => {
    expect(domainGroups([])).toEqual([])
  })

  it('finds a hub by its id', () => {
    expect(domainHubFor(hubs, 'standards')?.name).toBe('Standards & terminology')
    expect(domainHubFor(hubs, 'nobody')).toBeUndefined()
  })
})
