import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { originalSource } from './origin'

describe('originalSource', () => {
  it('returns the origin name, host, and original URL for a republished spoke article', () => {
    expect(originalSource({
      origin: 'Expressir',
      canonical: 'https://www.expressir.org/blog/2026-12-29-introducing-expressir/',
    })).toEqual({
      name: 'Expressir',
      host: 'expressir.org',
      href: 'https://www.expressir.org/blog/2026-12-29-introducing-expressir/',
    })
  })

  it('keeps the canonical path intact, with or without a trailing slash', () => {
    expect(originalSource({
      origin: 'Logifos',
      canonical: 'https://www.logifos.org/blog/2026-12-28-logifos-0-1-release-train',
    })?.href).toBe('https://www.logifos.org/blog/2026-12-28-logifos-0-1-release-train')
    expect(originalSource({
      origin: 'Expressir',
      canonical: 'https://www.expressir.org/blog/2026-11-11-architecture-port-train/',
    })?.href).toBe('https://www.expressir.org/blog/2026-11-11-architecture-port-train/')
  })

  it('strips a leading www from the host', () => {
    expect(originalSource({ origin: 'PubID', canonical: 'https://www.pubid.com/blog/2026-01-01-x/' })?.host).toBe('pubid.com')
    expect(originalSource({ origin: 'PubID', canonical: 'https://pubid.com/blog/2026-01-01-x/' })?.host).toBe('pubid.com')
  })

  it('returns null for ribose.com articles, which have no separate original', () => {
    expect(originalSource({ origin: 'ribose.com', canonical: 'https://www.ribose.com/news/2026-01-01-x' })).toBeNull()
  })

  it('returns null when the canonical is missing, invalid, or not http(s)', () => {
    for (const canonical of ['', 'not a url', 'mailto:press@ribose.com', '/news/2026-01-01-x']) {
      expect(originalSource({ origin: 'Expressir', canonical })).toBeNull()
    }
  })

  it('returns null when the canonical points back at the hub itself', () => {
    expect(originalSource({ origin: 'Metanorma', canonical: 'https://www.ribose.com/news/2026-01-01-x' })).toBeNull()
  })
})

describe('original-source wiring', () => {
  it('passes the original source into ArticleShell and gates the canonical on it', () => {
    const page = readFileSync(resolve(process.cwd(), 'src/pages/news/[...slug].astro'), 'utf8')
    expect(page).toContain("import { originalSource } from '../../lib/origin'")
    expect(page).toContain('const source = originalSource(article)')
    expect(page).toContain('source={source ?? undefined}')
    expect(page).toContain('authors={article.authors}')
    expect(page).toContain('canonicalHref={source ? article.canonical : undefined}')
    expect(page).not.toContain('Published at')
  })

  it('renders the origin link in the article header and after the body', () => {
    const shell = readFileSync(resolve(process.cwd(), 'src/components/ArticleShell.astro'), 'utf8')
    expect(shell).toContain('{source && <ArticleOrigin source={source} />}')
    expect(shell).toContain('<ArticleOrigin source={source} variant="card" />')
    // the byline lives in the article header, not on the origin card
    expect(shell).toContain('By {byline}')
    expect(shell).not.toContain('authors={authors}')
  })

  it('keeps the byline out of the origin card', () => {
    const card = readFileSync(resolve(process.cwd(), 'src/components/ArticleOrigin.astro'), 'utf8')
    expect(card).not.toContain('authors')
    expect(card).not.toContain('By ')
  })
})
