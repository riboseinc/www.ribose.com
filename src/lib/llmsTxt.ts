// /llms.txt and /llms-full.txt — the site laid out for LLM agents
// (llmstxt.org): an H1, a blockquote summary, then link sections.
// Both are generated at build time from the registry and the network's
// sites registry, so suites, platforms, and feeds track their sources.
import {
  activeSuites,
  domains,
  domainById,
  platforms,
  platformConsumerSuites,
  stats,
  suiteWebsite,
  type Suite,
} from './registry'
import { originFeeds } from './networkSites'
import { canonicalUrl, SITE } from './seo'

export const LLMS_TITLE = 'Ribose'

// The home page's canonical description (BaseLayout description on /).
export const SITE_DESCRIPTION =
  'Ribose builds the digital infrastructure of the standards world — modernizing how standards bodies author, publish, and govern, with open-source platforms used worldwide.'

const HOME_INTRO =
  "We modernize how standards bodies author, publish, and govern — from the IETF's bibliographic services to the ISO Geodetic Register — on open-source platforms anyone can inspect."

const COMPANY_INTRO =
  'Ribose builds open-source infrastructure for an interoperable world — the standards publication platforms behind modern SDO workflows and the OpenPGP library inside Mozilla Thunderbird, all in the open, since 2012.'

const LICENSE =
  'Content under open licenses (CC BY 4.0): https://creativecommons.org/licenses/by/4.0/'

interface LinkItem {
  label: string
  path: string
  description?: string
}

const COMPANY_LINKS: LinkItem[] = [
  { label: 'Company', path: '/company', description: 'About Ribose: the company, partners, supporters, memberships, and contact.' },
  { label: 'People', path: '/people', description: 'The Ribose team and advisory board.' },
  { label: 'Customers', path: '/customers', description: 'The standards bodies, government agencies, and enterprises that rely on Ribose technology.' },
  { label: 'Community work', path: '/community', description: 'The non-profit organizations, open registries, and community services Ribose supports with engineering and stewardship.' },
  { label: 'Awards', path: '/company/awards', description: 'Recognition received by Ribose.' },
]

const SECURITY_LINKS: LinkItem[] = [
  { label: 'Security', path: '/security', description: 'Security at Ribose: OpenPGP (RNP), threshold cryptography (Confium), protected text (Engyon), sanction screening (Ammitto), advisories and the CVE program.' },
  { label: 'Security advisories', path: '/security/advisories', description: 'Ribose security advisories (CVE Numbering Authority).' },
  { label: 'CVE policy', path: '/cve-policy', description: 'Ribose CVE policy.' },
  { label: 'OpenPGP keys', path: '/openpgp_keys', description: 'OpenPGP keys Ribose publishes for verifying the authenticity of its release artifacts.' },
]

const NEWS_LINKS: LinkItem[] = [
  { label: 'News', path: '/news', description: 'News from across the Ribose technology network and the full archive since 2012.' },
  { label: 'Atom feed', path: '/news/feed.xml', description: 'Atom feed of the Ribose news stream.' },
  { label: 'JSON Feed', path: '/news/feed.json', description: 'JSON Feed 1.1 feed of the Ribose news stream.' },
  { label: 'ninjs JSON feed', path: '/news-data/feed.json', description: 'IPTC ninjs (News in JSON) feed of the Ribose news stream.' },
  { label: 'NewsML-G2 feed', path: '/news-data/newsml.xml', description: 'IPTC NewsML-G2 feed of the Ribose news stream.' },
  { label: 'News feeds', path: '/news/feeds', description: 'Every feed format the Ribose newsroom publishes, with per-origin Atom feeds.' },
  { label: 'Feeds OPML', path: '/news/feeds.opml', description: 'OPML 2.0 outline of the hub, per-origin, and network site feeds.' },
  { label: 'Network directory', path: '/network', description: 'Every site in the Ribose news network, with its origin hub, NewsML feed, and latest hub story.' },
]

const OPTIONAL_LINKS: LinkItem[] = [
  { label: 'llms-full.txt', path: '/llms-full.txt', description: 'Full plain-text rendition of this site: company facts, platforms, the complete product list, and all feeds.' },
  { label: 'Registry JSON', path: '/registry.json', description: 'Machine-readable snapshot of the portfolio registry: suites, platforms, and domains.' },
]

const SITE_DATA_LINKS: LinkItem[] = [
  { label: 'API catalog', path: '/.well-known/api-catalog', description: 'RFC 9727 API catalog (application/linkset+json) of the hub\'s machine-readable resources, with their descriptions and schemas.' },
  { label: 'Registry JSON', path: '/registry.json', description: 'Machine-readable snapshot of the portfolio registry: suites, platforms, and domains.' },
  { label: 'Registry JSON Schema', path: '/schemas/registry.schema.json', description: 'JSON Schema (draft 2020-12) of /registry.json.' },
  { label: 'News index JSON Schema', path: '/schemas/news.schema.json', description: 'JSON Schema (draft 2020-12) of /news-data/news.json.' },
  { label: 'ninjs feed JSON Schema', path: '/schemas/feed-ninjs.schema.json', description: 'JSON Schema (draft 2020-12) of /news-data/feed.json.' },
  { label: 'JSON Feed schema', path: '/schemas/feed-jsonfeed.schema.json', description: 'JSON Schema (draft 2020-12) of /news/feed.json.' },
  { label: 'llms.txt', path: '/llms.txt', description: 'The link index of this site for LLM agents.' },
]

const wrap = (text: string): string => text.replace(/\s+/g, ' ').trim()

