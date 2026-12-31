// Domain hubs: the portfolio domains' stories on the hub, across origins.
// One slug namespace shared by the domain page (/news/domain/<id>) and its
// Atom feed (/news/domain/<id>/feed.xml). Domains come from the portfolio
// registry; the origin → suite → domain mapping is the digest's.
import type { Article } from './article'
import { domainForOrigin } from './digest'
import { originGroups, type OriginGroup } from './originHubs'
import { domainById } from './registry'

export interface DomainHub {
  /** portfolio domain id, e.g. "standards" */
  id: string
  name: string
  description: string
  /** every story in the domain, newest first */
  articles: Article[]
  /** the origin hubs contributing stories, largest first */
  origins: OriginGroup[]
}

export const domainHref = (id: string): string => `/news/domain/${id}`
export const domainFeedHref = (id: string): string => `${domainHref(id)}/feed.xml`

/** Group non-archived stories by portfolio domain. The digest's "ribose" and
 * "other" buckets are not portfolio domains and get no topic hub. Domains
 * are ordered by story count (largest first), then by name. */
export const domainGroups = (articles: Article[]): DomainHub[] => {
  const byId = new Map<string, DomainHub>()
  for (const origin of originGroups(articles)) {
    const ref = domainForOrigin(origin.origin, origin.label)
    const domain = domainById(ref.id)
    if (!domain) continue
    let hub = byId.get(domain.id)
    if (!hub) {
      hub = { id: domain.id, name: domain.name, description: domain.description, articles: [], origins: [] }
      byId.set(domain.id, hub)
    }
    hub.origins.push(origin)
    hub.articles.push(...origin.articles)
  }
  const hubs = [...byId.values()]
  for (const hub of hubs) hub.articles.sort((a, b) => b.date.localeCompare(a.date))
  return hubs.sort((a, b) => b.articles.length - a.articles.length || a.name.localeCompare(b.name))
}

export const domainHubFor = (hubs: readonly DomainHub[], id: string): DomainHub | undefined =>
  hubs.find((hub) => hub.id === id)
