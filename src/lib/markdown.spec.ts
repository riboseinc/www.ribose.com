import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from './markdown'

describe('htmlToMarkdown', () => {
  it('renders headings, paragraphs and inline emphasis', () => {
    expect(htmlToMarkdown('<div class="paragraph"><p>Hello <strong>bold</strong> and <em>quiet</em>.</p></div>')).toBe(
      'Hello **bold** and *quiet*.',
    )
    expect(htmlToMarkdown('<h2 id="_why"><a class="anchor" href="#_why">#</a>Why a wire</h2><div class="paragraph"><p>Text.</p></div>')).toBe(
      '## Why a wire\n\nText.',
    )
  })

  it('renders links, images and inline code', () => {
    expect(htmlToMarkdown('<p>See <a href="https://example.org/a">the docs</a>.<img src="/x.png" alt="A chart"></p>')).toBe(
      'See [the docs](https://example.org/a).![A chart](/x.png)',
    )
    expect(htmlToMarkdown('<p>Run <code>make build</code> now.</p>')).toBe('Run `make build` now.')
    expect(htmlToMarkdown('<p>Use <code>a `tick` here</code>.</p>')).toBe('Use ``a `tick` here``.')
  })

  it('slides bare links through as their URL', () => {
    expect(htmlToMarkdown('<p><a class="bare" href="https://example.org/"></a></p>')).toBe('[https://example.org/](https://example.org/)')
  })

  it('fences code blocks with their language', () => {
    const html = '<div class="listingblock"><div class="content"><pre class="highlight"><code class="language-json" data-lang="json">{\n  "a": 1\n}</code></pre></div></div>'
    expect(htmlToMarkdown(html)).toBe('```json\n{\n  "a": 1\n}\n```')
  })

  it('keeps blank lines inside code blocks', () => {
    const html = '<pre><code>line one\n\n\nline two</code></pre>'
    expect(htmlToMarkdown(html)).toBe('```\nline one\n\n\nline two\n```')
  })

  it('renders unordered, ordered and nested lists', () => {
    expect(htmlToMarkdown('<div class="ulist"><ul><li><p>One</p></li><li><p>Two</p><ul><li><p>Nested</p></li></ul></li></ul></div>')).toBe(
      '- One\n- Two\n\n  - Nested',
    )
    expect(htmlToMarkdown('<ol><li>First</li><li>Second</li></ol>')).toBe('1. First\n2. Second')
  })

  it('renders blockquotes', () => {
    expect(htmlToMarkdown('<blockquote><div class="paragraph"><p>Quoted line</p></div></blockquote>')).toBe('> Quoted line')
  })

  it('renders admonitions as labelled blockquotes', () => {
    const html = '<div class="admonitionblock note"><table><tr><td class="icon"><div class="title">Note</div></td><td class="content">Mind the <code>gap</code>.</td></tr></table></div>'
    expect(htmlToMarkdown(html)).toBe('> **Note**\n>\n> Mind the `gap`.')
  })

  it('renders tables as pipe tables, escaping cell pipes', () => {
    const html = '<table><thead><tr><th>Name</th><th>Note</th></tr></thead><tbody><tr><td>RNP</td><td>a | b</td></tr><tr><td>Confium</td><td>c</td></tr></tbody></table>'
    expect(htmlToMarkdown(html)).toBe('| Name | Note |\n| --- | --- |\n| RNP | a &#124; b |\n| Confium | c |')
  })

  it('renders definition lists', () => {
    expect(htmlToMarkdown('<dl><dt>Unit</dt><dd>kilogram</dd></dl>')).toBe('**Unit**\n: kilogram')
  })

  it('renders figures: images with captions, SVG diagrams by their label', () => {
    expect(htmlToMarkdown('<figure><img src="/a.png" alt="Arch"><figcaption>Figure 1. Arch</figcaption></figure>')).toBe(
      '![Arch](/a.png)\n\n*Figure 1. Arch*',
    )
    expect(htmlToMarkdown('<figure role="img" aria-label="Diagram: flow"><svg><title>Flow</title><rect/></svg></figure>')).toBe(
      '*Diagram: flow*',
    )
  })

  it('renders MathML as inline math text', () => {
    expect(htmlToMarkdown('<p>Value <math><mrow><mi>k</mi><mi>g</mi></mrow></math>.</p>')).toBe('Value $kg$.')
  })

  it('decodes entities and preserves prose angle brackets that are not markup', () => {
    expect(htmlToMarkdown('<p>Ribose&#8217;s slab-&lt;hash8&gt;.bin &amp; more</p>')).toBe('Ribose’s slab-\\<hash8\\>.bin & more')
    expect(htmlToMarkdown('<p>slab-<hash8>.bin</p>')).toBe('slab-\\<hash8\\>.bin')
  })

  it('drops scripts, styles and comments', () => {
    expect(htmlToMarkdown('<p>Keep</p><script>alert(1)</script><style>p{}</style><!-- gone --><p>This</p>')).toBe('Keep\n\nThis')
  })

  it('returns an empty string for an empty body', () => {
    expect(htmlToMarkdown('')).toBe('')
  })
})
