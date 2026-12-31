// Atom feed for one portfolio domain's stories: /news/domain/<id>/feed.xml.
import type { APIRoute } from 'astro'
import { indexArticles } from '../../../../lib/newsIndex'
import { domainGroups, type DomainHub } from '../../../../lib/domainHubs'
import { buildAtomFeed } from '../../../../lib/atom'
import { absolutizeHtml } from '../../../../lib/xhtml'
import { SITE } from '../../../../lib/seo'

export async function getStaticPaths() {
  const hubs = domainGroups(await indexArticles())
  return hubs.map((hub) => ({ params: { domain: hub.id }, props: { hub } }))
}

export const GET: APIRoute = async ({ props }) => {
  const { hub } = props as { hub: DomainHub }
  const feedUrl = `${SITE}/news/domain/${hub.id}/feed.xml`
  const entries = hub.articles.slice(0, 50).map((a) => ({
    id: a.urn,
    title: a.title,
    href: `${SITE}${a.href}`,
    updated: a.date,
    summary: a.subheadline || a.title,
    author: a.authors.length > 0 ? a.authors.map((x) => x.name).join(', ') : 'Ribose',
    category: a.origin,
    contentHtml: absolutizeHtml(a.bodyHtml, SITE),
    canonical: a.canonical,
  }))
  const body = buildAtomFeed({
    title: `${hub.name} — Ribose News`,
    id: feedUrl,
    selfHref: feedUrl,
    alternateHref: `${SITE}/news/domain/${hub.id}`,
    entries,
  })
  return new Response(body, { headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' } })
}
