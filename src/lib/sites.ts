// The wire sites registry: every site in the Ribose news network. Read from
// the @riboseinc/wire package (pinned to a git tag) — nothing is copied here.
import { parse as parseYaml } from 'yaml'
import sitesYaml from '@riboseinc/wire/sites?raw'

export interface NetworkSite {
  id: string
  name: string
  url: string
  /** hub (corporate) | product | program (client deployment) | project */
  type: string
  news_path?: string
  /** static NewsML-G2 feed URL, when the site publishes one */
  newsml?: string
}

export const networkSites = (): NetworkSite[] =>
  (parseYaml(sitesYaml) as { sites?: NetworkSite[] }).sites ?? []

/** Sites that publish a NewsML-G2 feed the hub can import. */
export const newsSites = (): NetworkSite[] => networkSites().filter((site) => Boolean(site.newsml))

/** The origin label a site's articles carry in the news index. */
export const siteOrigin = (site: Pick<NetworkSite, 'name' | 'type'>): string =>
  site.type === 'hub' ? 'ribose.com' : site.name
