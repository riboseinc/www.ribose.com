// The network directory's view of the sites registry: join every site to
// its portfolio suite (for the tagline and mark) and to its origin group on
// the hub (for the origin hub link and latest story).
import type { Article } from './article'
import type { Suite } from './registry'
import type { BrandMark } from './identity'
import type { OriginGroup } from './originHubs'
import type { NetworkSite } from './networkSites'
import { originSlug } from './originHubs'
import { siteOrigin } from './networkSites'
import { productMarkFor, suiteMark } from './identity'

const hostOf = (url: string | undefined): string => {
  if (!url) return ''
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase()
  } catch {
    return ''
  }
}

/** Portfolio suite for a registry site: matched by URL host, then by name. */
export const suiteForSite = (site: NetworkSite, suites: readonly Suite[]): Suite | undefined => {
  const host = hostOf(site.url)
  const name = site.name.toLowerCase()
  return suites.find(
    (suite) => (host !== '' && hostOf(suite.site) === host) || suite.name.toLowerCase() === name,
  )
}

/** Registry site for a portfolio suite: matched by URL host, then by name. */
export const siteForSuite = (suite: Suite, sites: readonly NetworkSite[]): NetworkSite | undefined => {
  const host = hostOf(suite.site)
  const name = suite.name.toLowerCase()
  return sites.find(
    (site) => (host !== '' && hostOf(site.url) === host) || site.name.toLowerCase() === name,
  )
}

export interface NetworkEntry {
  site: NetworkSite
  suite?: Suite
  /** display name */
  name: string
  /** portfolio tagline when a suite matches, otherwise the registry type */
  description: string
  mark?: BrandMark
  /** origin group on the hub, present only when the site has stories */
  origin?: OriginGroup
  /** newest hub story from the site */
  latest?: Article
}

/** One entry per registry site, sorted by display name. */
export const networkEntries = (
  sites: readonly NetworkSite[],
  suites: readonly Suite[],
  groups: readonly OriginGroup[],
): NetworkEntry[] => {
  const bySlug = new Map(groups.map((group) => [group.slug, group]))
  return sites
    .map((site): NetworkEntry => {
      const suite = suiteForSite(site, suites)
      const origin = bySlug.get(originSlug(siteOrigin(site)))
      const name = site.name
      const mark = productMarkFor(name) ?? (suite ? suiteMark(suite.id, suite.name) : undefined)
      return {
        site,
        suite,
        name,
        description: suite?.tagline ?? site.type ?? 'network site',
        mark,
        origin,
        latest: origin?.articles[0],
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

/** Entries for the non-hub network sites (the hub is the site itself). */
export const networkSiteEntries = (
  sites: readonly NetworkSite[],
  suites: readonly Suite[],
  groups: readonly OriginGroup[],
): NetworkEntry[] =>
  networkEntries(sites, suites, groups).filter((entry) => entry.site.type !== 'hub')
