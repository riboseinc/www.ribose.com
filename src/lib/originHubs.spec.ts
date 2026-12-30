import { describe, expect, it } from 'vitest'
import { originFeedHref, originGroupFor, originGroups, originHref, originLabel, originSlug } from './originHubs'
import type { Article } from './article'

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

describe('originSlug', () => {
  it('lowercases the origin label', () => {
    expect(originSlug('Expressir')).toBe('expressir')
    expect(originSlug('PubID')).toBe('pubid')
    expect(originSlug('LutaML')).toBe('lutaml')
  })

  it('drops a host suffix (the hub origin ribose.com becomes ribose)', () => {
    expect(originSlug('ribose.com')).toBe('ribose')
    expect(originSlug('metanorma.org')).toBe('metanorma')
  })

  it('replaces spaces and punctuation with hyphens', () => {
    expect(originSlug('Ribose Inc.')).toBe('ribose-inc')
  })
})

describe('originLabel', () => {
  it('displays the hub origin as Ribose', () => {
    expect(originLabel('ribose.com')).toBe('Ribose')
  })

  it('keeps spoke origin labels verbatim', () => {
    expect(originLabel('Expressir')).toBe('Expressir')
  })
})

describe('origin links', () => {
  it('derives the origin page and feed paths from the slug', () => {
    expect(originHref('ribose.com')).toBe('/news/origin/ribose')
    expect(originHref('Expressir')).toBe('/news/origin/expressir')
    expect(originFeedHref('PubID')).toBe('/news/origin/pubid/feed.xml')
  })
})

describe('originGroups', () => {
  const riboseNew = article({ urn: 'urn:a', href: '/news/a', date: '2026-03-01', story: 'a' })
  const riboseOld = article({ urn: 'urn:b', href: '/news/b', date: '2026-01-01', story: 'b' })
  const archived = article({ urn: 'urn:c', href: '/news/c', date: '2015-01-01', story: 'c', archived: true })
  const ex1 = article({ urn: 'urn:d', href: '/news/d', date: '2026-02-01', origin: 'Expressir', story: 'd' })
  const ex2 = article({ urn: 'urn:e', href: '/news/e', date: '2026-04-01', origin: 'Expressir', story: 'e' })

  it('groups stories by origin and labels the hub Ribose', () => {
    const groups = originGroups([riboseNew, riboseOld, ex1, ex2])
    expect(groups.map((g) => g.slug)).toEqual(['expressir', 'ribose'])
    const ribose = groups.find((g) => g.slug === 'ribose')!
    expect(ribose.label).toBe('Ribose')
    expect(ribose.origin).toBe('ribose.com')
    expect(ribose.articles.map((a) => a.urn)).toEqual(['urn:a', 'urn:b'])
  })

  it('sorts each origin newest first', () => {
    const ex = originGroups([ex1, ex2]).find((g) => g.slug === 'expressir')!
    expect(ex.articles.map((a) => a.date)).toEqual(['2026-04-01', '2026-02-01'])
  })

  it('skips archived stories', () => {
    const groups = originGroups([riboseNew, archived])
    expect(groups.find((g) => g.slug === 'ribose')!.articles.map((a) => a.urn)).toEqual(['urn:a'])
    expect(originGroups([archived])).toEqual([])
  })

  it('orders groups by story count, then label', () => {
    const groups = originGroups([ex1, ex2, riboseNew])
    expect(groups.map((g) => g.slug)).toEqual(['expressir', 'ribose'])
  })
})

describe('originGroupFor', () => {
  const groups = originGroups([
    article({ urn: 'urn:a', origin: 'PubID', story: 'a' }),
    article({ urn: 'urn:b', origin: 'ribose.com', story: 'b' }),
  ])

  it('finds a group by its raw origin or its slug', () => {
    expect(originGroupFor(groups, 'PubID')?.slug).toBe('pubid')
    expect(originGroupFor(groups, 'ribose.com')?.slug).toBe('ribose')
  })

  it('returns undefined for an unknown origin', () => {
    expect(originGroupFor(groups, 'Nobody')).toBeUndefined()
  })
})
