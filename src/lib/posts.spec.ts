import { describe, expect, it } from 'vitest'
import { posts } from './posts'

describe('posts', () => {
  it('carries the frontmatter author name as the byline', () => {
    const cna = posts.find((p) => p.lang === 'en' && p.slug === '2023-04-24-ribose-authorized-as-cna-by-cve-program')
    expect(cna?.authors).toEqual([{ name: 'Ronald Tse' }])
    expect(posts.filter((p) => p.authors.length > 0).length).toBeGreaterThan(200)
  })

  it('keeps author emails out of the published byline', () => {
    for (const post of posts) {
      for (const author of post.authors) expect(author.name).not.toContain('@')
    }
  })

  it('shares a story and slug across the English and Chinese editions', () => {
    const slug = '2023-04-24-ribose-authorized-as-cna-by-cve-program'
    const editions = posts.filter((p) => p.slug === slug)
    expect(editions.map((p) => p.lang).sort()).toEqual(['en', 'zh-hans', 'zh-hant'])
    expect(editions.every((p) => p.authors.length > 0)).toBe(true)
  })
})
