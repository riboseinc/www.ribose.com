import { describe, expect, it } from 'vitest'
import { buildAtomFeed, type AtomEntryInput } from './atom'
import { escapeXml, xmlDate } from './xml'

const entry = (over: Partial<AtomEntryInput> = {}): AtomEntryInput => ({
  id: 'urn:ribose:news:2026-01-01:press-x',
  title: 'A story',
  href: 'https://www.ribose.com/news/2026-01-01-press-x',
  updated: '2026-01-01',
  summary: 'The summary',
  author: 'Ribose',
  category: 'ribose.com',
  contentHtml: '<p>Body</p>',
  ...over,
})

const feed = (entries: AtomEntryInput[] = [entry()]) => buildAtomFeed({
  title: 'Ribose News',
  id: 'https://www.ribose.com/news/feed.xml',
  selfHref: 'https://www.ribose.com/news/feed.xml',
  alternateHref: 'https://www.ribose.com/news',
  entries,
})

describe('xml helpers', () => {
  it('escapes XML special characters', () => {
    expect(escapeXml('a & b <c> "d"')).toBe('a &amp; b &lt;c&gt; &quot;d&quot;')
  })

  it('normalises dates to RFC 3339 UTC stamps', () => {
    expect(xmlDate('2026-01-02')).toBe('2026-01-02T00:00:00Z')
    expect(xmlDate('2026-09-02T14:00:00+08:00')).toBe('2026-09-02T06:00:00Z')
  })
})

describe('buildAtomFeed', () => {
  it('emits a valid Atom feed with self and alternate links', () => {
    const xml = feed()
    expect(xml).toContain('<feed xmlns="http://www.w3.org/2005/Atom">')
    expect(xml).toContain('<link rel="self" type="application/atom+xml" href="https://www.ribose.com/news/feed.xml"/>')
    expect(xml).toContain('<link rel="alternate" type="text/html" href="https://www.ribose.com/news"/>')
    expect(xml).toContain('<updated>2026-01-01T00:00:00Z</updated>')
  })

  it('carries summary, author, category, absolute alternate link and escaped body content', () => {
    const xml = feed([entry({ contentHtml: '<p>Hello &amp; <b>world</b></p>' })])
    expect(xml).toContain('<link rel="alternate" type="text/html" href="https://www.ribose.com/news/2026-01-01-press-x"/>')
    expect(xml).toContain('<summary>The summary</summary>')
    expect(xml).toContain('<author><name>Ribose</name></author>')
    expect(xml).toContain('<category term="ribose.com"/>')
    expect(xml).toContain('<content type="html">&lt;p&gt;Hello &amp;amp; &lt;b&gt;world&lt;/b&gt;&lt;/p&gt;</content>')
  })

  it('adds a related link for republished stories whose canonical is on the origin site', () => {
    const xml = feed([entry({ canonical: 'https://www.expressir.org/blog/2026-01-01-press-x/' })])
    expect(xml).toContain('<link rel="related" type="text/html" href="https://www.expressir.org/blog/2026-01-01-press-x/"/>')
  })

  it('omits the related link when the canonical is the hub URL', () => {
    const xml = feed([entry({ canonical: 'https://www.ribose.com/news/2026-01-01-press-x' })])
    expect(xml).not.toContain('rel="related"')
  })

  it('derives the feed updated stamp from the newest entry', () => {
    const xml = feed([
      entry({ id: 'urn:a', updated: '2026-01-02' }),
      entry({ id: 'urn:b', updated: '2026-03-04' }),
      entry({ id: 'urn:c', updated: '2026-02-01' }),
    ])
    expect(xml).toContain('<updated>2026-03-04T00:00:00Z</updated>')
  })

  it('escapes titles, summaries and categories', () => {
    const xml = feed([entry({ title: 'A & B <c>', summary: '"quoted"', category: 'R&D' })])
    expect(xml).toContain('<title>A &amp; B &lt;c&gt;</title>')
    expect(xml).toContain('<summary>&quot;quoted&quot;</summary>')
    expect(xml).toContain('<category term="R&amp;D"/>')
  })

  it('omits optional entry elements when absent', () => {
    const xml = feed([entry({ summary: undefined, author: undefined, category: undefined, contentHtml: undefined })])
    expect(xml).not.toContain('<summary>')
    expect(xml).not.toContain('<content')
    expect(xml).not.toContain('<category')
  })
})
