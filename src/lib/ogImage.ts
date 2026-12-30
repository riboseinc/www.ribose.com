// Open Graph image map: one pure function from a site path to the card the
// page advertises (issue #281). Base.astro reads it for og:image /
// twitter:image, and the build-time generator (scripts/emit-og.mjs, fed by
// src/pages/og-manifest.json.ts) writes the matching files under /og/.
// Anything unmapped falls back to the site-wide default card.

export const OG_DEFAULT = '/brand/og-default.png'
export const OG_WIDTH = 1200
export const OG_HEIGHT = 630

export interface OgStaticPage {
  path: string
  image: string
  /** small line above the title on the card */
  kicker: string
  title: string
  subtitle?: string
}

// Standalone hub pages get their own card. Copy mirrors the page headings
// and descriptions in BaseLayout calls.
export const OG_PAGES: readonly OgStaticPage[] = [
  {
    path: '/',
    image: '/og/pages/home.png',
    kicker: 'Ribose',
    title: 'The digital infrastructure of the standards world',
    subtitle: 'Open-source platforms for standards bodies — since 2012',
  },
  {
    path: '/company',
    image: '/og/pages/company.png',
    kicker: 'Ribose',
    title: 'Company',
    subtitle: 'An open technology company — founded 2012, headquartered in London, with an office in Hong Kong.',
  },
  {
    path: '/people',
    image: '/og/pages/people.png',
    kicker: 'Ribose',
    title: 'People',
    subtitle: 'The Ribose team and advisory board.',
  },
  {
    path: '/customers',
    image: '/og/pages/customers.png',
    kicker: 'Ribose',
    title: 'Customers',
    subtitle: 'The standards bodies, government agencies, and enterprises that rely on Ribose technology.',
  },
  {
    path: '/community',
    image: '/og/pages/community.png',
    kicker: 'Ribose',
    title: 'Community',
    subtitle: 'The non-profit organizations, open registries, and community services Ribose supports with engineering and stewardship.',
  },
  {
    path: '/security',
    image: '/og/pages/security.png',
    kicker: 'Ribose',
    title: 'Security',
    subtitle: 'OpenPGP, threshold cryptography, protected text, sanction screening, advisories and the CVE program.',
  },
  {
    path: '/press',
    image: '/og/pages/press.png',
    kicker: 'Ribose',
    title: 'Press & media kit',
    subtitle: 'Press boilerplate, key facts, brand assets, and media contact.',
  },
  {
    path: '/accessibility',
    image: '/og/pages/accessibility.png',
    kicker: 'Ribose',
    title: 'Accessibility',
    subtitle: 'Our WCAG 2.2 AA conformance target, measures, known limitations, and feedback contact.',
  },
  {
    path: '/work',
    image: '/og/pages/work.png',
    kicker: 'Ribose',
    title: 'Case studies',
    subtitle: 'Selected work: the services and registers Ribose builds and operates for the standards world.',
  },
  {
    path: '/network',
    image: '/og/pages/network.png',
    kicker: 'Network',
    title: 'The Ribose network',
    subtitle: 'Every site in the Ribose news network — open-source projects, products and programs, with news, origin hubs and feeds.',
  },
  {
    path: '/news',
    image: '/og/pages/news.png',
    kicker: 'Newsroom',
    title: 'News',
    subtitle: 'News from across the Ribose technology network and the full archive since 2012.',
  },
  {
    path: '/technologies',
    image: '/og/pages/technologies.png',
    kicker: 'Products',
    title: 'Technologies',
    subtitle: 'All Ribose open-source suites: standards, modelling, language, fonts, data, graphics, infrastructure, security.',
  },
  {
    path: '/platforms',
    image: '/og/pages/platforms.png',
    kicker: 'Platforms',
    title: 'Platforms',
    subtitle: 'Complete offerings assembled from our open-source suites — adopt the whole platform, or just the pieces.',
  },
]

// English news articles only: zh-hant / zh-hans titles are CJK and the
// committed Source Sans 3 carrying the cards has no CJK glyphs, so those
// pages keep the default card.
const NEWS_ARTICLE = /^\/news\/(\d{4}-\d{2}-\d{2}-[^/]+)$/
const ORIGIN_HUB = /^\/news\/origin\/([^/]+)$/
const SUITE = /^\/technologies\/([^/]+)$/
const PLATFORM = /^\/platforms\/([^/]+)$/

/** Filename-safe path segment (deterministic for both the mapper and the writer). */
export const ogSegment = (raw: string): string =>
  raw.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '')

const normalizePath = (path: string): string => {
  const bare = path.split(/[?#]/, 1)[0]
  const trimmed = bare.replace(/\/+$/, '')
  return trimmed === '' ? '/' : trimmed
}

/**
 * The Open Graph card URL for a site path: a generated card under /og/ when
 * the path maps to one, otherwise the default card.
 */
export const ogImageFor = (path: string): string => {
  const clean = normalizePath(path)
  const page = OG_PAGES.find((p) => p.path === clean)
  if (page) return page.image

  const article = clean.match(NEWS_ARTICLE)
  if (article) return `/og/news/${ogSegment(article[1])}.png`

  const origin = clean.match(ORIGIN_HUB)
  if (origin) return `/og/origins/${ogSegment(origin[1])}.png`

  const suite = clean.match(SUITE)
  if (suite) return `/og/technologies/${ogSegment(suite[1])}.png`

  const platform = clean.match(PLATFORM)
  if (platform) return `/og/platforms/${ogSegment(platform[1])}.png`

  return OG_DEFAULT
}
