// Sitemap lastmod dates (#300). Pure date logic: articles carry their date
// in the slug, advisories in their frontmatter, and the derived pages
// (origin hubs, domain hubs, monthly digests) take the date of the newest
// story they include. The filesystem wiring lives in sitemapData.ts.
import { DIGEST_MONTH, domainForOrigin, monthOf } from './digest'
import { originLabel, originSlug } from './originHubs'

export interface DatedStory {
  /** ISO date YYYY-MM-DD */
  date: string
  /** origin label as carried by the news index, e.g. "ribose.com" / "Metanorma" */
  origin: string
  archived?: boolean
}

export interface DatedAdvisory {
  /** advisory slug, e.g. "ra-2021-05-30" */
  slug: string
  /** ISO date YYYY-MM-DD (frontmatter date, falling back to the slug date) */
  date: string
}

export interface SitemapDatesInput {
  stories: DatedStory[]
  advisories: DatedAdvisory[]
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** True for a real calendar date written as YYYY-MM-DD. */
export const isIsoDate = (value: string): boolean => {
  if (!ISO_DATE.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

/** Normalise a URL pathname for map lookups (no trailing slash, except root). */
export const normalizePathname = (pathname: string): string => {
  const clean = pathname.replace(/\/+$/, '')
  return clean === '' ? '/' : clean
}

const ARTICLE_PATH = /^\/news\/(?:(?:zh-hant|zh-hans)\/)?(\d{4}-\d{2}-\d{2})-[^/]+$/

/** Article pages (/news/YYYY-MM-DD-slug and the zh-hant / zh-hans editions)
 * carry their publication date in the slug. */
export const articleDateFromPath = (pathname: string): string | undefined => {
  const match = ARTICLE_PATH.exec(normalizePathname(pathname))
  return match && isIsoDate(match[1]) ? match[1] : undefined
}

export const advisoryPath = (slug: string): string => `/security/advisories/${slug}`
export const originHubPath = (origin: string): string => `/news/origin/${originSlug(origin)}`
export const domainHubPath = (domainId: string): string => `/news/domain/${domainId}`
export const digestPath = (month: string): string => `/digest/${month}`

const latest = (a: string, b: string): string => (a > b ? a : b)

/** Explicit path -> lastmod map for the pages whose date is not in their
 * own URL: advisories, origin hubs, domain hubs, monthly digests. */
export const buildSitemapDates = (input: SitemapDatesInput): Map<string, string> => {
  const dates = new Map<string, string>()
  const put = (path: string, date: string): void => {
    if (!isIsoDate(date)) return
    const current = dates.get(path)
    dates.set(path, current ? latest(current, date) : date)
  }

  for (const advisory of input.advisories) {
    if (advisory.slug) put(advisoryPath(advisory.slug), advisory.date)
  }

  for (const story of input.stories) {
    if (story.archived || !isIsoDate(story.date)) continue
    const origin = story.origin.trim()
    if (!origin) continue

    // Origin hub: newest included story of the origin (as originGroups groups it).
    const slug = originSlug(origin)
    if (slug) put(originHubPath(origin), story.date)

    // Domain hub: newest story of any origin mapped to the portfolio domain
    // (the digest's domainForOrigin mapping: Ribose bucket, suite domain, other).
    const domain = domainForOrigin(origin, originLabel(origin))
    if (domain.id) put(domainHubPath(domain.id), story.date)

    // Monthly digest: newest story of the month.
    const month = monthOf(story.date)
    if (DIGEST_MONTH.test(month)) put(digestPath(month), story.date)
  }

  return dates
}

/** The lastmod for a sitemap URL path, or undefined when the page has no
 * meaningful date. Articles derive theirs from the slug; everything else
 * comes from the explicit map. */
export const lastmodForPath = (
  pathname: string,
  dates: ReadonlyMap<string, string>,
): string | undefined => {
  const clean = normalizePathname(pathname)
  return articleDateFromPath(clean) ?? dates.get(clean)
}
