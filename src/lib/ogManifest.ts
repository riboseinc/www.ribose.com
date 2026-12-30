// Build-time manifest of Open Graph cards (#281). Astro's static build
// emits it at /og-manifest.json (src/pages/og-manifest.json.ts); the
// post-build generator (scripts/emit-og.mjs) renders one PNG per card and
// removes the manifest. Every path travels through ogImageFor(), so the
// mapping module the pages read and the files the generator writes cannot
// drift apart.
import type { Article } from './article'
import { allArticles, indexArticles } from './newsIndex'
import { originGroups, originLabel } from './originHubs'
import { platforms, suites, domainById } from './registry'
import { platformMark, productMarkFor, suiteMark } from './identity'
import { OG_DEFAULT, OG_PAGES, ogImageFor } from './ogImage'

export type OgCardKind = 'article' | 'origin' | 'suite' | 'platform' | 'page'

export interface OgCard {
  /** site path the card belongs to */
  path: string
  /** where the generator writes the PNG (always under /og/) */
  image: string
  kind: OgCardKind
  /** small line above the title, shown next to the mark tile */
  kicker: string
  title: string
  subtitle?: string
  /** bottom-line detail: date for stories, repository for suites */
  meta?: string
  /** top-right category label */
  badge: string
  /** public path of the brand mark (SVG/PNG), when the entity has one */
  mark?: string
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export const formatOgDate = (iso: string): string => {
  const [year, month, day] = iso.split('-')
  const name = MONTHS[Number(month) - 1]
  if (!year || !name || !day) return iso
  return `${Number(day)} ${name} ${year}`
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
}

/** Strip inline markup and decode the handful of entities feeds emit
 * (single pass, so an escaped entity like `&amp;lt;` stays literal text). */
export const plainText = (raw: string): string =>
  raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:amp|lt|gt|quot|#39|apos|nbsp);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\s+/g, ' ')
    .trim()

const articleBadge = (a: Article): string =>
  a.archived ? 'Archive' : a.origin === 'ribose.com' ? 'Newsroom' : 'Network'

export const ogManifest = async (): Promise<{ cards: OgCard[] }> => {
  const [all, index] = await Promise.all([allArticles(), indexArticles()])
  const cards: OgCard[] = []
  const add = (card: Omit<OgCard, 'image'>): void => {
    const image = ogImageFor(card.path)
    if (image === OG_DEFAULT) return
    cards.push({ ...card, image })
  }

  for (const a of all) {
    if (a.lang !== 'en') continue
    const label = originLabel(a.origin)
    const mark = productMarkFor(label)?.light
    const sub = a.subheadline ? plainText(a.subheadline) : ''
    add({
      path: a.href,
      kind: 'article',
      kicker: label,
      title: plainText(a.title),
      ...(sub ? { subtitle: sub } : {}),
      meta: formatOgDate(a.date),
      badge: articleBadge(a),
      ...(mark ? { mark } : {}),
    })
  }

  for (const group of originGroups(index)) {
    const mark = productMarkFor(group.label)?.light
    const count = group.articles.length
    add({
      path: `/news/origin/${group.slug}`,
      kind: 'origin',
      kicker: 'Newsroom · Origin',
      title: group.label,
      subtitle: `${count} ${count === 1 ? 'story' : 'stories'} from ${group.label} across the Ribose network`,
      meta: 'Origin hub',
      badge: 'Origin hub',
      ...(mark ? { mark } : {}),
    })
  }

  for (const suite of suites) {
    const mark = suiteMark(suite.id, suite.name)?.light
    const domain = domainById(suite.domain)
    add({
      path: `/technologies/${suite.id}`,
      kind: 'suite',
      kicker: domain?.name ?? 'Product suite',
      title: suite.name,
      subtitle: plainText(suite.tagline),
      meta: `github.com/${suite.org}`,
      badge: 'Product suite',
      ...(mark ? { mark } : {}),
    })
  }

  for (const platform of platforms) {
    const mark = platformMark(platform.id, 'symbol')?.light ?? platformMark(platform.id, 'logo')?.light
    add({
      path: `/platforms/${platform.id}`,
      kind: 'platform',
      kicker: 'Ribose platform',
      title: platform.name,
      subtitle: plainText(platform.tagline),
      meta: `${platform.suites.length} ${platform.suites.length === 1 ? 'suite' : 'suites'}`,
      badge: 'Platform',
      ...(mark ? { mark } : {}),
    })
  }

  for (const page of OG_PAGES) {
    add({
      path: page.path,
      kind: 'page',
      kicker: page.kicker,
      title: page.title,
      ...(page.subtitle ? { subtitle: page.subtitle } : {}),
      badge: 'Ribose',
    })
  }

  return { cards }
}
