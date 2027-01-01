import { describe, expect, it } from 'vitest'
import type { Article } from './article'
import { hreflangAlternates, hreflangOf, languageName, storyEditions, newsIndexAlternates } from './editions'

const article = (over: Partial<Article>): Article => ({
  urn: 'urn:ribose:news:2026-03-01-cna',
  href: '/news/2026-03-01-cna',
  date: '2026-03-01',
  title: 'T',
  bodyHtml: '<p>x</p>',
  authors: [],
  origin: 'ribose.com',
  canonical: 'https://www.ribose.com/news/2026-03-01-cna',
  lang: 'en',
  story: '2026-03-01-cna',
  ...over,
})

const en = article({})
const zhHant = article({
  urn: 'urn:ribose:news:zh-hant/2026-03-01-cna',
  href: '/news/zh-hant/2026-03-01-cna',
  lang: 'zh-hant',
  canonical: 'https://www.ribose.com/news/zh-hant/2026-03-01-cna',
})
const zhHans = article({
  urn: 'urn:ribose:news:zh-hans/2026-03-01-cna',
  href: '/news/zh-hans/2026-03-01-cna',
  lang: 'zh-hans',
  canonical: 'https://www.ribose.com/news/zh-hans/2026-03-01-cna',
})
const other = article({ urn: 'urn:ribose:news:2026-03-02-x', href: '/news/2026-03-02-x', story: '2026-03-02-x', date: '2026-03-02' })

describe('languageName', () => {
  it('names the site languages in their own script', () => {
    expect(languageName('en')).toBe('English')
    expect(languageName('zh-hant')).toBe('繁體中文')
    expect(languageName('zh-hans')).toBe('简体中文')
    expect(languageName('xx')).toBe('xx')
  })
})

describe('hreflangOf', () => {
  it('title-cases the script subtag', () => {
    expect(hreflangOf('zh-hant')).toBe('zh-Hant')
    expect(hreflangOf('zh-hans')).toBe('zh-Hans')
    expect(hreflangOf('en')).toBe('en')
  })
})

describe('storyEditions', () => {
  it('lists every edition of the story, English first, marking the current one', () => {
    const editions = storyEditions(zhHant, [other, zhHans, zhHant, en])
    expect(editions).toEqual([
      { lang: 'en', href: '/news/2026-03-01-cna', current: false },
      { lang: 'zh-hans', href: '/news/zh-hans/2026-03-01-cna', current: false },
      { lang: 'zh-hant', href: '/news/zh-hant/2026-03-01-cna', current: true },
    ])
  })

  it('includes the current article even when it is missing from the list', () => {
    expect(storyEditions(zhHant, [other])).toEqual([
      { lang: 'zh-hant', href: '/news/zh-hant/2026-03-01-cna', current: true },
    ])
  })

  it('leaves single-edition stories alone', () => {
    expect(storyEditions(other, [other, en, zhHant])).toEqual([
      { lang: 'en', href: '/news/2026-03-02-x', current: true },
    ])
  })
})

describe('hreflangAlternates', () => {
  it('returns undefined for a single edition so the head keeps its x-default', () => {
    expect(hreflangAlternates(storyEditions(other, [other, en]))).toBeUndefined()
  })

  it('emits one alternate per edition plus x-default pointing at English', () => {
    const alternates = hreflangAlternates(storyEditions(zhHant, [zhHant, zhHans, en]))
    expect(alternates).toEqual([
      { hreflang: 'en', href: 'https://www.ribose.com/news/2026-03-01-cna' },
      { hreflang: 'zh-Hans', href: 'https://www.ribose.com/news/zh-hans/2026-03-01-cna' },
      { hreflang: 'zh-Hant', href: 'https://www.ribose.com/news/zh-hant/2026-03-01-cna' },
      { hreflang: 'x-default', href: 'https://www.ribose.com/news/2026-03-01-cna' },
    ])
  })

  it('falls back to the first edition for x-default when there is no English edition', () => {
    const pair = [zhHant, zhHans]
    const alternates = hreflangAlternates(storyEditions(zhHant, pair))
    expect(alternates?.find((a) => a.hreflang === 'x-default')?.href).toBe(
      'https://www.ribose.com/news/zh-hans/2026-03-01-cna',
    )
  })
})

describe('newsIndexAlternates', () => {
  it('clusters the three news indexes with English as x-default', () => {
    expect(newsIndexAlternates()).toEqual([
      { hreflang: 'en', href: 'https://www.ribose.com/news' },
      { hreflang: 'zh-Hant', href: 'https://www.ribose.com/news/zh-hant' },
      { hreflang: 'zh-Hans', href: 'https://www.ribose.com/news/zh-hans' },
      { hreflang: 'x-default', href: 'https://www.ribose.com/news' },
    ])
  })
})
