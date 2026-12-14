// Spoke adapter: pulls NewsML-G2 feeds from spoke sites at build time
// (cache-first) and projects their items onto Article.
// Fetches run through a bounded worker pool: 35+ indexes and hundreds of
// article packages at one-at-a-time latency made rebuilds take hours
// (#227); the pool keeps load on each CDN modest while the wall time
// tracks the slowest handful of requests rather than the request count.
import { parse as parseYaml } from 'yaml'
import { parseNewsMessage, parseNewsItem } from 'newsmlg2-ts'
import sitesYaml from '@riboseinc/wire/sites?raw'
import { cachedFetch } from '../cachedFetch'
import { mapWithConcurrency } from '../mapWithConcurrency'
import type { Article, NewsSource } from '../article'

interface SpokeSite { id: string; name: string; url: string; newsml?: string }

const SPOKE_FETCH_CONCURRENCY = Number(process.env.SPOKE_FETCH_CONCURRENCY ?? 12)

const spokeSites = (): SpokeSite[] => {
  const sites = (parseYaml(sitesYaml) as { sites?: SpokeSite[] }).sites ?? []
  return sites.filter((s) => s.newsml)
}

const stripHtmlWrapper = (xhtml: string): string =>
  xhtml.replace(/^\s*<html[^>]*>/, '').replace(/<\/html>\s*$/, '').trim()

interface IndexItem { guid: string; seg: string[]; date: string; slug: string; headline?: string; lang?: string }
interface SiteIndex { site: SpokeSite; items: IndexItem[] }

const indexItems = (site: SpokeSite, indexXml: string): SiteIndex | null => {
  let items
  try { items = parseNewsMessage(indexXml).items } catch (e) {
    console.warn(`[spoke:${site.id}] index parse failed: ${e}`)
    return null
  }
  const out: IndexItem[] = []
  for (const item of items) {
    if (!item.itemMeta.guid || item.itemMeta.pubStatus === 'withdrawn') continue
    const seg = item.itemMeta.guid.replace(/^urn:ribose:news:/, '').split(':')
    const [date, , slug] = seg
    if (!date || !slug) continue
    out.push({ guid: item.itemMeta.guid, seg, date, slug, headline: item.contentMeta?.headline, lang: item.itemMeta.lang ?? 'en' })
  }
  return { site, items: out }
}

export const spokeSource: NewsSource = {
  id: 'spoke',
  // Astro instantiates lib modules per route, so without memoization every
  // one of the ~2,300 prerendered pages re-parsed all fetched feeds. The
  // build's data is immutable, so one promise serves the whole build; a
  // dev-server restart (or the next build) clears it.
  articles(): Promise<Article[]> {
    cache ??= loadArticles().catch((e) => {
      cache = null
      throw e
    })
    return cache
  },
}

let cache: Promise<Article[]> | null = null

const loadArticles = async (): Promise<Article[]> => {
    const sites = spokeSites()
    const indexes = await mapWithConcurrency(sites, SPOKE_FETCH_CONCURRENCY, async (site): Promise<SiteIndex | null> => {
      const indexXml = await cachedFetch(site.newsml!, `newsml/${site.id}/newsml.xml`, `spoke:${site.id}`)
      if (!indexXml) return null
      return indexItems(site, indexXml)
    })

    const jobs = indexes.flatMap((ix) =>
      ix ? ix.items.map((item) => ({ ...item, site: ix.site })) : [],
    )

    const articles = await mapWithConcurrency(jobs, SPOKE_FETCH_CONCURRENCY, async (job): Promise<Article | null> => {
      const { site, seg, date, slug } = job
      const dirRel = `articles/${date}-${slug}`
      const itemXml = await cachedFetch(
        `${site.url}/news-data/${dirRel}/newsml.xml`,
        `newsml/${site.id}/${dirRel}/newsml.xml`,
        `spoke:${site.id}`,
      )
      if (!itemXml) return null
      let full
      try { full = parseNewsItem(itemXml) } catch { return null }
      let bodyHtml = full.contentMeta?.bodyXhtml ? stripHtmlWrapper(full.contentMeta.bodyXhtml) : ''
      if (!bodyHtml) return null
      bodyHtml = bodyHtml
        .replace(/(href|src)="\/(?!\/)/g, `$1="${site.url}/`)
        .replace(/<a\s+href="href=">href=<\/a>/gi, 'href&#61;')
      return {
        urn: job.guid,
        story: job.guid,
        href: `/news/${seg.join('-')}`,
        date,
        title: full.contentMeta?.headline ?? job.headline ?? slug,
        subheadline: full.contentMeta?.description,
        bodyHtml,
        authors: full.contentMeta?.by ? [{ name: full.contentMeta.by }] : [],
        origin: site.name,
        canonical: full.itemMeta.canonical ?? `${site.url}/blog/${date}-${slug}`,
        lang: job.lang ?? 'en',
      }
    })

    return articles
      .filter((a): a is Article => a !== null)
      .sort((a, b) => b.date.localeCompare(a.date))
}
