import { domainById, githubOrgs } from './registry'
import { xmlDate } from './xml'

// The one canonical site origin (Base.astro derives its URLs from
// Astro.site; this constant serves the data pipelines).
export const SITE = 'https://www.ribose.com'

/** Content license for news articles and their Markdown renditions. */
export const CONTENT_LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/'

export const canonicalUrl = (pathStr = '/') => new URL(pathStr, SITE).href

const PUBLISHER = { '@type': 'Organization', name: 'Ribose', url: SITE } as const

export const organizationJsonLd = () => ({
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'Ribose',
  url: SITE,
  logo: canonicalUrl('/favicon.svg'),
  sameAs: githubOrgs().map((org) => `https://github.com/${org}`),
})

export const softwareJsonLd = (suite: {
  name: string; tagline: string; org: string; id: string
  site?: string; domain?: string
}) => {
  const repo = `https://github.com/${suite.org}`
  const site = suite.site && /^https?:\/\//i.test(suite.site) ? suite.site : undefined
  const domain = suite.domain ? domainById(suite.domain) : undefined
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareSourceCode',
    name: suite.name,
    description: suite.tagline,
    codeRepository: repo,
    url: canonicalUrl(`/technologies/${suite.id}`),
    // The registry carries the GitHub org and (for most suites) the
    // project website; nothing else is asserted.
    sameAs: [repo, ...(site ? [site] : [])],
    ...(domain ? { applicationCategory: domain.name } : {}),
    publisher: PUBLISHER,
  }
}

/** Ordered ItemList JSON-LD for a directory page (e.g. /technologies). */
export const itemListJsonLd = (
  name: string,
  items: { name: string; path: string }[],
) => ({
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name,
  numberOfItems: items.length,
  itemListElement: items.map((item, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: item.name,
    url: canonicalUrl(item.path),
  })),
})

/** Person JSON-LD for the team and advisory board on /people. */
export const personJsonLd = (person: {
  name: string
  role?: string
  /** picture path under /images/, e.g. "pages/about/ronald.jpg" */
  picture?: string
  /** external profile URL (advisor detail_link) */
  profileUrl?: string
}) => {
  const profileUrl = person.profileUrl && /^https?:\/\//i.test(person.profileUrl)
    ? person.profileUrl
    : undefined
  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: person.name,
    ...(person.role ? { jobTitle: person.role } : {}),
    ...(person.picture ? { image: canonicalUrl(`/images/${person.picture}`) } : {}),
    url: canonicalUrl('/people'),
    worksFor: { '@type': 'Organization', name: 'Ribose', url: SITE },
    ...(profileUrl ? { sameAs: [profileUrl] } : {}),
  }
}

export const newsArticleJsonLd = (article: {
  headline: string; canonical: string; published?: string | null
  language: string
  authors?: { name: string }[]
  /** canonical URL at the origin site for republished stories */
  isBasedOn?: string
  /** origin label, e.g. "Metanorma" */
  articleSection?: string
  license?: string
}) => ({
  '@context': 'https://schema.org',
  '@type': 'NewsArticle',
  headline: article.headline,
  url: article.canonical,
  mainEntityOfPage: article.canonical,
  // RFC 3339 with a time zone: the index stores bare dates, and the feeds
  // and structured data need a full timestamp (Google News / Search).
  ...(article.published ? { datePublished: xmlDate(article.published) } : {}),
  inLanguage: article.language,
  ...(article.authors?.length
    ? {
        author: article.authors.map((author) => ({
          '@type': 'Person',
          name: author.name,
          url: canonicalUrl('/people'),
        })),
      }
    : {}),
  ...(article.isBasedOn ? { isBasedOn: article.isBasedOn } : {}),
  ...(article.articleSection ? { articleSection: article.articleSection } : {}),
  license: article.license ?? CONTENT_LICENSE_URL,
  publisher: PUBLISHER,
})

export const breadcrumbJsonLd = (crumbs: { name: string; path: string }[]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: crumbs.map((c, i) => ({
    '@type': 'ListItem', position: i + 1, name: c.name, item: canonicalUrl(c.path),
  })),
})
