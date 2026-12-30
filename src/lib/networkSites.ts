// The news network's sites registry (@riboseinc/wire): the hub plus every
// spoke site the hub pulls NewsML-G2 feeds from. Consumers (llms.txt,
// spokeSource) read the same registry; this module is the shape query.
import { parse as parseYaml } from 'yaml'
import sitesYaml from '@riboseinc/wire/sites?raw'

export interface NetworkSite {
  id: string
  name: string
  url: string
  type?: string
  news_path?: string
  newsml?: string
}

export const networkSites = (): NetworkSite[] =>
  (parseYaml(sitesYaml) as { sites?: NetworkSite[] }).sites ?? []

/** Sites that publish a NewsML-G2 feed the hub can import. */
export const newsSites = (): NetworkSite[] =>
  networkSites().filter((site) => Boolean(site.newsml))

/** The origin label a site's articles carry in the news index. */
export const siteOrigin = (site: Pick<NetworkSite, 'name' | 'type'>): string =>
  site.type === 'hub' ? 'ribose.com' : site.name

export interface OriginFeed {
  /** site display name, e.g. "Metanorma" */
  name: string
  /** the site's home URL */
  site: string
  /** the site's NewsML-G2 feed URL */
  feed: string
}

/** Per-origin NewsML-G2 feeds published by the network's spoke sites. */
export const originFeeds = (): OriginFeed[] =>
  networkSites().flatMap((s) =>
    s.newsml ? [{ name: s.name, site: s.url, feed: s.newsml }] : [],
  )
