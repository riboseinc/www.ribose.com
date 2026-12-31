// JSON Feed 1.1 endpoint (#299): the newest 50 stories of the news stream —
// the same selection as the Atom feed — in the format feed readers such as
// Feedly and NetNewsWire subscribe to. The IPTC ninjs feed stays at
// /news-data/feed.json.
import type { APIRoute } from 'astro'
import { newsStream } from '../../lib/newsStream'
import { buildJsonFeed } from '../../lib/jsonFeed'
import { absolutizeHtml } from '../../lib/xhtml'
import { SITE } from '../../lib/seo'

export const JSON_FEED_TITLE = 'Ribose News'
export const JSON_FEED_DESCRIPTION =
  'News from across the Ribose technology network and the full archive since 2012.'

export const GET: APIRoute = async () => {
  const items = (await newsStream()).slice(0, 50).map((i) => ({
    id: i.urn,
    url: `${SITE}${i.href}`,
    title: i.title,
    summary: i.description || i.title,
    datePublished: i.date,
    authors: [{ name: i.by }],
    tags: [i.origin],
    contentHtml: absolutizeHtml(i.bodyHtml, SITE),
  }))
  const feed = buildJsonFeed({
    title: JSON_FEED_TITLE,
    homePageUrl: `${SITE}/news`,
    feedUrl: `${SITE}/news/feed.json`,
    description: JSON_FEED_DESCRIPTION,
    authors: [{ name: 'Ribose' }],
    items,
  })
  return new Response(JSON.stringify(feed, null, 2) + '\n', {
    headers: { 'Content-Type': 'application/feed+json; charset=utf-8' },
  })
}
