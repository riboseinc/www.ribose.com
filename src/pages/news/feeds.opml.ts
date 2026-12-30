// OPML 2.0 outline for one-click subscription: the hub Atom feed, every
// per-origin Atom feed, and the network sites' own NewsML-G2 feeds.
import type { APIRoute } from 'astro'
import { indexArticles } from '../../lib/newsIndex'
import { originGroups } from '../../lib/originHubs'
import { networkSites } from '../../lib/networkSites'
import { escapeXml } from '../../lib/xml'
import { SITE } from '../../lib/seo'

const outline = (attrs: Record<string, string>, indent: string): string =>
  `${indent}<outline ${Object.entries(attrs).map(([k, v]) => `${k}="${escapeXml(v)}"`).join(' ')}/>`

export const GET: APIRoute = async () => {
  const groups = originGroups(await indexArticles()).sort((a, b) => a.label.localeCompare(b.label))
  const sites = networkSites().filter((site) => site.newsml)

  const hub = outline({
    text: 'Ribose News',
    title: 'Ribose News',
    type: 'rss',
    xmlUrl: `${SITE}/news/feed.xml`,
    htmlUrl: `${SITE}/news`,
  }, '    ')

  const origins = groups.map((group) =>
    outline({
      text: `${group.label} — Ribose News`,
      title: `${group.label} — Ribose News`,
      type: 'rss',
      xmlUrl: `${SITE}/news/origin/${group.slug}/feed.xml`,
      htmlUrl: `${SITE}/news/origin/${group.slug}`,
    }, '      '),
  ).join('\n')

  const spokes = sites.map((site) =>
    outline({
      text: `${site.name} — NewsML-G2`,
      title: `${site.name} — NewsML-G2`,
      type: 'xml',
      xmlUrl: site.newsml!,
      htmlUrl: `${site.url.replace(/\/+$/, '')}${site.news_path ?? '/'}`,
    }, '      '),
  ).join('\n')

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head>
    <title>Ribose News network feeds</title>
    <ownerName>Ribose</ownerName>
    <ownerId>${SITE}</ownerId>
    <docs>https://opml.org/spec2.opml</docs>
  </head>
  <body>
    ${hub}
    <outline text="Ribose News — by origin" title="Ribose News — by origin">
${origins}
    </outline>
    <outline text="Network sites — NewsML-G2" title="Network sites — NewsML-G2">
${spokes}
    </outline>
  </body>
</opml>
`
  return new Response(body, { headers: { 'Content-Type': 'text/x-opml; charset=utf-8' } })
}
