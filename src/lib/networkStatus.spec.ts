import { describe, expect, it } from 'vitest'
import type { Article } from './article'
import { networkStatus } from './networkStatus'
import { networkSites, newsSites, type NetworkSite } from './networkSites'
import { originGroups } from './originHubs'
import { suites } from './registry'

const site = (over: Partial<NetworkSite>): NetworkSite => ({
  id: 'example-org',
  name: 'Example',
  url: 'https://www.example.org',
  type: 'project',
  ...over,
})

const article = (over: Partial<Article>): Article => ({
  urn: 'urn:ribose:news:2026-01-01:press-x',
  href: '/news/2026-01-01-press-x',
  date: '2026-01-01',
  title: 'T',
  bodyHtml: '<p>x</p>',
  authors: [],
  origin: 'Metanorma',
  canonical: 'https://www.metanorma.org/blog/2026-01-01-x/',
  lang: 'en',
  story: '2026-01-01-press-x',
  ...over,
})

describe('networkStatus', () => {
  const sites = [
    site({ id: 'ribose-com', name: 'Ribose', url: 'https://www.ribose.com', type: 'hub' }),
    site({ id: 'metanorma-org', name: 'Metanorma', url: 'https://www.metanorma.org', newsml: 'https://www.metanorma.org/news-data/newsml.xml' }),
    site({ id: 'expressir-org', name: 'Expressir', url: 'https://www.expressir.org', newsml: 'https://www.expressir.org/news-data/newsml.xml' }),
    site({ id: 'primmel', name: 'Primmel', url: 'https://www.primmel.org', type: 'product' }),
  ]
  const groups = originGroups([
    article({ urn: 'urn:a', origin: 'Metanorma', date: '2026-03-01', href: '/news/a', story: 'a' }),
    article({ urn: 'urn:b', origin: 'Metanorma', date: '2026-01-01', href: '/news/b', story: 'b' }),
    article({ urn: 'urn:c', origin: 'ribose.com', date: '2026-02-01', href: '/news/c', story: 'c' }),
    article({ urn: 'urn:d', origin: 'ribose.com', date: '2025-12-01', href: '/news/d', story: 'd', archived: true }),
  ])
  const status = networkStatus(sites, suites, groups)

  it('totals registry sites, NewsML feeds, origins, stories and the latest date', () => {
    expect(status.totals).toEqual({
      sites: 4,
      newsmlFeeds: 2,
      origins: 2,
      stories: 3,
      latest: '2026-03-01',
    })
  })

  it('reports per-site coverage, sorted by display name', () => {
    expect(status.sites.map((s) => s.name)).toEqual(['Expressir', 'Metanorma', 'Primmel', 'Ribose'])
  })

  it('attaches the origin, story count, latest date and feed for a site with stories', () => {
    const metanorma = status.sites.find((s) => s.site.id === 'metanorma-org')!
    expect(metanorma.stories).toBe(2)
    expect(metanorma.latest).toBe('2026-03-01')
    expect(metanorma.origin?.slug).toBe('metanorma')
    expect(metanorma.newsml).toBe('https://www.metanorma.org/news-data/newsml.xml')
    expect(metanorma.url).toBe('https://www.metanorma.org')
    expect(metanorma.mark?.name).toBe('Metanorma')
  })

  it('counts the hub origin like any other site', () => {
    const ribose = status.sites.find((s) => s.site.id === 'ribose-com')!
    expect(ribose.stories).toBe(1)
    expect(ribose.latest).toBe('2026-02-01')
    expect(ribose.newsml).toBeUndefined()
  })

  it('reports a site with no stories as zero with no latest date', () => {
    const primmel = status.sites.find((s) => s.site.id === 'primmel')!
    expect(primmel.stories).toBe(0)
    expect(primmel.latest).toBeUndefined()
    expect(primmel.origin).toBeUndefined()
    expect(primmel.newsml).toBeUndefined()
  })

  it('is deterministic for the same inputs', () => {
    expect(networkStatus(sites, suites, groups)).toEqual(status)
  })

  it('keeps every site of the live wire registry', () => {
    const all = networkSites()
    const live = networkStatus(all, suites, [])
    expect(live.sites).toHaveLength(all.length)
    expect(live.totals.sites).toBe(all.length)
    expect(live.totals.newsmlFeeds).toBe(newsSites().length)
    expect(live.totals.origins).toBe(0)
    expect(live.totals.stories).toBe(0)
    expect(live.totals.latest).toBeUndefined()
    for (const row of live.sites) {
      expect(row.stories).toBe(0)
      expect(row.latest).toBeUndefined()
    }
  })
})
