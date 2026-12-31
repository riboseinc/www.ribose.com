import { describe, expect, it } from 'vitest'
import {
  articleDateFromPath,
  buildSitemapDates,
  isIsoDate,
  lastmodForPath,
  normalizePathname,
  type SitemapDatesInput,
} from './sitemapDates'

describe('isIsoDate', () => {
  it('accepts real calendar dates and rejects invalid ones', () => {
    expect(isIsoDate('2026-12-26')).toBe(true)
    expect(isIsoDate('2024-02-29')).toBe(true)
    expect(isIsoDate('2026-02-30')).toBe(false)
    expect(isIsoDate('2026-13-01')).toBe(false)
    expect(isIsoDate('2026-1-1')).toBe(false)
    expect(isIsoDate('not-a-date')).toBe(false)
  })
})

describe('articleDateFromPath', () => {
  it('reads the date from the article slug in every edition', () => {
    expect(articleDateFromPath('/news/2026-03-01-cna')).toBe('2026-03-01')
    expect(articleDateFromPath('/news/zh-hant/2026-03-01-cna')).toBe('2026-03-01')
    expect(articleDateFromPath('/news/zh-hans/2026-03-01-cna')).toBe('2026-03-01')
    expect(articleDateFromPath('/news/2026-03-01-cna/')).toBe('2026-03-01')
  })

  it('ignores non-article news routes and invalid dates', () => {
    expect(articleDateFromPath('/news')).toBeUndefined()
    expect(articleDateFromPath('/news/feed.xml')).toBeUndefined()
    expect(articleDateFromPath('/news/feeds')).toBeUndefined()
    expect(articleDateFromPath('/news/origin/metanorma')).toBeUndefined()
    expect(articleDateFromPath('/news/domain/standards')).toBeUndefined()
    expect(articleDateFromPath('/news/2026-13-01-bad-date')).toBeUndefined()
    expect(articleDateFromPath('/news/2026-03-01')).toBeUndefined()
    expect(articleDateFromPath('/news-data/news.json')).toBeUndefined()
  })
})

describe('normalizePathname', () => {
  it('strips trailing slashes but keeps the root', () => {
    expect(normalizePathname('/news/origin/ribose/')).toBe('/news/origin/ribose')
    expect(normalizePathname('/')).toBe('/')
    expect(normalizePathname('')).toBe('/')
  })
})

const input: SitemapDatesInput = {
  stories: [
    { date: '2026-03-01', origin: 'Metanorma' },
    { date: '2026-04-15', origin: 'Metanorma' },
    { date: '2026-02-20', origin: 'ribose.com' },
    { date: '2013-01-05', origin: 'ribose.com', archived: true },
    { date: '2026-04-02', origin: 'FooBar' },
    { date: '', origin: 'Metanorma' },
  ],
  advisories: [{ slug: 'ra-2026-12-26', date: '2026-12-26' }],
}

const dates = buildSitemapDates(input)

describe('buildSitemapDates', () => {
  it('dates origin hubs from their newest non-archived story', () => {
    expect(dates.get('/news/origin/metanorma')).toBe('2026-04-15')
    expect(dates.get('/news/origin/ribose')).toBe('2026-02-20')
    expect(dates.get('/news/origin/foobar')).toBe('2026-04-02')
  })

  it('dates domain hubs from the newest story of the origins mapped to the domain', () => {
    // digest.domainForOrigin: suite origins map to their portfolio domain,
    // ribose.com to the Ribose bucket, unknown origins to "other".
    expect(dates.get('/news/domain/standards')).toBe('2026-04-15')
    expect(dates.get('/news/domain/ribose')).toBe('2026-02-20')
    expect(dates.get('/news/domain/other')).toBe('2026-04-02')
  })

  it('dates monthly digests from the newest story of the month', () => {
    expect(dates.get('/digest/2026-03')).toBe('2026-03-01')
    expect(dates.get('/digest/2026-04')).toBe('2026-04-15')
    expect(dates.get('/digest/2026-02')).toBe('2026-02-20')
    // archived stories are not part of a digest
    expect(dates.get('/digest/2013-01')).toBeUndefined()
  })

  it('dates advisories from their frontmatter date', () => {
    expect(dates.get('/security/advisories/ra-2026-12-26')).toBe('2026-12-26')
  })

  it('ignores invalid dates and skips advisories without one', () => {
    const out = buildSitemapDates({
      stories: [{ date: '2026-02-30', origin: 'Metanorma' }],
      advisories: [{ slug: 'ra-2026-01-01', date: '' }],
    })
    expect(out.size).toBe(0)
  })
})

describe('lastmodForPath', () => {
  it('resolves article and edition paths from the slug date', () => {
    expect(lastmodForPath('/news/2026-03-01-cna', dates)).toBe('2026-03-01')
    expect(lastmodForPath('/news/zh-hant/2026-03-01-cna', dates)).toBe('2026-03-01')
    expect(lastmodForPath('/news/zh-hans/2026-03-01-cna', dates)).toBe('2026-03-01')
  })

  it('resolves origin, domain, digest, and advisory paths from the map', () => {
    expect(lastmodForPath('/news/origin/metanorma', dates)).toBe('2026-04-15')
    expect(lastmodForPath('/news/origin/metanorma/', dates)).toBe('2026-04-15')
    expect(lastmodForPath('/news/domain/standards', dates)).toBe('2026-04-15')
    expect(lastmodForPath('/digest/2026-04', dates)).toBe('2026-04-15')
    expect(lastmodForPath('/security/advisories/ra-2026-12-26', dates)).toBe('2026-12-26')
  })

  it('leaves pages without a meaningful date unchanged', () => {
    for (const path of ['/', '/news', '/digest', '/news/feeds', '/network', '/technologies/metanorma', '/security/advisories']) {
      expect(lastmodForPath(path, dates), path).toBeUndefined()
    }
  })
})
