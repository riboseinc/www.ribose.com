import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { formatProvenance, renderProvenanceHtml } from './provenance'

describe('formatProvenance & renderProvenanceHtml', () => {
  it('renders signed article with signer, key ID, and provenance attributes', () => {
    const record = { status: 'signed' as const, signer: 'ribose-com', keyId: '2026-01' }
    const view = formatProvenance(record)

    expect(view).toEqual({
      state: 'signed',
      badge: 'Signed',
      summary: 'Signed by ribose-com',
      signer: 'ribose-com',
      keyId: '2026-01',
      detail: 'Key ID: 2026-01',
    })

    const html = renderProvenanceHtml(record)
    expect(html).toContain('data-provenance="signed"')
    expect(html).toContain('data-signer="ribose-com"')
    expect(html).toContain('Signed by ribose-com')
    expect(html).toContain('2026-01')
  })

  it('renders unsigned article for status unsigned and undefined', () => {
    for (const input of [{ status: 'unsigned' as const }, undefined]) {
      const view = formatProvenance(input)
      expect(view.state).toBe('unsigned')
      expect(view.badge).toBe('Unsigned')
      expect(view.summary).toBe('Unsigned article')

      const html = renderProvenanceHtml(input)
      expect(html).toContain('data-provenance="unsigned"')
      expect(html).toContain('data-signer=""')
      expect(html).toContain('Unsigned')
    }
  })

  it('renders unverifiable article with reason and never claims signed', () => {
    const record = {
      status: 'unverifiable' as const,
      signer: 'ribose-com',
      reason: 'unknown key',
    }
    const view = formatProvenance(record)

    expect(view.state).toBe('unverifiable')
    expect(view.badge).toBe('Unverifiable')
    expect(view.summary).toBe('Signature could not be verified')
    expect(view.detail).toContain('unknown key')

    const html = renderProvenanceHtml(record)
    expect(html).toContain('data-provenance="unverifiable"')
    expect(html).toContain('data-signer="ribose-com"')
    expect(html).toContain('Unverifiable')
    expect(html).toContain('unknown key')
    expect(html).not.toContain('Signed by')
    expect(html).not.toContain('>Signed<')
  })

  it('escapes HTML special characters in signer and reason', () => {
    const signedHtml = renderProvenanceHtml({
      status: 'signed',
      signer: '<script>alert("xss")</script>&co',
      keyId: 'k&"1"',
    })
    expect(signedHtml).not.toContain('<script>')
    expect(signedHtml).toContain('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;&amp;co')
    expect(signedHtml).toContain('k&amp;&quot;1&quot;')

    const unverifiableHtml = renderProvenanceHtml({
      status: 'unverifiable',
      signer: "bob's",
      reason: '<img src=x onerror=alert(1)>',
    })
    expect(unverifiableHtml).not.toContain('<img')
    expect(unverifiableHtml).toContain('bob&#39;s')
    expect(unverifiableHtml).toContain('&lt;img src=x onerror=alert(1)&gt;')
  })

  it('wires ArticleProvenance into news/[...slug].astro from article.provenance', () => {
    const slugPage = readFileSync(resolve(process.cwd(), 'src/pages/news/[...slug].astro'), 'utf8')
    expect(slugPage).toContain("import ArticleProvenance from '../../components/ArticleProvenance.astro'")
    expect(slugPage).toContain('<ArticleProvenance')
    expect(slugPage).toContain('provenance={(article as { provenance?: ProvenanceRecord }).provenance}')
  })
})
