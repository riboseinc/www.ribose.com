import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import wireIndex from '@riboseinc/wire'
import { parse as parseYaml } from 'yaml'
import type { ArticleProvenance } from './article'
import { loadWireKeyIndex, verifyWireDirectory, type VerificationResult, type WireKeyIndex } from './wireVerify'

// The wire reader contract. LocalAdapter consumes the published wire
// output inlined at build time from the @riboseinc/wire package; the
// HTTP adapter at cutover implements the same interface against the
// live news host -- pages never change.
export interface WireArticle {
  id: string; version: number; status: string; headline: string
  language: string; originSite: string; canonical: string; path: string
  published: string | null; subjects: string[]; topics: string[]
}
export interface WireArticleFull extends WireArticle {
  subheadline?: string
  bodyAdoc: string
  authors: { name: string }[]
  media: { id: string; href: string; credit?: string; alt?: string }[]
  dateline?: { place?: string; country?: string; date?: string }
  provenance?: ArticleProvenance
}
export interface WireReader {
  index(): WireArticle[]
  article(entry: WireArticle): WireArticleFull
  verify?(entry: WireArticle, keys?: WireKeyIndex): VerificationResult
}

const fullIndex = wireIndex as { generatedAt: string; articles: WireArticleFull[] }
const articleByPath = new Map(fullIndex.articles.map((a) => [a.path, a]))

function resolveLocalWirePublishDir(): string | null {
  const candidate = path.resolve(process.cwd(), 'node_modules/@riboseinc/wire/publish')
  return existsSync(candidate) ? candidate : null
}

export class LocalWireReader implements WireReader {
  readonly #publishDir: string | null
  #cachedKeys?: WireKeyIndex

  constructor(publishDir: string | null = resolveLocalWirePublishDir()) {
    this.#publishDir = publishDir
  }

  index(): WireArticle[] {
    return fullIndex.articles
  }

  article(entry: WireArticle): WireArticleFull {
    const full = articleByPath.get(entry.path)
    if (!full) throw new Error(`wire article missing for ${entry.id}`)
    return {
      ...full,
      media: full.media.map((m) => ({
        ...m,
        href: `/news-data/${entry.path.replace(/\/$/, '')}/${m.href}`.replace(/\/+/g, '/'),
      })),
    }
  }

  verify(entry: WireArticle, keys?: WireKeyIndex): VerificationResult {
    if (this.#publishDir) {
      const articleDir = path.join(this.#publishDir, entry.path)
      if (existsSync(articleDir)) {
        const resolvedKeys =
          keys ??
          (this.#cachedKeys ??= loadWireKeyIndex(
            path.join(this.#publishDir, 'keys/index.json'),
          ))
        return verifyWireDirectory(articleDir, resolvedKeys)
      }
    }
    const full = articleByPath.get(entry.path)
    return full?.provenance
      ? { ...full.provenance }
      : { status: 'unsigned', reason: 'no signature present' }
  }
}

export const wire = (): WireReader => new LocalWireReader()

// HTTP reader for cutover: downloads the published news files over
// plain HTTPS, caching into the consumer's working directory (the
// package never writes into itself). Pages switch to it by selecting
// `WIRE_SOURCE=<url>` at build time; rendering code is unchanged.
import { cachedFetch } from './cachedFetch'

export class HttpWireReader {
  readonly #base: string

  constructor(baseUrl: string) {
    this.#base = baseUrl.replace(/\/$/, '')
  }

  async #fetchCached(rel: string): Promise<string> {
    const body = await cachedFetch(
      `${this.#base}/${rel.replace(/^\//, '')}`,
      rel.replace(/^\//, '').replace(/\//g, '__'),
      'wire',
    )
    if (body === null) throw new Error(`wire fetch failed: ${rel}`)
    return body
  }

  async index(): Promise<WireArticle[]> {
    const parsed = JSON.parse(await this.#fetchCached('/news.json')) as { articles: WireArticle[] }
    return parsed.articles
  }

  async article(entry: WireArticle): Promise<WireArticleFull> {
    const envelope = parseYaml(await this.#fetchCached(`/${entry.path}item.yaml`)) as any
    const bodyAdoc = await this.#fetchCached(`/${entry.path}body.adoc`)
    return {
      ...entry,
      subheadline: envelope.subheadline?.content,
      bodyAdoc,
      authors: envelope.authors ?? [],
      media: (envelope.media ?? []).map((m: any) => ({
        id: m.id, href: `${this.#base}/${entry.path}${m.href}`, credit: m.credit, alt: m.altText?.content,
      })),
      dateline: envelope.dateline,
    }
  }
}

export class DirectoryWireReader implements WireReader {
  readonly #publishDir: string
  readonly #keys: WireKeyIndex
  readonly #entries: WireArticle[]
  readonly #byPath: Map<string, WireArticleFull>

  constructor(publishDir: string, keys?: WireKeyIndex) {
    this.#publishDir = publishDir
    this.#keys = keys ?? loadWireKeyIndex(path.join(publishDir, 'keys/index.json'))

    const indexFullPath = path.join(publishDir, 'index-full.json')
    const newsJsonPath = path.join(publishDir, 'news.json')
    if (existsSync(indexFullPath)) {
      const parsed = JSON.parse(readFileSync(indexFullPath, 'utf8')) as {
        articles: WireArticleFull[]
      }
      this.#entries = parsed.articles
      this.#byPath = new Map(parsed.articles.map((a) => [a.path, a]))
    } else if (existsSync(newsJsonPath)) {
      const parsed = JSON.parse(readFileSync(newsJsonPath, 'utf8')) as {
        articles: WireArticle[]
      }
      this.#entries = parsed.articles
      this.#byPath = new Map()
    } else {
      throw new Error(`wire publish index not found in ${publishDir}`)
    }
  }

  index(): WireArticle[] {
    return this.#entries
  }

  article(entry: WireArticle): WireArticleFull {
    const inlined = this.#byPath.get(entry.path)
    if (inlined && typeof inlined.bodyAdoc === 'string') {
      return {
        ...inlined,
        media: (inlined.media ?? []).map((m) => ({
          ...m,
          href: `/news-data/${entry.path.replace(/\/$/, '')}/${m.href}`.replace(/\/+/g, '/'),
        })),
      }
    }

    const articleDir = path.join(this.#publishDir, entry.path)
    const envelope = parseYaml(readFileSync(path.join(articleDir, 'item.yaml'), 'utf8')) as any
    const bodyAdoc = readFileSync(path.join(articleDir, 'body.adoc'), 'utf8')
    return {
      ...entry,
      subheadline: envelope.subheadline?.content,
      bodyAdoc,
      authors: envelope.authors ?? [],
      media: (envelope.media ?? []).map((m: any) => ({
        id: m.id,
        href: `/news-data/${entry.path.replace(/\/$/, '')}/${m.href}`.replace(/\/+/g, '/'),
        credit: m.credit,
        alt: m.altText?.content,
      })),
      dateline: envelope.dateline,
    }
  }

  verify(entry: WireArticle, keys?: WireKeyIndex): VerificationResult {
    return verifyWireDirectory(
      path.join(this.#publishDir, entry.path),
      keys ?? this.#keys,
    )
  }
}
