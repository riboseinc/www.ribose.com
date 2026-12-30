// /registry.json — the portfolio registry as a stable, machine-readable
// snapshot, generated at build time from src/lib/registry.ts. The
// @riboseinc/portfolio package stays the single source of truth; this
// module only projects it into a wire shape (plain JSON, no timestamps).
import {
  domains,
  isSuiteActive,
  platforms,
  stats,
  suites,
  suiteWebsite,
  type Domain,
  type Platform,
  type Software,
  type Suite,
} from './registry'
import { SITE } from './seo'

export interface SnapshotSuite {
  id: string
  name: string
  tagline: string
  org: string
  /** organization URL, e.g. https://github.com/metanorma */
  github: string
  domain: string
  /** suite website, present only when the registry carries a real URL */
  site?: string
  softwares: Software[]
  powers?: string[]
  uses?: string[]
  curated?: boolean
  /** effective flag: true when the suite or its domain is deprecated */
  deprecated?: boolean
}

export interface SnapshotPlatform {
  id: string
  name: string
  vendor?: string
  tagline: string
  story: string
  core?: string
  builds_on?: string
  editions?: Platform['editions']
  suites: string[]
}

export interface SnapshotDomain {
  id: string
  name: string
  description: string
  deprecated?: boolean
}

export interface RegistrySnapshot {
  site: string
  counts: { suites: number; domains: number; platforms: number; softwares: number }
  suites: SnapshotSuite[]
  platforms: SnapshotPlatform[]
  domains: SnapshotDomain[]
}

const snapshotSuite = (suite: Suite): SnapshotSuite => {
  const site = suiteWebsite(suite)
  return {
    id: suite.id,
    name: suite.name,
    tagline: suite.tagline,
    org: suite.org,
    github: `https://github.com/${suite.org}`,
    domain: suite.domain,
    ...(site ? { site } : {}),
    softwares: suite.softwares.map((s) => ({ ...s })),
    ...(suite.powers?.length ? { powers: [...suite.powers] } : {}),
    ...(suite.uses?.length ? { uses: [...suite.uses] } : {}),
    ...(suite.curated ? { curated: true } : {}),
    ...(isSuiteActive(suite) ? {} : { deprecated: true }),
  }
}

const snapshotPlatform = (platform: Platform): SnapshotPlatform => ({
  id: platform.id,
  name: platform.name,
  ...(platform.vendor ? { vendor: platform.vendor } : {}),
  tagline: platform.tagline,
  story: platform.story,
  ...(platform.core ? { core: platform.core } : {}),
  ...(platform.builds_on ? { builds_on: platform.builds_on } : {}),
  ...(platform.editions?.length
    ? { editions: platform.editions.map((e) => ({ ...e })) }
    : {}),
  suites: [...platform.suites],
})

const snapshotDomain = (domain: Domain): SnapshotDomain => ({
  id: domain.id,
  name: domain.name,
  description: domain.description,
  ...(domain.deprecated ? { deprecated: true } : {}),
})

/** The snapshot in registry order (stable across builds — no clock input). */
export const registrySnapshot = (): RegistrySnapshot => ({
  site: SITE,
  counts: stats(),
  suites: suites.map(snapshotSuite),
  platforms: platforms.map(snapshotPlatform),
  domains: domains.map(snapshotDomain),
})

export const registryJson = (): string =>
  JSON.stringify(registrySnapshot(), null, 2) + '\n'
