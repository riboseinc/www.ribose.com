// RFC 9727 API catalog for the hub: an RFC 9264 linkset (JSON serialisation)
// listing the site's machine-readable resources and their descriptions.
// Served at /.well-known/api-catalog with
// `Content-Type: application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"`
// (see public/_headers). Link relations follow RFC 8631: service-desc for
// machine descriptions (the JSON Schemas under /schemas/), service-doc for
// human documentation.
import { SITE } from './seo'

export const API_CATALOG_PATH = '/.well-known/api-catalog'
export const API_CATALOG_PROFILE = 'https://www.rfc-editor.org/info/rfc9727'
export const API_CATALOG_CONTENT_TYPE = `application/linkset+json; profile="${API_CATALOG_PROFILE}"`
export const SCHEMA_CONTENT_TYPE = 'application/schema+json'

/** Paths of the JSON Schema (draft 2020-12) documents under public/schemas/. */
export const SCHEMA_PATHS = {
  registry: '/schemas/registry.schema.json',
  news: '/schemas/news.schema.json',
  ninjs: '/schemas/feed-ninjs.schema.json',
  jsonfeed: '/schemas/feed-jsonfeed.schema.json',
} as const

export interface CatalogLink {
  href: string
  type: string
  title?: string
}

export interface CatalogEntry {
  anchor: string
  'service-desc'?: CatalogLink[]
  'service-doc'?: CatalogLink[]
}

export interface ApiCatalog {
  linkset: CatalogEntry[]
}

export interface ApiCatalogInput {
  /** per-origin Atom feed paths, e.g. "/news/origin/metanorma/feed.xml" */
  originFeeds?: string[]
}

const abs = (path: string): string => new URL(path, SITE).href

const schema = (path: string, title: string): CatalogLink => ({
  href: abs(path),
  type: SCHEMA_CONTENT_TYPE,
  title,
})

const doc = (path: string, title: string, type = 'text/html'): CatalogLink => ({
  href: abs(path),
  type,
  title,
})

export const buildApiCatalog = (input: ApiCatalogInput = {}): ApiCatalog => {
  const feedsDoc = doc('/news/feeds', 'Ribose news feeds')
  const entries: CatalogEntry[] = [
    {
      anchor: abs('/news/feed.xml'),
      'service-doc': [feedsDoc],
    },
    {
      anchor: abs('/news/feed.json'),
      'service-desc': [schema(SCHEMA_PATHS.jsonfeed, 'JSON Feed 1.1 schema')],
      'service-doc': [feedsDoc],
    },
    {
      anchor: abs('/news-data/feed.json'),
      'service-desc': [schema(SCHEMA_PATHS.ninjs, 'IPTC ninjs feed schema')],
      'service-doc': [feedsDoc],
    },
    {
      anchor: abs('/news-data/news.json'),
      'service-desc': [schema(SCHEMA_PATHS.news, 'News index schema')],
      'service-doc': [feedsDoc],
    },
    {
      anchor: abs('/news-data/newsml.xml'),
      'service-doc': [feedsDoc],
    },
    {
      anchor: abs('/news/feeds.opml'),
      'service-doc': [feedsDoc],
    },
    {
      anchor: abs('/registry.json'),
      'service-desc': [schema(SCHEMA_PATHS.registry, 'Ribose portfolio registry schema')],
      'service-doc': [doc('/technologies', 'Ribose technologies')],
    },
    {
      anchor: abs('/'),
      'service-doc': [
        doc('/llms.txt', 'llms.txt — site index for LLM agents', 'text/plain'),
        doc('/llms-full.txt', 'llms-full.txt — full plain-text rendition of this site', 'text/plain'),
      ],
    },
  ]
  const origins = (input.originFeeds ?? [])
    .slice()
    .sort()
    .map((path): CatalogEntry => ({
      anchor: abs(path),
      'service-doc': [feedsDoc],
    }))
  return { linkset: [...entries, ...origins] }
}
