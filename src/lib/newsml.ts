// NewsML-G2 (IPTC 2.36 Power) projection of the news stream. Each item
// carries the article's canonical link (its origin site for republished
// stories), an alternate link to the hub article page, contentMeta with
// headline/description/by/language, and the body as inline XHTML plus a
// remote HTML rendition.
//
// The link relation uses the `irel:` qcode scheme — NewsML-G2 types `rel`
// as a QCode (`scheme:code`), and `irel:canonical` is the convention every
// spoke feed on the network emits.
import { escapeXml, xmlDate } from './xml'
import { absolutizeHtml, toXhtmlFragment } from './xhtml'
import { SITE } from './seo'

export interface NewsmlItemInput {
  guid: string
  version?: number
  lang: string
  /** ISO date (YYYY-MM-DD) or datetime */
  published: string
  headline: string
  description?: string
  by: string
  /** absolute canonical URL of the article (the origin site for republished items) */
  canonical: string
  /** absolute URL of the article page on the hub */
  alternate: string
  /** article HTML; normalised to XHTML for inlineXML */
  bodyHtml?: string
  provider?: { qcode: string; name: string }
}

export interface NewsmlMessageInput {
  items: NewsmlItemInput[]
  sender?: string
  /** header <sent> stamp; defaults to the newest item */
  sent?: string
  /** base URL for absolutising links in inline bodies */
  base?: string
}

const DEFAULT_PROVIDER = { qcode: 'nprov:ribose', name: 'Ribose' }

export const buildNewsmlItem = (item: NewsmlItemInput, base: string = SITE): string => {
  const stamp = xmlDate(item.published)
  const provider = item.provider ?? DEFAULT_PROVIDER
  const body = item.bodyHtml ? toXhtmlFragment(absolutizeHtml(item.bodyHtml, base)) : ''
  const contentSet = body
    ? `
      <contentSet>
        <inlineXML><html xmlns="http://www.w3.org/1999/xhtml">${body}</html></inlineXML>
        <remoteContent href="${escapeXml(item.alternate)}" contenttype="text/html" rendition="rnd:main"/>
      </contentSet>`
    : ''
  return `    <newsItem xml:lang="${escapeXml(item.lang)}" standard="NewsML-G2" standardversion="2.36" conformance="power" guid="${escapeXml(item.guid)}" version="${item.version ?? 1}">
      <itemMeta>
        <itemClass qcode="ninat:text"/>
        <provider qcode="${escapeXml(provider.qcode)}">
          <name>${escapeXml(provider.name)}</name>
        </provider>
        <versionCreated>${stamp}</versionCreated>
        <link rel="irel:canonical" href="${escapeXml(item.canonical)}"/>
        <link rel="irel:alternate" href="${escapeXml(item.alternate)}"/>
      </itemMeta>
      <contentMeta>
        <contentCreated>${stamp}</contentCreated>
        <language tag="${escapeXml(item.lang)}"/>
        <headline>${escapeXml(item.headline)}</headline>
        <description>${item.description ? escapeXml(item.description) : ''}</description>
        <by>${escapeXml(item.by)}</by>
      </contentMeta>${contentSet}
    </newsItem>`
}

export const buildNewsmlMessage = (message: NewsmlMessageInput): string => {
  const sent = message.sent
    ?? message.items.map((i) => xmlDate(i.published)).sort().at(-1)
    ?? '1970-01-01T00:00:00Z'
  const items = message.items.map((i) => buildNewsmlItem(i, message.base)).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<newsMessage xmlns="http://iptc.org/std/nar/2006-10-01/">
  <header>
    <sent>${sent}</sent>
    <sender>${escapeXml(message.sender ?? 'Ribose')}</sender>
  </header>
  <itemSet>
${items}
  </itemSet>
</newsMessage>
`
}
