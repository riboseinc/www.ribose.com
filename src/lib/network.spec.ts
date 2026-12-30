import { describe, expect, it } from 'vitest'
import { networkEntries, networkSiteEntries, siteForSuite, suiteForSite } from './network'
import { networkSites, newsSites, siteOrigin } from './networkSites'
import { suites, suiteById } from './registry'
import { originGroups } from './originHubs'
import type { Article } from './article'
import type { NetworkSite } from './networkSites'

const site = (over: Partial<NetworkSite>): NetworkSite => ({
  id: 'example-org',
  name: 'Example',
  url: 'https://www.example.org',
  type: 'project',
  news_path: '/blog/',
  ...over,
})

const article = (over: Partial<Article>): Article => ({
  urn: 'urn:ribose:news:2026-01-01:press-x',
  href: '/news/2026-01-01-press-x',
  date: '2026-01-01',
  title: 'T',
  bodyHtml: '<p>x</p>',
  authors: [],
  origin: 'Example',
  canonical: 'https://www.example.org/blog/2026-01-01-x/',
  lang: 'en',
  story: '2026-01-01-press-x',
  ...over,
})

describe('suiteForSite', () => {
  it('matches a portfolio suite by URL host, ignoring www', () => {
    const metanorma = suiteForSite(site({ name: 'Something Else', url: 'https://metanorma.org' }), suites)
    expect(metanorma?.id).toBe('metanorma')
  })

  it('matches a portfolio suite by name when the host differs', () => {
    // lutaml's portfolio site is lutaml.github.io, its network site is www.lutaml.org
    const lutaml = suiteForSite(site({ name: 'LutaML', url: 'https://www.lutaml.org' }), suites)
    expect(lutaml?.id).toBe('lutaml')
  })

  it('returns undefined when neither host nor name matches', () => {
    expect(suiteForSite(site({ name: 'Nobody', url: 'https://nobody.example' }), suites)).toBeUndefined()
  })
})

describe('siteForSuite', () => {
  const sites = [
    site({ id: 'metanorma-org', name: 'Metanorma', url: 'https://www.metanorma.org', newsml: 'https://www.metanorma.org/news-data/newsml.xml' }),
    site({ id: 'expressir-org', name: 'Expressir', url: 'https://www.expressir.org' }),
  ]

  it('matches by URL host', () => {
    expect(siteForSuite({ ...suiteById('metanorma')!, site: 'https://www.metanorma.org' }, sites)?.id)
      .toBe('metanorma-org')
  })

  it('matches by name and ignores suites without a resolvable site', () => {
    expect(siteForSuite({ ...suiteById('expressir')!, site: 'todo: none found' }, sites)?.id)
      .toBe('expressir-org')
    expect(siteForSuite({ ...suiteById('cryptode')!, site: undefined }, sites)).toBeUndefined()
  })
})

describe('networkEntries', () => {
  const sites = [
    site({ id: 'ribose-com', name: 'Ribose', url: 'https://www.ribose.com', type: 'hub' }),
    site({ id: 'expressir-org', name: 'Expressir', url: 'https://www.expressir.org' }),
    site({ id: 'primmel', name: 'Primmel', url: 'https://www.primmel.org', type: 'product' }),
    site({ id: 'mystery-org', name: 'Mystery', url: 'https://mystery.example', type: 'program' }),
  ]
  const groups = originGroups([
    article({ urn: 'urn:a', origin: 'Expressir', date: '2026-03-01', href: '/news/a', story: 'a' }),
    article({ urn: 'urn:b', origin: 'Expressir', date: '2026-01-01', href: '/news/b', story: 'b' }),
    article({ urn: 'urn:c', origin: 'ribose.com', date: '2026-02-01', href: '/news/c', story: 'c' }),
  ])

  it('describes a matched suite by its portfolio tagline and unmatched sites by type', () => {
    const entries = networkEntries(sites, suites, groups)
    expect(entries.find((e) => e.site.id === 'expressir-org')!.description)
      .toBe(suiteById('expressir')!.tagline)
    expect(entries.find((e) => e.site.id === 'primmel')!.description)
      .toBe(suiteById('primmel')!.tagline)
    expect(entries.find((e) => e.site.id === 'mystery-org')!.description).toBe('program')
  })

  it('attaches the origin group and its newest story', () => {
    const entries = networkEntries(sites, suites, groups)
    const expressir = entries.find((e) => e.site.id === 'expressir-org')!
    expect(expressir.origin?.slug).toBe('expressir')
    expect(expressir.latest?.href).toBe('/news/a')
    const ribose = entries.find((e) => e.site.id === 'ribose-com')!
    expect(ribose.origin?.slug).toBe('ribose')
    expect(ribose.latest?.href).toBe('/news/c')
  })

  it('leaves origin and latest undefined for a site with no stories', () => {
    const mystery = networkEntries(sites, suites, groups).find((e) => e.site.id === 'mystery-org')!
    expect(mystery.origin).toBeUndefined()
    expect(mystery.latest).toBeUndefined()
  })

  it('sorts entries by display name and networkSiteEntries skips the hub', () => {
    const entries = networkEntries(sites, suites, groups)
    expect(entries.map((e) => e.name)).toEqual(['Expressir', 'Mystery', 'Primmel', 'Ribose'])
    expect(networkSiteEntries(sites, suites, groups).some((e) => e.site.type === 'hub')).toBe(false)
  })
})

describe('wire sites registry', () => {
  it('loads the registry and identifies the hub', () => {
    const sites = networkSites()
    expect(sites.length).toBeGreaterThan(30)
    expect(sites.filter((s) => s.type === 'hub').map((s) => s.id)).toEqual(['ribose-com'])
  })

  it('every site with a NewsML feed publishes an https URL', () => {
    const feeds = newsSites()
    expect(feeds.length).toBeGreaterThan(20)
    for (const s of feeds) expect(s.newsml, s.id).toMatch(/^https:\/\//)
  })

  it('matches every non-hub registry site to a portfolio suite', () => {
    for (const s of networkSites().filter((x) => x.type !== 'hub')) {
      expect(suiteForSite(s, suites), s.id).toBeDefined()
    }
  })

  it('maps a site to the origin label its articles carry', () => {
    expect(siteOrigin({ name: 'Ribose', type: 'hub' })).toBe('ribose.com')
    expect(siteOrigin({ name: 'Expressir', type: 'project' })).toBe('Expressir')
  })

  it('selects only the sites that publish a NewsML feed', () => {
    for (const s of newsSites()) expect(s.newsml, s.id).toBeTruthy()
    expect(newsSites().length).toBeLessThan(networkSites().length)
  })
})