const linkLine = (item: LinkItem): string =>
  `- [${item.label}](${canonicalUrl(item.path)})${item.description ? `: ${item.description}` : ''}`

const linkSection = (heading: string, items: LinkItem[]): string[] => [
  `## ${heading}`,
  '',
  ...items.map(linkLine),
  '',
]

const suiteLine = (suite: Suite): string =>
  `- [${suite.name}](${canonicalUrl(`/technologies/${suite.id}`)}): ${wrap(suite.tagline)}`

const originFeedLine = (feed: { name: string; site: string; feed: string }): string =>
  `- [${feed.name}](${feed.feed}): NewsML-G2 news feed for ${feed.site.replace(/^https?:\/\//, '').replace(/\/$/, '')}`

/** The llms.txt index: a summary and curated link lists. */
export const llmsTxt = (): string => {
  const s = stats()
  const active = activeSuites()
  const lines: string[] = [
    `# ${LLMS_TITLE}`,
    '',
    `> ${SITE_DESCRIPTION}`,
    '',
    `${s.platforms} platforms, ${active.length} active product suites, and ${s.softwares}+ open-source repositories, all in the open.`,
    '',
    ...linkSection(
      'Platforms',
      platforms.map((p) => ({
        label: p.name,
        path: `/platforms/${p.id}`,
        description: wrap(p.tagline),
      })),
    ),
    '## Products',
    '',
    ...active.map(suiteLine),
    '',
    ...linkSection('Company', COMPANY_LINKS),
    ...linkSection('Security', SECURITY_LINKS),
    ...linkSection('News and feeds', NEWS_LINKS),
    '## Per-origin news feeds',
    '',
    ...originFeeds().map(originFeedLine),
    '',
    ...linkSection('Site data', SITE_DATA_LINKS),
    ...linkSection('Optional', OPTIONAL_LINKS),
  ]
  return lines.join('\n').trimEnd() + '\n'
}

/** The llms-full.txt rendition: the same site in depth, plain text. */
export const llmsFullTxt = (): string => {
  const s = stats()
  const active = activeSuites()
  const lines: string[] = [
    `# ${LLMS_TITLE}`,
    '',
    `> ${SITE_DESCRIPTION}`,
    '',
    COMPANY_INTRO,
    '',
    HOME_INTRO,
    '',
    '## Company facts',
    '',
    '- Founded: 2012',
    '- Headquarters: 167–169 Great Portland Street, 5th Floor, London W1W 5PF, United Kingdom',
    '- Hong Kong office: Suite 1109, Central Building, 1 Pedder Street, Central, Hong Kong',
    `- Platforms: ${s.platforms}`,
    `- Active product suites: ${active.length}`,
    `- Registered suites (including deprecated): ${s.suites}`,
    `- Open-source repositories: ${s.softwares}+`,
    '- Support: support@ribose.com',
    '- Press: press@ribose.com',
    '- GitHub: https://github.com/riboseinc',
    `- Website: ${SITE}`,
    '',
    '## Platforms',
    '',
  ]

  for (const platform of platforms) {
    lines.push(
      `### ${platform.name}`,
      '',
      wrap(platform.tagline),
      '',
      wrap(platform.story),
      '',
      ...(platform.vendor ? [`- Vendor: ${platform.vendor}`] : []),
      `- Page: ${canonicalUrl(`/platforms/${platform.id}`)}`,
      `- Suites: ${platform.suites.join(', ')}`,
      ...(platform.builds_on ? [`- Builds on: ${platform.builds_on}`] : []),
      ...(platform.editions?.length
        ? [
            '- Editions:',
            ...platform.editions.map((e) => `  - ${e.name}: ${wrap(e.description)}`),
          ]
        : []),
      '',
    )
  }

  lines.push('## Products', '')
  for (const suite of active) {
    const site = suiteWebsite(suite)
    const platformNames = platformConsumerSuites(suite).map((p) => p.name)
    const domain = domainById(suite.domain)
    lines.push(
      `### ${suite.name}`,
      '',
      wrap(suite.tagline),
      '',
      `- Page: ${canonicalUrl(`/technologies/${suite.id}`)}`,
      `- GitHub organization: https://github.com/${suite.org}`,
      ...(site ? [`- Website: ${site}`] : []),
      ...(domain ? [`- Domain: ${domain.name}`] : []),
      ...(platformNames.length ? [`- Platforms: ${platformNames.join(', ')}`] : []),
      ...(suite.softwares.length
        ? [`- Software: ${suite.softwares.map((w) => w.name).join(', ')}`]
        : []),
      '',
    )
  }

  lines.push('## Domains', '')
  for (const domain of domains) {
    lines.push(
      `- ${domain.name} (${domain.id})${domain.deprecated ? ' [deprecated]' : ''}: ${wrap(domain.description)}`,
    )
  }
  lines.push('')

  lines.push(
    '## News and feeds',
    '',
    ...NEWS_LINKS.map(
      (l) => `- ${l.label}: ${canonicalUrl(l.path)}${l.description ? ` — ${l.description}` : ''}`,
    ),
    '',
    '### Per-origin news feeds',
    '',
    ...originFeeds().map((f) => `- ${f.name}: ${f.feed} — NewsML-G2 news feed for ${f.site}`),
    '',
    ...linkSection('Company', COMPANY_LINKS),
    ...linkSection('Security', SECURITY_LINKS),
    ...linkSection('Site data', SITE_DATA_LINKS),
    '## License',
    '',
    LICENSE,
    '',
    '© Ribose Group Inc. https://www.ribose.com',
  )

  return lines.join('\n').trimEnd() + '\n'
}
