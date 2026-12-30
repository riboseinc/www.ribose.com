// Where a republished article lives on its origin site. The hub renders
// spoke articles in full with their canonical URL pointing back at the
// spoke; ribose.com's own articles have no separate original.
import type { Article } from './article'

export interface OriginalSource {
  /** origin display name (the article's origin chip label), e.g. "Expressir" */
  name: string
  /** origin hostname without a leading "www.", e.g. "expressir.org" */
  host: string
  /** absolute URL of the article at its original location */
  href: string
}

const HUB_HOST = 'ribose.com'

export function originalSource(
  article: Pick<Article, 'origin' | 'canonical'>,
): OriginalSource | null {
  const name = article.origin?.trim()
  if (!name || name.toLowerCase() === HUB_HOST) return null

  let url: URL
  try {
    url = new URL(article.canonical)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null

  const host = url.hostname.replace(/^www\./i, '')
  // a canonical on the hub itself is not an original location
  if (!host || host === HUB_HOST) return null

  return { name, host, href: url.href }
}
