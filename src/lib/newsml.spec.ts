import { describe, expect, it } from 'vitest'
import { buildNewsmlItem, buildNewsmlMessage, type NewsmlItemInput } from './newsml'

const item = (over: Partial<NewsmlItemInput> = {}): NewsmlItemInput => ({
  guid: 'urn:ribose:news:2026-01-01:press-x',
  lang: 'en',
  published: '2026-01-01',
  headline: 'A story',
  description: 'The description',
  by: 'Ribose',
  canonical: 'https://www.ribose.com/news/2026-01-01-press-x',
  alternate: 'https://www.ribose.com/news/2026-01-01-press-x',
  bodyHtml: '<p>Body <a href="/news/y">link</a></p>',
  ...over,
})

describe('buildNewsmlItem', () => {
  it('emits itemMeta with canonical and alternate links and contentMeta fields', () => {
    const xml = buildNewsmlItem(item())
    expect(xml).toContain('guid="urn:ribose:news:2026-01-01:press-x"')
    expect(xml).toContain('standard="NewsML-G2" standardversion="2.36" conformance="power"')
    expect(xml).toContain('<link rel="irel:canonical" href="https://www.ribose.com/news/2026-01-01-press-x"/>')
    expect(xml).toContain('<link rel="irel:alternate" href="https://www.ribose.com/news/2026-01-01-press-x"/>')
    expect(xml).toContain('<language tag="en"/>')
    expect(xml).toContain('<headline>A story</headline>')
    expect(xml).toContain('<description>The description</description>')
    expect(xml).toContain('<by>Ribose</by>')
    expect(xml).toContain('<versionCreated>2026-01-01T00:00:00Z</versionCreated>')
  })

  it('includes the body as normalized inline XHTML with absolutized links', () => {
    const xml = buildNewsmlItem(item({ bodyHtml: '<p>Body<br><a href="/news/y">link</a></p>' }))
    expect(xml).toContain('<contentSet>')
    expect(xml).toContain('<inlineXML><html xmlns="http://www.w3.org/1999/xhtml"><p>Body<br /><a href="https://www.ribose.com/news/y">link</a></p></html></inlineXML>')
    expect(xml).toContain('<remoteContent href="https://www.ribose.com/news/2026-01-01-press-x" contenttype="text/html" rendition="rnd:main"/>')
  })

  it('omits contentSet when there is no body', () => {
    const xml = buildNewsmlItem(item({ bodyHtml: undefined }))
    expect(xml).not.toContain('<contentSet>')
  })

  it('escapes XML in every metadata field', () => {
    const xml = buildNewsmlItem(item({
      headline: 'A & B <c>',
      description: '"quoted"',
      by: 'Smith & Co',
    }))
    expect(xml).toContain('<headline>A &amp; B &lt;c&gt;</headline>')
    expect(xml).toContain('<description>&quot;quoted&quot;</description>')
    expect(xml).toContain('<by>Smith &amp; Co</by>')
  })
})

describe('buildNewsmlMessage', () => {
  it('emits a newsMessage with one item per input', () => {
    const xml = buildNewsmlMessage({ items: [item(), item({ guid: 'urn:x' })] })
    expect(xml).toContain('<newsMessage xmlns="http://iptc.org/std/nar/2006-10-01/">')
    expect(xml.match(/<newsItem /g)?.length).toBe(2)
    expect(xml).toContain('<sent>2026-01-01T00:00:00Z</sent>')
    expect(xml).toContain('<sender>Ribose</sender>')
  })

  it('stamps the message from the newest item', () => {
    const xml = buildNewsmlMessage({
      items: [item({ published: '2026-01-01' }), item({ published: '2026-05-06' })],
    })
    expect(xml).toContain('<sent>2026-05-06T00:00:00Z</sent>')
  })
})
