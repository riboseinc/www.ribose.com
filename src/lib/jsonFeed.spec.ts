import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildJsonFeed, JSON_FEED_VERSION, type JsonFeedItemInput } from './jsonFeed'

const item = (over: Partial<JsonFeedItemInput> = {}): JsonFeedItemInput => ({
  id: 'urn:ribose:news:2026-01-01:press-x',
  url: 'https://www.ribose.com/news/2026-01-01-press-x',
  title: 'A story',
  summary: 'The summary',
  datePublished: '2026-01-01',
  authors: [{ name: 'Ribose' }],
  tags: ['ribose.com'],
  contentHtml: '<p>Body</p>',
  ...over,
})

const feed = (items: JsonFeedItemInput[] = [item()]) => buildJsonFeed({
  title: 'Ribose News',
  homePageUrl: 'https://www.ribose.com/news',
  feedUrl: 'https://www.ribose.com/news/feed.json',
  description: 'News from the Ribose network.',
  authors: [{ name: 'Ribose' }],
  items,
})

describe('buildJsonFeed', () => {
  it('emits a JSON Feed 1.1 document with the feed-level fields', () => {
    const out = feed()
    expect(out.version).toBe(JSON_FEED_VERSION)
    expect(out.version).toBe('https://jsonfeed.org/version/1.1')
    expect(out.title).toBe('Ribose News')
    expect(out.home_page_url).toBe('https://www.ribose.com/news')
    expect(out.feed_url).toBe('https://www.ribose.com/news/feed.json')
    expect(out.description).toBe('News from the Ribose network.')
    expect(out.language).toBe('en')
    expect(out.authors).toEqual([{ name: 'Ribose' }])
  })

  it('projects items with id, hub URL, title, summary, RFC 3339 date, authors, tags and body', () => {
    const [out] = feed().items
    expect(out).toEqual({
      id: 'urn:ribose:news:2026-01-01:press-x',
      url: 'https://www.ribose.com/news/2026-01-01-press-x',
      title: 'A story',
      summary: 'The summary',
      date_published: '2026-01-01T00:00:00Z',
      authors: [{ name: 'Ribose' }],
      tags: ['ribose.com'],
      content_html: '<p>Body</p>',
    })
  })

  it('normalises full datetimes to UTC RFC 3339 stamps', () => {
    const out = feed([item({ datePublished: '2026-09-02T14:00:00+08:00' })])
    expect(out.items[0].date_published).toBe('2026-09-02T06:00:00Z')
  })

  it('keeps the input order (newest first from the stream)', () => {
    const out = feed([
      item({ id: 'urn:ribose:news:2026-02-01:b', datePublished: '2026-02-01' }),
      item({ id: 'urn:ribose:news:2026-01-01:a', datePublished: '2026-01-01' }),
    ])
    expect(out.items.map((i) => i.id)).toEqual([
      'urn:ribose:news:2026-02-01:b',
      'urn:ribose:news:2026-01-01:a',
    ])
  })

  it('omits feed-level authors when none are given', () => {
    const out = buildJsonFeed({
      title: 'T',
      homePageUrl: 'https://www.ribose.com/news',
      feedUrl: 'https://www.ribose.com/news/feed.json',
      description: 'D',
      items: [],
    })
    expect(out.authors).toBeUndefined()
    expect(out.language).toBe('en')
    expect(out.items).toEqual([])
  })
})

describe('JSON Feed discovery', () => {
  it('advertises /news/feed.json in the BaseLayout head', () => {
    const base = readFileSync(new URL('../layouts/Base.astro', import.meta.url), 'utf8')
    expect(base).toContain(
      '<link rel="alternate" type="application/feed+json" title="Ribose News (JSON Feed)" href="/news/feed.json" />',
    )
  })

  it('lists the JSON Feed on the feeds page', () => {
    const feeds = readFileSync(new URL('../pages/news/feeds.astro', import.meta.url), 'utf8')
    expect(feeds).toContain("href: '/news/feed.json'")
    expect(feeds).toContain('JSON Feed 1.1')
  })
})
