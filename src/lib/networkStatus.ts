// Network status: a build-time snapshot of the network's news coverage,
// derived from the wire sites registry and the hub news index. Deterministic
// by construction — no wall-clock input; two builds of the same data render
// the same page.
import { networkEntries } from './network'
import type { OriginGroup } from './originHubs'
import type { BrandMark } from './identity'
import type { NetworkSite } from './networkSites'
import type { Suite } from './registry'

export interface SiteStatus {
  site: NetworkSite
  /** display name */
  name: string
  description: string
  mark?: BrandMark
  /** site home URL */
  url: string
  /** NewsML-G2 feed URL, present only when the registry carries one */
  newsml?: string
  /** origin group on the hub, present only when the site has stories */
  origin?: OriginGroup
  /** hub stories from the site (archived stories are not part of the network) */
  stories: number
  /** newest hub story date, absent when the site has no stories yet */
  latest?: string
}

export interface NetworkStatusTotals {
  /** every site in the wire sites registry */
  sites: number
  /** registry sites that publish a NewsML-G2 feed */
  newsmlFeeds: number
  /** origins present in the hub news index */
  origins: number
  /** non-archived stories on the hub */
  stories: number
  /** newest story date on the hub, absent when the index is empty */
  latest?: string
}

export interface NetworkStatus {
  totals: NetworkStatusTotals
  /** one row per registry site, sorted by display name */
  sites: SiteStatus[]
}

const newestDate = (groups: readonly OriginGroup[]): string | undefined => {
  let latest: string | undefined
  for (const group of groups) {
    for (const article of group.articles) {
      if (article.date && (!latest || article.date > latest)) latest = article.date
    }
  }
  return latest
}

/** Snapshot of news coverage across the entire registry. */
export const networkStatus = (
  sites: readonly NetworkSite[],
  suites: readonly Suite[],
  groups: readonly OriginGroup[],
): NetworkStatus => ({
  totals: {
    sites: sites.length,
    newsmlFeeds: sites.filter((site) => Boolean(site.newsml)).length,
    origins: groups.length,
    stories: groups.reduce((count, group) => count + group.articles.length, 0),
    latest: newestDate(groups),
  },
  sites: networkEntries(sites, suites, groups).map((entry) => ({
    site: entry.site,
    name: entry.name,
    description: entry.description,
    mark: entry.mark,
    url: entry.site.url,
    newsml: entry.site.newsml,
    origin: entry.origin,
    stories: entry.origin?.articles.length ?? 0,
    latest: entry.latest?.date,
  })),
})
