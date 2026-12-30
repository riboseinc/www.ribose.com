// Atom feed for one origin's stories: /news/origin/<slug>/feed.xml.
import type { APIRoute } from 'astro'
import { indexArticles } from '../../../../lib/newsIndex'
import { originGroups, type OriginGroup } from '../../../../lib/originHubs'
import { buildAtomFeed } from '../../../../lib/atom'
import { absolutizeHtml } from '../../../../lib/xhtml'
import { SITE } from '../../../../lib/seo'

export async function getStaticPaths() {
  const groups = originGroups(await indexArticles())
  return groups.map((group) => ({ params: { origin: group.slug }, props: { group } }))
}

export const GET: APIRoute = async ({ props }) => {
  const { group } = props as { group: OriginGroup }
  const feedUrl = `${SITE}/news/origin/${group.slug}/feed.xml`
  const entries = group.articles.slice(0, 50).map((a) => ({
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
    title: `${group.label} — Ribose News`,
    id: feedUrl,
    selfHref: feedUrl,
    alternateHref: `${SITE}/news/origin/${group.slug}`,
    entries,
  })
  return new Response(body, { headers: { 'Content-Type': 'application/atom+xml; charset=utf-8' } })
}
