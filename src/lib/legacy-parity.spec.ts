import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { team, advisors, hallOfFame } from './collections'

// Jekyll-era URLs and the people/Hall-of-Fame data it rendered are parity
// requirements, not nice-to-haves: this spec keeps the redirect map and the
// restored collections from silently disappearing again.
const cfg = readFileSync(new URL('../../astro.config.mjs', import.meta.url), 'utf8')
const pairs = (name: string): [string, string][] => {
  const block = cfg.match(new RegExp(`${name}\\s*[=:]\\s*\\{([\\s\\S]*?)\\n\\s*\\}`))?.[1] ?? ''
  return [...block.matchAll(/'([^']+)':\s*'([^']+)'/g)].map((m) => [m[1], m[2]])
}
const redirects = new Map([
  ...pairs('redirects'),
  ...pairs('projectRedirects'),
  ...pairs('frontmatterDatedPosts'),
])

const PROJECTS = [
  'capsium', 'confium', 'cryptode', 'fontist', 'glossarist', 'interscript',
  'lutaml', 'metanorma', 'nereon', 'paneron', 'parsanol', 'plurimath',
  'relaton', 'riffol', 'rnp', 'tebako',
]

const DIST_DIR = new URL('../../dist', import.meta.url)
const PUBLIC_REDIRECTS = new URL('../../public/_redirects', import.meta.url)
const DIST_REDIRECTS = new URL('../../dist/_redirects', import.meta.url)
const CF_STATIC_REDIRECT_LIMIT = 2000
const CF_REDIRECT_LINE = /^(\/\S+)\s+((?:\/|https?:\/\/)\S+)\s+(301|302|303|307|308)$/

function parseRedirectsFile(fileUrl: URL): { lines: string[]; staticRules: string[] } {
  const raw = readFileSync(fileUrl, 'utf8')
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'))
  const staticRules = lines.filter((l) => {
    const [src] = l.split(/\s+/)
    return src && !src.includes('*') && !src.includes(':')
  })
  return { lines, staticRules }
}

describe('legacy URL parity', () => {
  it('every old project index page redirects to its technology page', () => {
    for (const id of PROJECTS) {
      expect(redirects.get(`/projects/${id}/index`), id).toBe(`/technologies/${id}`)
    }
  })

  it('the five frontmatter-dated post URLs redirect to their Astro posts', () => {
    const posts = {
      '/blog/2015-05-19/ribose-update-new-poll-capp': '/news/2015-06-18-ribose-update-new-poll-capp',
      '/blog/2016-09-25/ribose-achieves-cloud-industry-s-first-kitemark-for-secure-digital-transactions': '/news/2016-10-04-ribose-achieves-cloud-industry-s-first-kitemark-for-secure-digital-transactions',
      '/blog/2016-09-28/ribose-named-best-new-collaboration-service-best-new-social-business-solution-and-best-social-coll': '/news/2016-10-04-ribose-named-best-new-collaboration-service-best-new-social-business-solution-and-best-social-coll',
      '/blog/2021-01-07/ribose-deployed-bibxml-service-in-aws-eks-fargate': '/news/2022-01-07-ribose-deployed-bibxml-service-in-aws-eks-fargate',
      '/blog/2022-12-13/ribose-achieves-continued-verified-compliance-to-bs-202000-2022-through-annual-assessment-program-with-bsi-pacific-limited': '/news/2022-12-13-ribose-achieves-continued-verified-compliance-to-bs-202000:2022-through-annual-assessment-program-with-bsi-pacific-limited',
    }
    for (const [from, to] of Object.entries(posts)) {
      expect(redirects.get(from), from).toBe(to)
    }
  })

  it('the specs URL points at its replacement', () => {
    expect(redirects.get('/specs')).toBe('/technologies')
  })

  it('serves /sitemap.xml -> /sitemap-index.xml as a true HTTP 301 via Cloudflare Pages _redirects without a shadowing stub', () => {
    // Astro static redirects emit dist/sitemap.xml/index.html, which shadows _redirects on Cloudflare Pages.
    expect(redirects.has('/sitemap.xml')).toBe(false)

    expect(existsSync(PUBLIC_REDIRECTS)).toBe(true)
    const pub = parseRedirectsFile(PUBLIC_REDIRECTS)
    expect(pub.lines).toContain('/sitemap.xml /sitemap-index.xml 301')
    for (const line of pub.lines) {
      expect(line, `invalid _redirects rule: ${line}`).toMatch(CF_REDIRECT_LINE)
    }
    expect(pub.staticRules.length).toBeLessThanOrEqual(CF_STATIC_REDIRECT_LIMIT)

    if (existsSync(DIST_DIR)) {
      expect(existsSync(DIST_REDIRECTS)).toBe(true)
      const dist = parseRedirectsFile(DIST_REDIRECTS)
      expect(dist.lines).toContain('/sitemap.xml /sitemap-index.xml 301')
      for (const line of dist.lines) {
        expect(line, `invalid dist/_redirects rule: ${line}`).toMatch(CF_REDIRECT_LINE)
      }
      expect(dist.staticRules.length).toBeLessThanOrEqual(CF_STATIC_REDIRECT_LIMIT)

      expect(existsSync(new URL('../../dist/sitemap.xml', import.meta.url))).toBe(false)
      expect(existsSync(new URL('../../dist/sitemap.xml/index.html', import.meta.url))).toBe(false)
    }
  })

  it('the CVE JSON files are published under public/cves', () => {
    for (const id of ['CVE-2021-33589', 'CVE-2023-29479', 'CVE-2023-29480', 'CVE-2025-13470']) {
      const file = new URL(`../../public/cves/${id}.json`, import.meta.url)
      expect(existsSync(file), id).toBe(true)
      const record = JSON.parse(readFileSync(file, 'utf8'))
      expect(record.containers?.cna?.descriptions?.length, id).toBeGreaterThan(0)
    }
  })

  it('the OpenPGP keys are published at the old path too', () => {
    for (const name of ['31AF5A24D861EFCB7CB79A1924900CE0AEFB5417-50DA59D5B9134FA2DB1EB20CFB829AB5D0FE017F.asc', 'BEDBA05C1E6EE2DFB4BA72E1EC5D520AD90A7262-A845A5BD622556E89D7763B5EB06D1696BEC4C90.asc']) {
      expect(existsSync(new URL(`../../public/openpgp_keys/${name}`, import.meta.url)), name).toBe(true)
      expect(existsSync(new URL(`../../public/openpgp/${name}`, import.meta.url)), name).toBe(true)
    }
  })
})

describe('restored people data', () => {
  it('renders the three team bios and four advisors', () => {
    expect(team().map((p) => p.fullName)).toEqual(['Ronald Tse', 'Koon Wa Kwan', 'Jeffrey Lau'])
    expect(advisors().map((p) => p.fullName)).toEqual([
      'Alexander Reid Hamilton', 'Prof. David W.L. Cheung', 'David Douglas', 'A. Rama Krishna',
    ])
  })

  it('keeps the Security Hall of Fame entries', () => {
    const years = hallOfFame().years_hofs ?? []
    expect(years.flatMap((y) => y.hofs)).toEqual(['Jens Mueller', 'Shreyash Khare'])
  })
})
