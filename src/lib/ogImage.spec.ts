import { describe, expect, it } from 'vitest'
import { OG_DEFAULT, OG_PAGES, ogImageFor, ogSegment } from './ogImage'

describe('ogImageFor', () => {
  it('maps standalone pages to their dedicated cards', () => {
    expect(ogImageFor('/')).toBe('/og/pages/home.png')
    expect(ogImageFor('/company')).toBe('/og/pages/company.png')
    expect(ogImageFor('/network')).toBe('/og/pages/network.png')
    expect(ogImageFor('/news')).toBe('/og/pages/news.png')
  })

  it('maps English news articles to /og/news/<slug>.png', () => {
    expect(ogImageFor('/news/2026-12-31-selagraph-selagraph-0-0-16'))
      .toBe('/og/news/2026-12-31-selagraph-selagraph-0-0-16.png')
  })

  it('sanitizes slug characters that are awkward in filenames', () => {
    expect(ogImageFor('/news/2022-12-13-ribose-bs-202000:2022-annual')).toBe('/og/news/2022-12-13-ribose-bs-202000-2022-annual.png')
    expect(ogSegment('a:b c')).toBe('a-b-c')
  })

  it('maps origin hubs, suites and platforms', () => {
    expect(ogImageFor('/news/origin/expressir')).toBe('/og/origins/expressir.png')
    expect(ogImageFor('/technologies/metanorma')).toBe('/og/technologies/metanorma.png')
    expect(ogImageFor('/platforms/metanorma')).toBe('/og/platforms/metanorma.png')
  })

  it('handles trailing slashes and query strings', () => {
    expect(ogImageFor('/technologies/metanorma/')).toBe('/og/technologies/metanorma.png')
    expect(ogImageFor('/?ref=og')).toBe('/og/pages/home.png')
    expect(ogImageFor('/technologies/metanorma?x=1')).toBe('/og/technologies/metanorma.png')
  })

  it('keeps the default card for translation editions (no CJK glyphs in the card font)', () => {
    expect(ogImageFor('/news/zh-hant/2012-05-28-ribose-is-now-in-private-beta')).toBe(OG_DEFAULT)
    expect(ogImageFor('/news/zh-hans/2012-05-28-ribose-is-now-in-private-beta')).toBe(OG_DEFAULT)
  })

  it('falls back to the default card for unmapped paths', () => {
    expect(ogImageFor('/news/feeds')).toBe(OG_DEFAULT)
    expect(ogImageFor('/news/origin/metanorma/feed.xml')).toBe(OG_DEFAULT)
    expect(ogImageFor('/technologies/metanorma/extra')).toBe(OG_DEFAULT)
    expect(ogImageFor('/404')).toBe(OG_DEFAULT)
    expect(ogImageFor('/privacy')).toBe(OG_DEFAULT)
  })

  it('every standalone page maps to a unique /og/ PNG', () => {
    const images = OG_PAGES.map((p) => p.image)
    expect(new Set(images).size).toBe(images.length)
    for (const page of OG_PAGES) {
      expect(ogImageFor(page.path)).toBe(page.image)
      expect(page.image).toMatch(/^\/og\/pages\/[a-z0-9-]+\.png$/)
    }
  })
})
