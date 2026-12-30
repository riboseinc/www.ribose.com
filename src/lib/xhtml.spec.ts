import { describe, expect, it } from 'vitest'
import { absolutizeHtml, toXhtmlFragment } from './xhtml'

describe('toXhtmlFragment', () => {
  it('self-closes void elements', () => {
    expect(toXhtmlFragment('<p>a<br>b</p>')).toBe('<p>a<br />b</p>')
    expect(toXhtmlFragment('<hr><img src="/x.png" alt="x">')).toBe('<hr /><img src="/x.png" alt="x" />')
    expect(toXhtmlFragment('<table><colgroup><col width="25%"></colgroup></table>'))
      .toBe('<table><colgroup><col width="25%" /></colgroup></table>')
  })

  it('gives boolean attributes an empty value', () => {
    expect(toXhtmlFragment('<div class="code-block" data-code-block><pre>x</pre></div>'))
      .toBe('<div class="code-block" data-code-block=""><pre>x</pre></div>')
  })

  it('escapes angle brackets that are not known markup', () => {
    expect(toXhtmlFragment('<p>slab-<ordinal>-<hash8>.bin</p>'))
      .toBe('<p>slab-&lt;ordinal&gt;-&lt;hash8&gt;.bin</p>')
  })

  it('preserves XML entities and escapes bare ampersands', () => {
    expect(toXhtmlFragment('<p>a &amp; b &#8217; c & d</p>')).toBe('<p>a &amp; b &#8217; c &amp; d</p>')
  })

  it('closes misnested inline markup in order', () => {
    expect(toXhtmlFragment('<p><code><em>xstat</code></p>')).toBe('<p><code><em>xstat</em></code></p>')
  })

  it('closes elements left open at the end of the fragment', () => {
    expect(toXhtmlFragment('<div><p>text')).toBe('<div><p>text</p></div>')
  })

  it('drops script and style blocks', () => {
    expect(toXhtmlFragment('<p>a</p><script>if (a < b) x()</script><style>p{color:red}</style><p>b</p>'))
      .toBe('<p>a</p><p>b</p>')
  })

  it('normalizes single-quoted and unquoted attributes', () => {
    expect(toXhtmlFragment("<a href='/news/x' class=bare>t</a>"))
      .toBe('<a href="/news/x" class="bare">t</a>')
  })

  it('keeps inline SVG elements and case-sensitive attribute names, closing unpaired children', () => {
    expect(toXhtmlFragment('<svg viewBox="0 0 1 1"><path d="M0,0"/><line x1="0"></svg>'))
      .toBe('<svg viewBox="0 0 1 1"><path d="M0,0" /><line x1="0"></line></svg>')
  })

  it('ignores comments and unknown closing tags', () => {
    expect(toXhtmlFragment('<p>a<!-- c --></p></div>')).toBe('<p>a</p>')
  })
})

describe('absolutizeHtml', () => {
  it('rewrites root-relative href and src attributes against the base', () => {
    expect(absolutizeHtml('<a href="/news/x">x</a><img src="/a.png">', 'https://www.ribose.com/'))
      .toBe('<a href="https://www.ribose.com/news/x">x</a><img src="https://www.ribose.com/a.png">')
  })

  it('leaves protocol-relative, absolute and relative links untouched', () => {
    const html = '<a href="//cdn.example/x">a</a><a href="https://x.org/y">b</a><a href="z.html">c</a>'
    expect(absolutizeHtml(html, 'https://www.ribose.com')).toBe(html)
  })
})
