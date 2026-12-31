// Validates the hub's JSON outputs against the JSON Schema (draft 2020-12)
// documents served under /schemas/ (#298). The outputs are produced by the
// same builders and route handlers the build uses — no dist/ read.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import Ajv2020 from 'ajv/dist/2020.js'
import addFormats from 'ajv-formats'
import type { APIRoute } from 'astro'
import { SCHEMA_PATHS } from './apiCatalog'
import { JSON_FEED_VERSION } from './jsonFeed'
import { registryJson } from './registrySnapshot'

const SCHEMA_DRAFT = 'https://json-schema.org/draft/2020-12/schema'
const TIMEOUT = 120_000

interface Validator {
  schema: Record<string, any>
  check: ReturnType<Ajv2020['compile']>
}

const validator = (path: string): Validator => {
  const schema = JSON.parse(
    readFileSync(new URL(`../../public${path}`, import.meta.url), 'utf8'),
  ) as Record<string, any>
  const ajv = new Ajv2020({ allErrors: true, strict: true })
  addFormats(ajv)
  return { schema, check: ajv.compile(schema) }
}

const assertValid = (v: Validator, value: unknown): void => {
  const ok = v.check(value)
  expect(ok, JSON.stringify(v.check.errors, null, 2)).toBe(true)
}

const fetchRoute = async (route: APIRoute): Promise<{ res: Response; body: any }> => {
  const res = await route({} as never)
  return { res, body: await res.json() }
}

const registry = validator(SCHEMA_PATHS.registry)
const news = validator(SCHEMA_PATHS.news)
const ninjs = validator(SCHEMA_PATHS.ninjs)
const jsonfeed = validator(SCHEMA_PATHS.jsonfeed)

describe('schema documents under /schemas/', () => {
  it('are JSON Schema draft 2020-12 documents with their served $id', () => {
    for (const [path, v] of [
      [SCHEMA_PATHS.registry, registry],
      [SCHEMA_PATHS.news, news],
      [SCHEMA_PATHS.ninjs, ninjs],
      [SCHEMA_PATHS.jsonfeed, jsonfeed],
    ] as const) {
      expect(v.schema.$schema, path).toBe(SCHEMA_DRAFT)
      expect(v.schema.$id, path).toBe(`https://www.ribose.com${path}`)
      expect(v.schema.title, path).toBeTruthy()
    }
  })
})

describe('registry.json', () => {
  it('validates against /schemas/registry.schema.json', () => {
    assertValid(registry, JSON.parse(registryJson()))
  })

  it('rejects a document that breaks the snapshot contract', () => {
    const bad = { ...JSON.parse(registryJson()), suites: [{ id: 'x' }] }
    expect(registry.check(bad)).toBe(false)
  })
})

describe('news-data/news.json', () => {
  it('validates against /schemas/news.schema.json', async () => {
    const { res, body } = await fetchRoute(
      (await import('../pages/news-data/news.json')).GET,
    )
    expect(res.headers.get('content-type')).toContain('application/json')
    assertValid(news, body)
    expect(body.articles.length).toBeGreaterThan(50)
    expect(Number.isNaN(Date.parse(body.generatedAt))).toBe(false)
  }, TIMEOUT)
})

describe('news-data/feed.json (IPTC ninjs)', () => {
  it('validates against /schemas/feed-ninjs.schema.json', async () => {
    const { res, body } = await fetchRoute(
      (await import('../pages/news-data/feed.json')).GET,
    )
    expect(res.headers.get('content-type')).toContain('application/json')
    assertValid(ninjs, body)
    expect(body.items.length).toBeGreaterThan(50)
  }, TIMEOUT)
})

describe('news/feed.json (JSON Feed 1.1)', () => {
  it('validates against /schemas/feed-jsonfeed.schema.json', async () => {
    const { res, body } = await fetchRoute(
      (await import('../pages/news/feed.json')).GET,
    )
    expect(res.headers.get('content-type')).toBe('application/feed+json; charset=utf-8')
    expect(body.version).toBe(JSON_FEED_VERSION)
    assertValid(jsonfeed, body)
  }, TIMEOUT)

  it('carries at most the newest 50 stories, newest first', async () => {
    const { body } = await fetchRoute(
      (await import('../pages/news/feed.json')).GET,
    )
    expect(body.items.length).toBeLessThanOrEqual(50)
    expect(body.items.length).toBeGreaterThan(0)
    const dates = body.items.map((i: { date_published: string }) => i.date_published)
    expect([...dates].sort().reverse()).toEqual(dates)
    expect(body.feed_url).toBe('https://www.ribose.com/news/feed.json')
    expect(body.home_page_url).toBe('https://www.ribose.com/news')
    for (const item of body.items) {
      expect(item.id).toMatch(/^urn:ribose:news:/)
      expect(item.url).toMatch(/^https:\/\/www\.ribose\.com\/news\//)
      expect(item.authors[0].name).toBeTruthy()
      expect(item.tags[0]).toBeTruthy()
      expect(item.content_html.length).toBeGreaterThan(0)
    }
  }, TIMEOUT)
})
