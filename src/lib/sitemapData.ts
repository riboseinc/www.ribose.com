// Filesystem loader for the sitemap lastmod inputs (#300). astro.config.mjs
// calls this lazily from @astrojs/sitemap's serialize hook, which runs at
// astro:build:done — after every route has rendered, so the spoke news index
// has already populated .wire-cache and the origin/domain/digest dates match
// the pages the build produced. CI restores .wire-cache from the action
// cache; on a cold cache the build itself fills it before this runs.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { parse as parseYaml } from 'yaml'
import { splitFrontmatter } from './frontmatter'
import { isIsoDate, type DatedAdvisory, type DatedStory, type SitemapDatesInput } from './sitemapDates'

const WIRE_PACKAGE = 'node_modules/@riboseinc/wire'
const WIRE_CACHE = '.wire-cache/newsml'
const POST_DIRS = [
  'src/content/posts',
  'src/content/posts-zh-hant',
  'src/content/posts-zh-hans',
]

interface SiteEntry {
  id: string
  name: string
  newsml?: string
}

interface WireIndexEntry {
  id: string
  version: number
  originSite: string
  published?: string | null
}

export interface SpokeIndexItem {
  date: string
  slug: string
  withdrawn: boolean
}

const readText = (file: string): string | null =>
  existsSync(file) ? readFileSync(file, 'utf8') : null

/** Migrated posts: the publication date is the filename's date prefix; the
 * language editions share the slug, so each contributes its own date. */
export const loadPostStories = (root: string): DatedStory[] => {
  const stories: DatedStory[] = []
  for (const rel of POST_DIRS) {
    const dir = path.join(root, rel)
    if (!existsSync(dir)) continue
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.adoc')) continue
      const date = file.slice(0, 10)
      if (!isIsoDate(date)) continue
      const { frontmatter } = splitFrontmatter(readFileSync(path.join(dir, file), 'utf8'))
      stories.push({
        date,
        origin: 'ribose.com',
        ...(frontmatter.archived === true ? { archived: true } : {}),
      })
    }
  }
  return stories
}

/** The published wire output inlined in @riboseinc/wire. Only the newest
 * version of a story is current, as in wireSource. */
export const loadWireStories = (root: string): DatedStory[] => {
  const raw = readText(path.join(root, WIRE_PACKAGE, 'publish/index-full.json'))
  if (!raw) return []
  const parsed = JSON.parse(raw) as { articles?: WireIndexEntry[] }
  const current = new Map<string, WireIndexEntry>()
  for (const entry of parsed.articles ?? []) {
    const seen = current.get(entry.id)
    if (!seen || entry.version > seen.version) current.set(entry.id, entry)
  }
  const stories: DatedStory[] = []
  for (const entry of current.values()) {
    const date = entry.published?.slice(0, 10) ?? ''
    if (!isIsoDate(date)) continue
    stories.push({ date, origin: entry.originSite.replace(/-/g, '.') })
  }
  return stories
}

/** The items of a NewsML-G2 index: the guid carries date and slug
 * (urn:ribose:news:YYYY-MM-DD:<site>:<slug>), and a withdrawn item carries
 * pubStatus="withdrawn" on its newsItem element. */
export const spokeIndexItems = (xml: string): SpokeIndexItem[] => {
  const items: SpokeIndexItem[] = []
  for (const block of xml.split('<newsItem').slice(1)) {
    const openTag = block.slice(0, block.indexOf('>') + 1)
    const guid = /\bguid="([^"]+)"/.exec(openTag)?.[1]
    if (!guid) continue
    const [date, , slug] = guid.replace(/^urn:ribose:news:/, '').split(':')
    if (!date || !slug) continue
    items.push({ date, slug, withdrawn: /\bpubStatus="withdrawn"/i.test(openTag) })
  }
  return items
}

// spokeSource skips an item whose article has no body; an inlineXML body is
// anything beyond the XHTML wrapper.
const hasBody = (articleXml: string): boolean => {
  const inline = /<inlineXML>([\s\S]*?)<\/inlineXML>/.exec(articleXml)?.[1] ?? ''
  return inline.replace(/<\/?html\b[^>]*>/g, '').trim().length > 0
}

const loadSites = (root: string): SiteEntry[] => {
  const raw = readText(path.join(root, WIRE_PACKAGE, 'registries/sites.yaml'))
  if (!raw) return []
  return ((parseYaml(raw) as { sites?: SiteEntry[] })?.sites) ?? []
}

/** Spoke stories the hub imported into the news index. The feed index and
 * article packages live in the build's .wire-cache. */
export const loadSpokeStories = (root: string): DatedStory[] => {
  const stories: DatedStory[] = []
  for (const site of loadSites(root)) {
    if (!site.newsml) continue
    const siteDir = path.join(root, WIRE_CACHE, site.id)
    const indexXml = readText(path.join(siteDir, 'newsml.xml'))
    if (!indexXml) continue
    for (const item of spokeIndexItems(indexXml)) {
      if (item.withdrawn || !isIsoDate(item.date)) continue
      const articleXml = readText(
        path.join(siteDir, 'articles', `${item.date}-${item.slug}`, 'newsml.xml'),
      )
      if (!articleXml || !hasBody(articleXml)) continue
      stories.push({ date: item.date, origin: site.name })
    }
  }
  return stories
}

/** Advisory dates come from their frontmatter, falling back to the slug date. */
export const loadAdvisoryDates = (root: string): DatedAdvisory[] => {
  const dir = path.join(root, 'src/content/advisories')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((file) => file.endsWith('.adoc'))
    .map((file) => {
      const slug = file.replace(/\.adoc$/, '')
      const { frontmatter } = splitFrontmatter(readFileSync(path.join(dir, file), 'utf8'))
      const raw = frontmatter.date
      const fromFrontmatter =
        raw instanceof Date ? raw.toISOString().slice(0, 10) : String(raw ?? '').slice(0, 10)
      const fromSlug = /ra-(\d{4}-\d{2}-\d{2})/.exec(slug)?.[1] ?? ''
      return { slug, date: isIsoDate(fromFrontmatter) ? fromFrontmatter : fromSlug }
    })
}

export const loadSitemapDatesInput = (root: string): SitemapDatesInput => ({
  stories: [
    ...loadPostStories(root),
    ...loadWireStories(root),
    ...loadSpokeStories(root),
  ],
  advisories: loadAdvisoryDates(root),
})
