import { describe, expect, it } from 'vitest'
import type { Article } from './article'
import { articleFrontmatter, articleMarkdown } from './articleMarkdown'
import { CONTENT_LICENSE_URL } from './seo'

const article = (over: Partial<Article>): Article => ({
  urn: 'urn:ribose:news:2026-01-02:metanorma:x',
  href: '/news/2026-01-02-metanorma-x',
  date: '2026-01-02',
  title: 'A republished story',
  subheadline: 'The standfirst',
  bodyHtml: '<div class="paragraph"><p>Body <a href="https://example.org/">link</a>.</p></div>',
  authors: [{ name: 'Ribose' }, { name: 'Ronald Tse' }],
  origin: 'Metanorma',
  canonical: 'https://www.metanorma.org/blog/2026-01-02-x/',
  lang: 'en',
  story: 'urn:ribose:news:2026-01-02:metanorma:x',
  ...over,
})

describe('articleFrontmatter', () => {
  it('carries title, date, authors, origin, canonical, license and language', () => {
    expect(articleFrontmatter(article({}))).toEqual({
      title: 'A republished story',
      date: '2026-01-02',
      authors: ['Ribose', 'Ronald Tse'],
      origin: 'Metanorma',
      canonical: 'https://www.metanorma.org/blog/2026-01-02-x/',
      license: CONTENT_LICENSE_URL,
      lang: 'en',
    })
  })
})

describe('articleMarkdown', () => {
  it('emits YAML frontmatter, the title, the standfirst and the converted body', () => {
    const md = articleMarkdown(article({}))
    const [fm, rest] = md.split('\n---\n\n')
    expect(md.startsWith('---\n')).toBe(true)
    expect(fm).toContain('title: A republished story')
    expect(fm).toContain('license: https://creativecommons.org/licenses/by/4.0/')
    expect(rest).toBe('# A republished story\n\n> The standfirst\n\nBody [link](https://example.org/).\n')
  })

  it('omits the standfirst when there is none', () => {
    const md = articleMarkdown(article({ subheadline: undefined, authors: [] }))
    expect(md).toContain('# A republished story\n\nBody')
    expect(md).toContain('authors: []')
  })
})
