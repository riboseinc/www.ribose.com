// Citation metadata for news articles: the Highwire Press citation_* meta
// tags rendered into article page heads, and the deterministic CSL-JSON and
// BibTeX records served at /news/<slug>.csl.json and /news/<slug>.bib.
// Everything derives from the Article alone, so a rebuild reproduces the
// same record byte for byte.
import type { Article } from './article'
import { hreflangOf } from './editions'
import { originLabel } from './originHubs'

export const CITATION_PUBLISHER = 'Ribose'
/** News section / feed title, used as the venue name in citations. */
export const CITATION_JOURNAL = 'Ribose News'

export const BIBTEX_CONTENT_TYPE = 'application/x-bibtex; charset=utf-8'
export const CSL_JSON_CONTENT_TYPE = 'application/vnd.citationstyles.csl+json; charset=utf-8'

export interface CitationMetaTag {
  name: string
  content: string
}

export interface CitationLink {
  type: string
  href: string
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/
export type DateParts = [number, number, number]

/** YYYY-MM-DD (or an ISO datetime) → validated [year, month, day]. */
export const citationDateParts = (date: string | undefined): DateParts | undefined => {
  const match = ISO_DATE.exec((date ?? '').trim())
  if (!match) return undefined
  const parts: DateParts = [Number(match[1]), Number(match[2]), Number(match[3])]
  const check = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
  if (
    check.getUTCFullYear() !== parts[0] ||
    check.getUTCMonth() !== parts[1] - 1 ||
    check.getUTCDate() !== parts[2]
  ) return undefined
  return parts
}

/** Highwire's citation_publication_date format: YYYY/MM/DD. */
export const highwireDate = (date: string | undefined): string | undefined => {
  const parts = citationDateParts(date)
  if (!parts) return undefined
  return parts.map((n, i) => String(n).padStart(i === 0 ? 4 : 2, '0')).join('/')
}

/** Individual author names. Spoke bylines arrive as one comma / "and"
 *  joined string ("Ronald Tse, Alexander Dyuzhev"); hub posts carry one
 *  entry per author. Articles with no byline cite the publisher, matching
 *  the news stream's `by` fallback. */
export const citationAuthorNames = (article: Pick<Article, 'authors'>): string[] => {
  const names = article.authors
    .flatMap((author) => author.name.split(/\s*,\s*|\s+and\s+/i))
    .map((name) => name.trim())
    .filter(Boolean)
  return names.length > 0 ? names : [CITATION_PUBLISHER]
}

// Organizational bylines ("The Tebako team", "Ribose Inc.") stay a single
// literal name; person names split into family and given names.
const ORG_NAME = /\b(team|project|contributors?|labs?|group|foundation|consortium|committee|association|company|corp\.?|inc\.?|ltd\.?|llc)\b/i

export type CitationAuthor = { literal: string } | { family: string; given?: string }

export const citationAuthor = (name: string): CitationAuthor => {
  const trimmed = name.trim()
  const tokens = trimmed.split(/\s+/)
  if (tokens.length < 2 || ORG_NAME.test(trimmed)) return { literal: trimmed }
  return {
    family: tokens[tokens.length - 1],
    given: tokens.slice(0, -1).join(' '),
  }
}

/** Origin site as the citation keyword, e.g. "Metanorma". */
export const citationKeyword = (article: Pick<Article, 'origin'>): string | undefined => {
  const keyword = originLabel(article.origin ?? '').trim()
  return keyword || undefined
}

/** Stable citation record id. Post URNs identify the story rather than the
 *  edition, so a translated edition suffixes its language tag. */
export const citationId = (article: Pick<Article, 'urn' | 'lang'>): string =>
  article.lang && article.lang !== 'en' ? `${article.urn}:${article.lang}` : article.urn

/** Highwire Press citation_* tags for the article page head. */
export const citationMeta = (article: Article): CitationMetaTag[] => {
  const tags: CitationMetaTag[] = [{ name: 'citation_title', content: article.title }]
  const date = highwireDate(article.date)
  if (date) tags.push({ name: 'citation_publication_date', content: date })
  for (const name of citationAuthorNames(article)) {
    tags.push({ name: 'citation_author', content: name })
  }
  tags.push({ name: 'citation_publisher', content: CITATION_PUBLISHER })
  tags.push({ name: 'citation_abstract_html_url', content: article.canonical })
  tags.push({ name: 'citation_language', content: hreflangOf(article.lang) })
  tags.push({ name: 'citation_journal_title', content: CITATION_JOURNAL })
  const keyword = citationKeyword(article)
  if (keyword) tags.push({ name: 'citation_keywords', content: keyword })
  return tags
}

export const bibtexHref = (article: Pick<Article, 'href'>): string => `${article.href}.bib`
export const cslJsonHref = (article: Pick<Article, 'href'>): string => `${article.href}.csl.json`

/** Machine-readable citation renditions linked from the article head. */
export const citationLinks = (article: Pick<Article, 'href'>): CitationLink[] => [
  { type: 'application/x-bibtex', href: bibtexHref(article) },
  { type: 'application/vnd.citationstyles.csl+json', href: cslJsonHref(article) },
]

export const cslJsonItem = (article: Article): Record<string, unknown> => {
  const item: Record<string, unknown> = {
    id: citationId(article),
    type: 'webpage',
    title: article.title,
    author: citationAuthorNames(article).map(citationAuthor),
  }
  const date = citationDateParts(article.date)
  if (date) item.issued = { 'date-parts': [date] }
  item.URL = article.canonical
  item['container-title'] = CITATION_JOURNAL
  item.publisher = CITATION_PUBLISHER
  item.language = hreflangOf(article.lang)
  if (article.subheadline?.trim()) item.abstract = article.subheadline.trim()
  const keyword = citationKeyword(article)
  if (keyword) item.keyword = keyword
  return item
}

export const cslJson = (article: Article): string =>
  `${JSON.stringify(cslJsonItem(article), null, 2)}\n`

const BIBTEX_ESCAPES: Record<string, string> = {
  '\\': '\\textbackslash{}',
  '{': '\\{',
  '}': '\\}',
  '&': '\\&',
  '%': '\\%',
  '$': '\\$',
  '#': '\\#',
  '_': '\\_',
}

/** Escape the BibTeX special characters that would otherwise break the field. */
export const bibtexEscape = (text: string): string =>
  text.replace(/[\\{}&%$#_]/g, (ch) => BIBTEX_ESCAPES[ch])

const BIBTEX_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

export const bibtexAuthor = (name: string): string => {
  const author = citationAuthor(name)
  if ('literal' in author) return `{${bibtexEscape(author.literal)}}`
  return `${bibtexEscape(author.family)}, ${bibtexEscape(author.given ?? '')}`
}

/** Stable ASCII BibTeX citation key, e.g. ribose:news:2021-12-04:metanorma:pdf-protection */
export const bibtexKey = (article: Pick<Article, 'urn' | 'lang'>): string => {
  const key = citationId(article)
    .replace(/^urn:/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9:_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-:]+|[-:]+$/g, '')
  return key || CITATION_PUBLISHER.toLowerCase()
}

export const articleBibtex = (article: Article): string => {
  const date = citationDateParts(article.date)
  const lines = [
    `  author = {${citationAuthorNames(article).map(bibtexAuthor).join(' and ')}}`,
    // Double braces keep the title's capitalization in BibTeX styles.
    `  title = {{${bibtexEscape(article.title)}}}`,
  ]
  if (date) {
    lines.push(`  year = {${date[0]}}`)
    lines.push(`  month = ${BIBTEX_MONTHS[date[1] - 1]}`)
  }
  lines.push(`  url = {${article.canonical}}`)
  lines.push(`  publisher = {${CITATION_PUBLISHER}}`)
  lines.push(`  note = {${CITATION_JOURNAL}}`)
  return `@misc{${bibtexKey(article)},\n${lines.join(',\n')}\n}\n`
}
