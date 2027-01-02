import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildMergedPostRedirects } from './mergedPosts'
import { posts } from './posts'

const DATA = new URL('../../data/merged-post-redirects.json', import.meta.url)
const merged = JSON.parse(readFileSync(DATA, 'utf8')) as Record<string, Record<string, string>>

const dirOf = (lang: string) => (lang === 'en' ? 'src/content/posts' : `src/content/posts-${lang}`)
const fileUrl = (rel: string) => new URL(`../../${rel}`, import.meta.url)

describe('buildMergedPostRedirects', () => {
  it('redirects every URL form of a retired post to its survivor', () => {
    const { redirects, targets } = buildMergedPostRedirects({
      en: { '2014-01-02-old-slug': '2014-01-03-press-new-slug' },
      'zh-hant': { '2013-05-06-old-zh': '2013-05-06-new-zh' },
    })
    expect(redirects).toEqual({
      '/news/2014-01-02-old-slug': '/news/2014-01-03-press-new-slug',
      '/news/2014-01-02/old-slug': '/news/2014-01-03-press-new-slug',
      '/blog/2014-01-02/old-slug': '/news/2014-01-03-press-new-slug',
      '/news/zh-hant/2013-05-06-old-zh': '/news/zh-hant/2013-05-06-new-zh',
      '/news/zh-hant/2013-05-06/old-zh': '/news/zh-hant/2013-05-06-new-zh',
      '/zh-hant/blog/2013-05-06/old-zh': '/news/zh-hant/2013-05-06-new-zh',
    })
    expect(targets.get('/news/2014-01-02-old-slug')).toBe('/news/2014-01-03-press-new-slug')
  })

  it('keeps an absolute survivor target in another language', () => {
    const { redirects } = buildMergedPostRedirects({
      'zh-hant': { '2014-01-02-old-zh': '/news/2014-01-03-press-new-slug' },
    })
    expect(redirects['/news/zh-hant/2014-01-02-old-zh']).toBe('/news/2014-01-03-press-new-slug')
    expect(redirects['/zh-hant/blog/2014-01-02/old-zh']).toBe('/news/2014-01-03-press-new-slug')
  })
})

describe('merged duplicate posts', () => {
  for (const [lang, map] of Object.entries(merged)) {
    it(`${lang}: every retired post is gone from the live stream and its survivor exists`, () => {
      for (const [from, to] of Object.entries(map)) {
        expect(existsSync(fileUrl(`${dirOf(lang)}/${from}.adoc`)), `${from} live`).toBe(false)
        const survivor = to.startsWith('/')
          ? `src/content/posts/${to.replace(/^\/news\//, '')}.adoc`
          : `${dirOf(lang)}/${to}.adoc`
        expect(existsSync(fileUrl(survivor)), `${from} -> ${to} survivor exists`).toBe(true)
        // Either the retired post is archived, or it was a translation that
        // now lives under the survivor's slug.
        const archived = existsSync(fileUrl(`${dirOf(lang)}-retired/${from}.adoc`))
        const translated = existsSync(fileUrl(`${dirOf(lang)}/${to}.adoc`))
        expect(archived || translated, `${from} archived or translated again`).toBe(true)
      }
    })
  }

  it('leaves no duplicate titles in the live feeds', () => {
    for (const lang of ['en', 'zh-hant', 'zh-hans'] as const) {
      const titles = new Map<string, string[]>()
      for (const post of posts.filter((p) => p.lang === lang)) {
        const key = post.title.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ').trim()
        titles.set(key, [...(titles.get(key) ?? []), post.slug])
      }
      const dups = [...titles.entries()].filter(([, slugs]) => slugs.length > 1)
      expect(dups, lang).toEqual([])
    }
  })
})
