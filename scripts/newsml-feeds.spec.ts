import { describe, expect, it } from 'vitest'
import {
  loadWireSites,
  isCheckableSite,
  selectSites,
  countNewsItems,
  evaluateFeed,
} from './newsml-feeds.mjs'

describe('isCheckableSite', () => {
  it('accepts entries with a non-empty newsml URL and rejects those without', () => {
    expect(isCheckableSite({ id: 'metanorma-org', newsml: 'https://www.metanorma.org/news-data/newsml.xml' })).toBe(true)
    expect(isCheckableSite({ id: 'ribose-com' })).toBe(false)
    expect(isCheckableSite({ id: 'empty', newsml: '   ' })).toBe(false)
    expect(isCheckableSite(null)).toBe(false)
  })
})

describe('selectSites', () => {
  const sample = [
    { id: 'ribose-com', name: 'Ribose' },
    { id: 'metanorma-org', name: 'Metanorma', newsml: 'https://www.metanorma.org/news-data/newsml.xml' },
    { id: 'lutaml', name: 'LutaML', newsml: 'https://lutaml.github.io/news-data/newsml.xml' },
  ]

  it('filters to checkable sites when no --only filter is given', () => {
    expect(selectSites(sample).map((s) => s.id)).toEqual(['metanorma-org', 'lutaml'])
  })

  it('matches comma-separated ids or names and throws on unknown names', () => {
    expect(selectSites(sample, ' lutaml , Metanorma ').map((s) => s.id)).toEqual(['metanorma-org', 'lutaml'])
    expect(() => selectSites(sample, 'ribose-com')).toThrow(/ribose-com/)
  })
})

describe('countNewsItems', () => {
  it('counts <newsItem> elements without matching <newsItemRef> or empty input', () => {
    const xml = `
      <newsMessage xmlns="http://iptc.org/std/nar/2006-10-01/">
        <itemSet>
          <newsItem guid="urn:ribose:news:1"><itemMeta><newsItemRef /></itemMeta></newsItem>
          <newsItem guid="urn:ribose:news:2" />
        </itemSet>
      </newsMessage>
    `
    expect(countNewsItems(xml)).toBe(2)
    expect(countNewsItems('')).toBe(0)
    expect(countNewsItems('<newsMessage><itemSet /></newsMessage>')).toBe(0)
  })
})

describe('evaluateFeed', () => {
  it('requires HTTP 200 and at least one <newsItem>', () => {
    expect(evaluateFeed({ status: 200, body: '<newsItem guid="a" />' })).toEqual({
      ok: true,
      count: 1,
      reason: null,
    })
    expect(evaluateFeed({ status: 404, body: '<newsItem guid="a" />' })).toEqual({
      ok: false,
      count: 0,
      reason: 'HTTP 404',
    })
    expect(evaluateFeed({ status: 200, body: '<newsMessage />' })).toEqual({
      ok: false,
      count: 0,
      reason: '0 items',
    })
  })
})

describe('loadWireSites', () => {
  it('loads checkable sites from @riboseinc/wire/sites', () => {
    const sites = loadWireSites()
    expect(sites.length).toBeGreaterThan(0)
    expect(sites.some(isCheckableSite)).toBe(true)
  })
})
