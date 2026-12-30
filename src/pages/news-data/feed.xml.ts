// Atom feed for the news stream.
import { newsStream } from '../../lib/newsStream'
import { buildAtomFeed } from '../../lib/atom'
import { absolutizeHtml } from '../../lib/xhtml'
import { SITE } from '../../lib/seo'
import type { APIRoute } from 'astro'

export const GET: APIRoute = async () => {
  const entries = (await newsStream()).slice(0, 50).map((i) => ({
    id: i.urn,
    title: i.title,
    href: `${SITE}${i.href}`,
    updated: i.date,
    summary: i.description || i.title,
    author: i.by,
    category: i.origin,
    contentHtml: absolutizeHtml(i.bodyHtml, SITE),
    canonical: i.canonical,
  }))
  const body = buildAtomFeed({
    title: 'Ribose News',
    id: `${SITE}/news/feed.xml`,
    selfHref: `${SITE}/news/feed.xml`,
    alternateHref: `${SITE}/news`,
    entries,
  })
  return new Response(body, { headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' } })
}
