import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  API_CATALOG_CONTENT_TYPE,
  API_CATALOG_PATH,
  API_CATALOG_PROFILE,
  SCHEMA_CONTENT_TYPE,
  SCHEMA_PATHS,
  buildApiCatalog,
  type CatalogEntry,
} from './apiCatalog'
import { SITE } from './seo'

const catalog = buildApiCatalog({
  originFeeds: ['/news/origin/zeta/feed.xml', '/news/origin/alpha/feed.xml'],
})

const byAnchor = (path: string): CatalogEntry | undefined =>
  catalog.linkset.find((entry) => entry.anchor === `${SITE}${path}`)

const hrefs = (entry: CatalogEntry | undefined): string[] =>
  [...(entry?.['service-desc'] ?? []), ...(entry?.['service-doc'] ?? [])].map((l) => l.href)

describe('API catalog constants', () => {
  it('names the well-known path and the RFC 9727 media type with its profile', () => {
    expect(API_CATALOG_PATH).toBe('/.well-known/api-catalog')
    expect(API_CATALOG_PROFILE).toBe('https://www.rfc-editor.org/info/rfc9727')
    expect(API_CATALOG_CONTENT_TYPE).toBe(
      'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
    )
    expect(SCHEMA_CONTENT_TYPE).toBe('application/schema+json')
  })
})

describe('buildApiCatalog', () => {
  it('returns an RFC 9264 linkset: every entry anchors an absolute URI', () => {
    expect(Object.keys(catalog)).toEqual(['linkset'])
    expect(catalog.linkset.length).toBeGreaterThan(8)
    for (const entry of catalog.linkset) {
      expect(entry.anchor).toMatch(/^https:\/\/www\.ribose\.com\//)
      expect(() => new URL(entry.anchor)).not.toThrow()
    }
  })

  it('lists every machine-readable resource of the hub as an anchor or link target', () => {
    const resources = [
      '/news/feed.xml',
      '/news/feed.json',
      '/news-data/feed.json',
      '/news-data/news.json',
      '/news-data/newsml.xml',
      '/news/feeds.opml',
      '/registry.json',
      '/llms.txt',
      '/schemas/registry.schema.json',
      '/schemas/news.schema.json',
      '/schemas/feed-ninjs.schema.json',
      '/schemas/feed-jsonfeed.schema.json',
    ]
    const listed = new Set([
      ...catalog.linkset.map((entry) => entry.anchor),
      ...catalog.linkset.flatMap(hrefs),
    ])
    for (const path of resources) expect(listed, path).toContain(`${SITE}${path}`)
  })

  it('describes each JSON resource with its JSON Schema via service-desc', () => {
    for (const [path, schema] of [
      ['/registry.json', SCHEMA_PATHS.registry],
      ['/news-data/news.json', SCHEMA_PATHS.news],
      ['/news-data/feed.json', SCHEMA_PATHS.ninjs],
      ['/news/feed.json', SCHEMA_PATHS.jsonfeed],
    ] as const) {
      const desc = byAnchor(path)?.['service-desc'] ?? []
      expect(desc, path).toHaveLength(1)
      expect(desc[0].href).toBe(`${SITE}${schema}`)
      expect(desc[0].type).toBe(SCHEMA_CONTENT_TYPE)
    }
  })

  it('links human documentation via service-doc and omits status', () => {
    for (const path of ['/news/feed.xml', '/news-data/newsml.xml', '/news/feeds.opml', '/news/feed.json']) {
      const docs = byAnchor(path)?.['service-doc'] ?? []
      expect(docs.length, path).toBe(1)
      expect(docs[0].href).toBe(`${SITE}/news/feeds`)
      expect(docs[0].type).toBe('text/html')
    }
    for (const entry of catalog.linkset) {
      expect(entry).not.toHaveProperty('status')
    }
  })

  it('lists one entry per origin feed, sorted for deterministic output', () => {
    const originAnchors = catalog.linkset
      .map((entry) => entry.anchor)
      .filter((anchor) => anchor.includes('/news/origin/'))
    expect(originAnchors).toEqual([
      `${SITE}/news/origin/alpha/feed.xml`,
      `${SITE}/news/origin/zeta/feed.xml`,
    ])
    for (const anchor of originAnchors) {
      const entry = catalog.linkset.find((e) => e.anchor === anchor)!
      expect(entry['service-doc']?.[0].href).toBe(`${SITE}/news/feeds`)
    }
  })

  it('is deterministic and defaults to the hub resources when no origins are supplied', () => {
    expect(JSON.stringify(buildApiCatalog())).toBe(JSON.stringify(buildApiCatalog()))
    expect(buildApiCatalog().linkset.some((e) => e.anchor.includes('/news/origin/'))).toBe(false)
  })
})

describe('public/_headers', () => {
  it('serves the catalog as an RFC 9727 linkset and the schemas as JSON Schema', () => {
    const headers = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8')
    expect(headers).toContain(
      '/.well-known/api-catalog\n  Content-Type: application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
    )
    expect(headers).toContain('/schemas/*\n  Content-Type: application/schema+json')
  })

  it('serves the Atom feeds and the JSON Feed with their registered media types', () => {
    const headers = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8')
    expect(headers).toContain('/news/feed.xml\n  Content-Type: application/atom+xml; charset=utf-8')
    expect(headers).toContain('/news-data/feed.xml\n  Content-Type: application/atom+xml; charset=utf-8')
    expect(headers).toContain('/news/origin/:origin/feed.xml\n  Content-Type: application/atom+xml; charset=utf-8')
    expect(headers).toContain('/news/domain/:domain/feed.xml\n  Content-Type: application/atom+xml; charset=utf-8')
    expect(headers).toContain('/news/feed.json\n  Content-Type: application/feed+json; charset=utf-8')
  })
})
