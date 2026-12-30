// Atom 1.0 serialisation for the hub's news streams: the whole stream
// (/news/feed.xml) and one feed per origin (/news/origin/<slug>/feed.xml).
// Entries carry the summary, author, origin category and the article body
// (`content type="html"`), with absolute URLs throughout.
import { escapeXml, xmlDate } from './xml'

export interface AtomEntryInput {
  /** stable entry identifier (the story URN) */
  id: string
  title: string
  /** absolute URL of the article page on the hub */
  href: string
  /** ISO date (YYYY-MM-DD) or datetime */
  updated: string
  summary?: string
  author?: string
  /** origin label, e.g. "Expressir" */
  category?: string
  /** article body as HTML — escaped into <content type="html"> */
  contentHtml?: string
  /** absolute canonical URL when the article is republished from an origin site */
  canonical?: string
}

export interface AtomFeedInput {
  title: string
  /** absolute feed identifier (the feed's own canonical URL) */
  id: string
  /** absolute URL of the feed itself */
  selfHref: string
  /** absolute URL of the page the feed describes */
  alternateHref: string
  /** feed-level updated stamp; defaults to the newest entry */
  updated?: string
  author?: string
  entries: AtomEntryInput[]
}

const entryXml = (e: AtomEntryInput): string => {
  const lines = [
    '  <entry>',
    `    <title>${escapeXml(e.title)}</title>`,
    `    <id>${escapeXml(e.id)}</id>`,
    `    <link rel="alternate" type="text/html" href="${escapeXml(e.href)}"/>`,
  ]
  if (e.canonical && e.canonical !== e.href) {
    lines.push(`    <link rel="related" type="text/html" href="${escapeXml(e.canonical)}"/>`)
  }
  lines.push(`    <updated>${xmlDate(e.updated)}</updated>`)
  if (e.summary) lines.push(`    <summary>${escapeXml(e.summary)}</summary>`)
  if (e.author) lines.push(`    <author><name>${escapeXml(e.author)}</name></author>`)
  if (e.category) lines.push(`    <category term="${escapeXml(e.category)}"/>`)
  if (e.contentHtml) lines.push(`    <content type="html">${escapeXml(e.contentHtml)}</content>`)
  lines.push('  </entry>')
  return lines.join('\n')
}

export const buildAtomFeed = (feed: AtomFeedInput): string => {
  const updated = feed.updated
    ?? feed.entries.map((e) => xmlDate(e.updated)).sort().at(-1)
    ?? '1970-01-01T00:00:00Z'
  const entries = feed.entries.map(entryXml).join('\n')
  return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${escapeXml(feed.title)}</title>
  <id>${escapeXml(feed.id)}</id>
  <link rel="self" type="application/atom+xml" href="${escapeXml(feed.selfHref)}"/>
  <link rel="alternate" type="text/html" href="${escapeXml(feed.alternateHref)}"/>
  <updated>${updated}</updated>
  <author><name>${escapeXml(feed.author ?? 'Ribose')}</name></author>
${entries}${entries ? '\n' : ''}</feed>
`
}
