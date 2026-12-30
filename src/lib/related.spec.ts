import { describe, expect, it } from 'vitest'
import type { Article } from './article'
import { relatedStories } from './related'

const article = (over: Partial<Article>): Article => ({
  urn: 'urn:ribose:news:x',
  href: '/news/x',
  date: '2026-01-01',
  title: 'T',
  bodyHtml: '<p>x</p>',
  authors: [],
  origin: 'ribose.com',
  canonical: 'https://www.ribose.com/news/x',
  lang: 'en',
  story: 'x',
  ...over,
})

describe('relatedStories', () => {
  const current = article({ href: '/news/current', story: 'current', date: '2026-05-01' })
  const older = article({ href: '/news/older', story: 'older', date: '2026-04-01' })
  const newer = article({ href: '/news/newer', story: 'newer', date: '2026-06-01' })
  const translation = article({ href: '/news/zh-hant/older', story: 'older', date: '2026-04-01', lang: 'zh-hant' })
  const archived = article({ href: '/news/archived', story: 'archived', date: '2026-07-01', archived: true })
  const otherLang = article({ href: '/news/zh-hant/other', story: 'other', date: '2026-08-01', lang: 'zh-hant' })
  const spoke = article({ href: '/news/spoke', story: 'spoke', date: '2026-08-01', origin: 'Metanorma' })

  it('picks the latest other stories from the same origin and language, newest first', () => {
    const out = relatedStories(current, [older, archived, otherLang, spoke, translation, newer, current], 3)
    expect(out.map((a) => a.story)).toEqual(['newer', 'older'])
  })

  it('excludes archived posts, other languages, other origins and the current story', () => {
    const out = relatedStories(current, [archived, otherLang, spoke, translation, current])
    expect(out).toEqual([])
  })

  it('never recommends another edition of the current story', () => {
    const zhCurrent = article({ href: '/news/zh-hant/current', story: 'current', lang: 'zh-hant', date: '2026-05-01' })
    const duplicateStory = article({ href: '/news/zh-hant/current-copy', story: 'current', lang: 'zh-hant' })
    const zhOther = article({ href: '/news/zh-hant/other-cn', story: 'other-cn', lang: 'zh-hant', date: '2026-04-01' })
    const out = relatedStories(zhCurrent, [duplicateStory, zhOther, zhCurrent])
    expect(out.map((a) => a.href)).toEqual(['/news/zh-hant/other-cn'])
  })

  it('respects the limit and does not mutate the input', () => {
    const pool = [older, newer, current, ...Array.from({ length: 5 }, (_, i) => article({
      href: `/news/extra-${i}`, story: `extra-${i}`, date: `2026-0${i + 1}-15`,
    }))]
    const snapshot = [...pool]
    const out = relatedStories(current, pool, 3)
    expect(out).toHaveLength(3)
    expect(pool).toEqual(snapshot)
    expect(relatedStories(current, pool, 0)).toEqual([])
  })
})
