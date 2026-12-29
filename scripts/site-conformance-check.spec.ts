import { describe, expect, it } from 'vitest'
import { extractHrefs } from './site-conformance-check.mjs'

describe('extractHrefs', () => {
  it('collects hrefs from real tags', () => {
    const html = `
      <a href="/news/">news</a>
      <a href='https://www.ribose.com/privacy/'>privacy</a>
      <link rel="canonical" href="/terms/">
      <img src="/logo.svg" alt="">
    `
    expect(extractHrefs(html)).toEqual([
      '/news/',
      'https://www.ribose.com/privacy/',
      '/terms/',
    ])
  })

  it('ignores href= in code-sample text, including entity-escaped markup', () => {
    // The relaton API roundup shape: Atom XML shown inside <pre><code>,
    // entity-escaped so a raw href= scan would decode it into `"https://…"/>`.
    const ent = (name: string) => `&${name};`
    const snippet =
      `<pre><code class="language-xml">` +
      `${ent('lt')}link rel=${ent('quot')}alternate${ent('quot')} ` +
      `href=${ent('quot')}https://api.relaton.org/v3/documents?flavor=aami${ent('quot')}/${ent('gt')}` +
      `</code></pre>`
    expect(extractHrefs(snippet)).toEqual([])
  })

  it('ignores a real-looking tag nested inside a code sample', () => {
    expect(
      extractHrefs(
        '<pre><code class="language-html"><a href="/not-a-link/">x</a></code></pre>',
      ),
    ).toEqual([])
  })

  it('ignores href= as visible text outside tags', () => {
    expect(extractHrefs('<p>Use href="/api/" for the endpoint.</p>')).toEqual([])
  })

  it('still finds the real attribute when the anchor text is "href="', () => {
    expect(extractHrefs('<a href="/x/">href=</a>')).toEqual(['/x/'])
  })

  it('does not match xlink:href', () => {
    expect(extractHrefs('<svg><use xlink:href="#icon"/></svg>')).toEqual([])
  })

  it('decodes entities in attribute values', () => {
    expect(extractHrefs('<a href="/a&b/">x</a>')).toEqual(['/a&b/'])
  })
})
