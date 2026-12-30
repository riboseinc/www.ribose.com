// Origin hubs: every spoke site's stories on the hub, grouped by the
// article's origin label. One slug namespace shared by the origin page
// (/news/origin/<slug>), its Atom feed (/news/origin/<slug>/feed.xml), the
// network directory and the product pages.
import type { Article } from './article'

export interface OriginGroup {
  slug: string
  /** raw origin value carried by index articles, e.g. "ribose.com" / "Expressir" */
  origin: string
  /** display label, e.g. "Ribose" / "Expressir" */
  label: string
  /** newest first */
  articles: Article[]
}

const ORIGIN_LABELS: Record<string, string> = { 'ribose.com': 'Ribose' }

export const originLabel = (origin: string): string => ORIGIN_LABELS[origin] ?? origin

/** URL slug for an origin: lowercased, host suffixes dropped
 * (`Expressir` → `expressir`, `PubID` → `pubid`, `ribose.com` → `ribose`). */
export const originSlug = (origin: string): string => {
  const base = origin.trim().toLowerCase().replace(/\.(com|org|net|io|dev|app)$/, '')
  return base.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

export const originHref = (origin: string): string => `/news/origin/${originSlug(origin)}`
export const originFeedHref = (origin: string): string => `${originHref(origin)}/feed.xml`

/** Group index articles by origin, skipping archive posts. Groups are
 * ordered by story count (largest first), then by label. */
export const originGroups = (articles: Article[]): OriginGroup[] => {
  const bySlug = new Map<string, OriginGroup>()
  for (const article of articles) {
    if (article.archived) continue
    const slug = originSlug(article.origin)
    if (!slug) continue
    let group = bySlug.get(slug)
    if (!group) {
      group = { slug, origin: article.origin, label: originLabel(article.origin), articles: [] }
      bySlug.set(slug, group)
    }
    group.articles.push(article)
  }
  for (const group of bySlug.values()) {
    group.articles.sort((a, b) => b.date.localeCompare(a.date))
  }
  return [...bySlug.values()].sort(
    (a, b) => b.articles.length - a.articles.length || a.label.localeCompare(b.label),
  )
}

export const originGroupFor = (groups: readonly OriginGroup[], origin: string): OriginGroup | undefined => {
  const slug = originSlug(origin)
  return groups.find((group) => group.slug === slug)
}
