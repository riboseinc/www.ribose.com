import { describe, expect, it } from 'vitest'
import type { Article } from './article'
import {
  buildDigestMonth,
  digestHref,
  digestMonths,
  digestNeighbors,
  digestTitle,
  domainForOrigin,
  monthLabel,
  monthOf,
  OTHER_DOMAIN,
  RIBOSE_DOMAIN,
  suiteForOrigin,
} from './digest'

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

describe('month helpers', () => {
  it('derives the YYYY-MM key from an ISO date', () => {
    expect(monthOf('2026-12-31')).toBe('2026-12')
  })

  it('formats the month heading', () => {
    expect(monthLabel('2026-12')).toBe('December 2026')
    expect(monthLabel('2013-06')).toBe('June 2013')
    expect(monthLabel('nonsense')).toBe('nonsense')
  })

  it('derives the digest title and href', () => {
    expect(digestTitle('2026-09')).toBe('Across the network — September 2026')
    expect(digestHref('2026-09')).toBe('/digest/2026-09')
  })
})

describe('origin → product domain', () => {
  it('resolves a portfolio suite by origin label', () => {
    expect(suiteForOrigin('Metanorma')?.id).toBe('metanorma')
    expect(suiteForOrigin('LutaML')?.id).toBe('lutaml')
    expect(suiteForOrigin('Limnifs')?.id).toBe('limnifs')
    expect(suiteForOrigin('Nobody')).toBeUndefined()
  })

  it('maps a suite origin to its portfolio domain', () => {
    expect(domainForOrigin('Metanorma', 'Metanorma')).toEqual({ id: 'standards', name: 'Standards & terminology' })
    expect(domainForOrigin('LutaML', 'LutaML')).toEqual({ id: 'modelling', name: 'Information modelling' })
    expect(domainForOrigin('Rhoella', 'Rhoella')).toEqual({ id: 'language', name: 'Language processing' })
  })

  it('gives the hub origin its own bucket', () => {
    expect(domainForOrigin('ribose.com', 'Ribose')).toEqual(RIBOSE_DOMAIN)
  })

  it('falls back to Other products for unknown origins', () => {
    expect(domainForOrigin('Mystery', 'Mystery')).toEqual(OTHER_DOMAIN)
  })
})

describe('digestMonths', () => {
  const stories = [
    article({ urn: 'urn:a', href: '/news/a', date: '2026-09-02', title: 'A', story: 'a', origin: 'Metanorma' }),
    article({ urn: 'urn:b', href: '/news/b', date: '2026-09-28', title: 'B', story: 'b', origin: 'Tebako' }),
    article({ urn: 'urn:c', href: '/news/c', date: '2026-09-15', title: 'C', story: 'c', origin: 'Metanorma' }),
    article({ urn: 'urn:d', href: '/news/d', date: '2026-12-01', title: 'D', story: 'd', origin: 'ribose.com' }),
    article({ urn: 'urn:e', href: '/news/e', date: '2026-09-20', title: 'E', story: 'e', origin: 'Mystery' }),
    article({ urn: 'urn:f', href: '/news/f', date: '2026-09-21', title: 'F', story: 'f', archived: true, origin: 'ribose.com' }),
  ]

  it('groups by month, newest month first, excluding archived stories', () => {
    const months = digestMonths(stories)
    expect(months.map((m) => m.month)).toEqual(['2026-12', '2026-09'])
    expect(months[1].articles.map((a) => a.title)).toEqual(['B', 'E', 'C', 'A'])
    expect(months[1].storyCount).toBe(4)
  })

  it('counts and orders origins within the month', () => {
    const sept = digestMonths(stories)[1]
    expect(sept.origins.map((o) => [o.label, o.articles.length])).toEqual([
      ['Metanorma', 2],
      ['Mystery', 1],
      ['Tebako', 1],
    ])
    expect(sept.originCount).toBe(3)
    expect(sept.origins[0].domainId).toBe('standards')
    expect(sept.origins[0].domainName).toBe('Standards & terminology')
  })

  it('rolls origins up into product domains sorted by story count', () => {
    const sept = digestMonths(stories)[1]
    expect(sept.domains.map((d) => [d.id, d.count, d.origins.map((o) => o.label)])).toEqual([
      ['standards', 2, ['Metanorma']],
      ['infrastructure', 1, ['Tebako']],
      ['other', 1, ['Mystery']],
    ])
    expect(sept.domainCount).toBe(3)
  })

  it('bucketizes corporate news under Ribose', () => {
    const dec = digestMonths(stories)[0]
    expect(dec.domains).toHaveLength(1)
    expect(dec.domains[0].id).toBe('ribose')
    expect(dec.origins.map((o) => o.label)).toEqual(['Ribose'])
  })

  it('returns no months for an empty stream', () => {
    expect(digestMonths([])).toEqual([])
  })
})

describe('buildDigestMonth', () => {
  const stories = [
    article({ urn: 'urn:a', href: '/news/a', date: '2026-09-02', title: 'A', story: 'a', origin: 'Metanorma' }),
    article({ urn: 'urn:b', href: '/news/b', date: '2026-10-02', title: 'B', story: 'b', origin: 'Metanorma' }),
  ]

  it('selects only that month', () => {
    const sept = buildDigestMonth('2026-09', stories)
    expect(sept.month).toBe('2026-09')
    expect(sept.articles.map((a) => a.title)).toEqual(['A'])
    expect(sept.title).toBe('Across the network — September 2026')
  })

  it('returns an empty digest for a month with no stories', () => {
    const empty = buildDigestMonth('2026-11', stories)
    expect(empty.storyCount).toBe(0)
    expect(empty.origins).toEqual([])
    expect(empty.domains).toEqual([])
  })
})

describe('digestNeighbors', () => {
  const months = digestMonths([
    article({ urn: 'urn:a', href: '/news/a', date: '2026-12-01', story: 'a' }),
    article({ urn: 'urn:b', href: '/news/b', date: '2026-10-01', story: 'b' }),
    article({ urn: 'urn:c', href: '/news/c', date: '2026-09-01', story: 'c' }),
  ])

  it('links newer and older months around the current one', () => {
    const { newer, older } = digestNeighbors(months, '2026-10')
    expect(newer?.month).toBe('2026-12')
    expect(older?.month).toBe('2026-09')
  })

  it('omits missing neighbors at the ends', () => {
    expect(digestNeighbors(months, '2026-12').newer).toBeUndefined()
    expect(digestNeighbors(months, '2026-12').older?.month).toBe('2026-10')
    expect(digestNeighbors(months, '2026-09').older).toBeUndefined()
  })

  it('returns nothing for an unknown month', () => {
    expect(digestNeighbors(months, '1999-01')).toEqual({})
  })
})
