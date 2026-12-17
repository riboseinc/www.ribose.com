// Wire adapter: projects the wire publisher's output onto Article.
import path from 'node:path'
import { DirectoryWireReader, wire, type WireArticle, type WireReader } from '../wire'
import { SITE } from '../seo'
import { cachedConvert } from '../renderCache'
import type { Article, ArticleProvenance, NewsSource } from '../article'
import {
  loadWireKeyIndex,
  verifyWireDirectory,
  type VerificationResult,
  type WireKeyIndex,
} from '../wireVerify'

const asciidoctor = (await import('asciidoctor')).default
const adoc = asciidoctor()

export interface RejectedWireItem {
  id: string
  path: string
  status: 'tampered'
  signer?: string
  keyId?: string
  reason: string
}

export interface UnverifiableWireItem {
  id: string
  path: string
  status: 'unverifiable'
  signer?: string
  keyId?: string
  reason: string
}

export interface WireImportReport {
  articles: Article[]
  rejected: RejectedWireItem[]
  unverifiable: UnverifiableWireItem[]
  summary: {
    total: number
    signed: number
    unsigned: number
    unverifiable: number
    rejected: number
  }
}

export interface ImportVerifiedWireOptions {
  reader?: WireReader
  publishDir?: string
  keys?: WireKeyIndex
  onWarn?: (message: string) => void
}

// Corrections and retractions publish a new version under the same story
// id; only the newest version is current.
function latestVersionPerStory(entries: WireArticle[]): WireArticle[] {
  const latest = new Map<string, WireArticle>()
  for (const entry of entries) {
    const current = latest.get(entry.id)
    if (!current || entry.version > current.version) latest.set(entry.id, entry)
  }
  return [...latest.values()]
}

export function importVerifiedWireArticles(
  options: ImportVerifiedWireOptions = {},
): WireImportReport {
  const keys =
    options.keys ??
    (options.publishDir
      ? loadWireKeyIndex(path.join(options.publishDir, 'keys/index.json'))
      : undefined)

  const reader =
    options.reader ??
    (options.publishDir ? new DirectoryWireReader(options.publishDir, keys) : wire())

  const warn = options.onWarn ?? ((msg: string) => console.warn(msg))

  const articles: Article[] = []
  const rejected: RejectedWireItem[] = []
  const unverifiable: UnverifiableWireItem[] = []

  const entries = latestVersionPerStory(reader.index())
  let signedCount = 0
  let unsignedCount = 0

  for (const a of entries) {
    let verification: VerificationResult
    if (options.publishDir) {
      verification = verifyWireDirectory(
        path.join(options.publishDir, a.path),
        keys ?? { keys: [] },
      )
    } else if (reader.verify) {
      verification = reader.verify(a, keys)
    } else {
      const fullPreview = reader.article(a)
      verification = fullPreview.provenance
        ? { ...fullPreview.provenance }
        : { status: 'unsigned', reason: 'no signature present' }
    }

    if (verification.status === 'tampered') {
      const reason = verification.reason ?? 'tampered artifact'
      rejected.push({
        id: a.id,
        path: a.path,
        status: 'tampered',
        signer: verification.signer,
        keyId: verification.keyId,
        reason,
      })
      warn(`[wire-verify] REJECTED tampered wire item ${a.id} (${a.path}): ${reason}`)
      continue
    }

    const full = reader.article(a)
    let provenance: ArticleProvenance
    if (verification.status === 'signed') {
      signedCount++
      provenance = {
        status: 'signed',
        signer: verification.signer,
        keyId: verification.keyId,
        signedAt: verification.signedAt,
      }
    } else if (verification.status === 'unverifiable') {
      const reason = verification.reason ?? 'unverifiable signature'
      unverifiable.push({
        id: a.id,
        path: a.path,
        status: 'unverifiable',
        signer: verification.signer,
        keyId: verification.keyId,
        reason,
      })
      warn(`[wire-verify] UNVERIFIABLE wire item ${a.id} (${a.path}): ${reason}`)
      provenance = {
        status: 'unverifiable',
        signer: verification.signer,
        keyId: verification.keyId,
        signedAt: verification.signedAt,
        reason,
      }
    } else {
      unsignedCount++
      provenance = {
        status: 'unsigned',
        reason: verification.reason ?? 'no signature present',
      }
    }

    articles.push({
      urn: a.id,
      story: a.id,
      href: `/news/${a.id.replace(/^urn:ribose:news:/, '').replace(/:/g, '-')}`,
      date: a.published ? a.published.slice(0, 10) : '',
      title: full.headline,
      subheadline: full.subheadline,
      bodyHtml: cachedConvert(adoc, 'wire', full.bodyAdoc),
      bodyAdoc: full.bodyAdoc,
      authors: full.authors,
      origin: a.originSite.replace(/-/g, '.'),
      canonical: full.canonical ?? SITE,
      lang: full.language,
      media: full.media.map((m) => ({ href: m.href, alt: m.alt, credit: m.credit })),
      dateline: full.dateline,
      provenance,
    })
  }

  return {
    articles,
    rejected,
    unverifiable,
    summary: {
      total: entries.length,
      signed: signedCount,
      unsigned: unsignedCount,
      unverifiable: unverifiable.length,
      rejected: rejected.length,
    },
  }
}

export const wireSource: NewsSource = {
  id: 'wire',
  articles(): Article[] {
    return importVerifiedWireArticles().articles
  },
}
