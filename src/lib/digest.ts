// Monthly network digest (#283): pure grouping over the news stream. One
// month of stories, sliced by origin and rolled up into the portfolio's
// product domains; the /digest pages render exactly this data and nothing
// else (no hand-written copy).
import type { Article } from './article'
import { originGroups, type OriginGroup } from './originHubs'
import { domainById, suites, type Suite } from './registry'

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export const DIGEST_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

export const monthOf = (date: string): string => date.slice(0, 7)

export const monthLabel = (month: string): string => {
  const [year, mm] = month.split('-')
  const name = MONTH_NAMES[Number(mm) - 1]
  return name && year ? `${name} ${year}` : month
}

export const digestTitle = (month: string): string => `Across the network — ${monthLabel(month)}`
export const digestHref = (month: string): string => `/digest/${month}`

export interface DigestDomainRef {
  id: string
  name: string
}

/** A pseudo-domain for hub-originated corporate news (not a portfolio domain). */
export const RIBOSE_DOMAIN: DigestDomainRef = { id: 'ribose', name: 'Ribose' }
/** Fallback for origins whose suite/domain is not in the registry. */
export const OTHER_DOMAIN: DigestDomainRef = { id: 'other', name: 'Other products' }

export interface DigestOrigin extends OriginGroup {
  domainId: string
  domainName: string
}

export interface DigestDomain {
  id: string
  name: string
  /** stories from every origin in the group */
  count: number
  origins: DigestOrigin[]
}

export interface DigestMonth {
  month: string
  year: string
  label: string
  title: string
  href: string
  /** newest first */
  articles: Article[]
  /** largest origin first (originGroups order) */
  origins: DigestOrigin[]
  /** largest story count first, then name */
  domains: DigestDomain[]
  storyCount: number
  originCount: number
  domainCount: number
}

/** The portfolio suite an origin label names (by id or display name). */
export const suiteForOrigin = (label: string, list: readonly Suite[] = suites): Suite | undefined => {
  const key = label.trim().toLowerCase()
  if (!key) return undefined
  return list.find((s) => s.id.toLowerCase() === key || s.name.toLowerCase() === key)
}

/** Portfolio domain of an origin: Ribose hub → its own bucket, suite → its
 * domain, anything else → the "Other products" bucket. */
export const domainForOrigin = (origin: string, label: string, list: readonly Suite[] = suites): DigestDomainRef => {
  if (origin === 'ribose.com') return RIBOSE_DOMAIN
  const suite = suiteForOrigin(label, list)
  const domain = suite ? domainById(suite.domain) : undefined
  return domain ? { id: domain.id, name: domain.name } : OTHER_DOMAIN
}

const byNewest = (a: Article, b: Article): number => b.date.localeCompare(a.date)

const assembleMonth = (month: string, inMonth: Article[]): DigestMonth => {
  const articles = inMonth.slice().sort(byNewest)
  const origins: DigestOrigin[] = originGroups(articles).map((group) => {
    const domain = domainForOrigin(group.origin, group.label)
    return { ...group, domainId: domain.id, domainName: domain.name }
  })
  const byDomain = new Map<string, DigestDomain>()
  for (const origin of origins) {
    let domain = byDomain.get(origin.domainId)
    if (!domain) {
      domain = { id: origin.domainId, name: origin.domainName, count: 0, origins: [] }
      byDomain.set(origin.domainId, domain)
    }
    domain.origins.push(origin)
    domain.count += origin.articles.length
  }
  const domains = [...byDomain.values()].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name),
  )
  return {
    month,
    year: month.slice(0, 4),
    label: monthLabel(month),
    title: digestTitle(month),
    href: digestHref(month),
    articles,
    origins,
    domains,
    storyCount: articles.length,
    originCount: origins.length,
    domainCount: domains.length,
  }
}

/** One month from a list of articles (archived stories are never part of a digest). */
export const buildDigestMonth = (month: string, articles: Article[]): DigestMonth =>
  assembleMonth(month, articles.filter((a) => !a.archived && monthOf(a.date) === month))

/** Every month with non-archived stories, newest first. */
export const digestMonths = (articles: Article[]): DigestMonth[] => {
  const byMonth = new Map<string, Article[]>()
  for (const article of articles) {
    if (article.archived) continue
    const month = monthOf(article.date)
    if (!DIGEST_MONTH.test(month)) continue
    const bucket = byMonth.get(month) ?? []
    bucket.push(article)
    byMonth.set(month, bucket)
  }
  return [...byMonth.keys()]
    .sort((a, b) => b.localeCompare(a))
    .map((month) => assembleMonth(month, byMonth.get(month)!))
}

/** Adjacent months for pager links; `months` is newest first. */
export const digestNeighbors = (
  months: readonly DigestMonth[],
  month: string,
): { newer?: DigestMonth; older?: DigestMonth } => {
  const i = months.findIndex((m) => m.month === month)
  if (i === -1) return {}
  return { newer: months[i - 1], older: months[i + 1] }
}
