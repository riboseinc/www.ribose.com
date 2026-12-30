// NewsML-G2 (IPTC 2.35) projection of the news stream.
import { newsStream } from '../../lib/newsStream'
import { buildNewsmlMessage } from '../../lib/newsml'
import { SITE } from '../../lib/seo'
import type { APIRoute } from 'astro'

export const GET: APIRoute = async () => {
  const items = (await newsStream()).slice(0, 100).map((i) => ({
    guid: i.urn,
    lang: i.lang,
    published: i.date,
    headline: i.title,
    description: i.description,
    by: i.by,
    canonical: i.canonical,
    alternate: `${SITE}${i.href}`,
    bodyHtml: i.bodyHtml,
  }))
  const body = buildNewsmlMessage({ items })
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } })
}
