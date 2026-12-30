// XHTML normalisation for feed bodies (NewsML-G2 inlineXML, Atom content).
// Article bodies are Asciidoctor/wire HTML5: valid HTML, but not always
// well-formed XML — void elements without a closing slash (`<br>`, `<col>`),
// boolean attributes (`data-code-block`), raw angle brackets in prose
// (`slab-<hash8>.bin`), and occasionally misnested inline markup. A feed is
// XML, so bodies are tokenised and re-serialised as well-formed XHTML: void
// elements self-close, boolean attributes get empty values, unknown tags are
// escaped as text, and unclosed or mismatched elements are closed in order.
//
// Script and style blocks are dropped: they carry no article content and
// would need CDATA processing to survive as XML.

const VOID = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
])

const RAW_SKIP = new Set(['script', 'style'])

// HTML5 elements plus the inline SVG / MathML elements Asciidoctor emits.
// Shared with the Markdown converter so both agree on what is markup.
export const ELEMENTS = new Set([
  'a', 'abbr', 'address', 'article', 'aside', 'b', 'bdi', 'bdo', 'blockquote', 'br',
  'caption', 'cite', 'code', 'col', 'colgroup', 'dd', 'del', 'details', 'dfn', 'div',
  'dl', 'dt', 'em', 'figcaption', 'figure', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'header', 'hr', 'i', 'img', 'input', 'ins', 'kbd', 'li', 'main', 'mark', 'nav', 'ol',
  'p', 'pre', 'q', 'rp', 'rt', 'ruby', 's', 'samp', 'section', 'small', 'span', 'strong',
  'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'time', 'tr',
  'u', 'ul', 'var', 'wbr',
  // SVG
  'svg', 'circle', 'clipPath', 'defs', 'desc', 'ellipse', 'g', 'line', 'linearGradient',
  'marker', 'mask', 'path', 'pattern', 'polygon', 'polyline', 'radialGradient', 'rect',
  'stop', 'symbol', 'text', 'title', 'tspan', 'use',
  // MathML
  'math', 'annotation', 'menclose', 'mfrac', 'mglyph', 'mi', 'mmultiscripts', 'mn', 'mo',
  'mover', 'mpadded', 'mphantom', 'mprescripts', 'mroot', 'mrow', 'ms', 'mspace', 'msqrt',
  'mstyle', 'msub', 'msubsup', 'msup', 'mtable', 'mtd', 'mtext', 'mtr', 'munder',
  'munderover', 'none', 'semantics',
].map((n) => n.toLowerCase()))

const escapeText = (text: string): string =>
  text
    .replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

const escapeAttrValue = (value: string): string =>
  value.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"/g, '&quot;')

/** Find the `>` closing a tag, skipping quoted attribute values. */
const findTagEnd = (html: string, from: number): number => {
  let quote = ''
  for (let i = from; i < html.length; i++) {
    const ch = html[i]
    if (quote) {
      if (ch === quote) quote = ''
    } else if (ch === '"' || ch === "'") {
      quote = ch
    } else if (ch === '>') {
      return i
    }
  }
  return -1
}

/** Normalise an attribute string: boolean attributes gain an empty value,
 * single-quoted and unquoted values become double-quoted XML attributes.
 * Attribute name case is preserved (SVG's `viewBox` is case-sensitive). */
const normalizeAttrs = (raw: string): string => {
  const out: string[] = []
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g
  let m: RegExpExecArray | null
  while ((m = re.exec(raw))) {
    const value = m[2] ?? m[3] ?? m[4] ?? ''
    out.push(`${m[1]}="${escapeAttrValue(value)}"`)
  }
  return out.join(' ')
}

/** Re-serialise an HTML fragment as well-formed XHTML. */
export const toXhtmlFragment = (html: string): string => {
  let out = ''
  // open elements, keeping the original case for closing tags (SVG)
  const stack: { name: string; emit: string }[] = []
  const closeTo = (name: string): void => {
    const idx = stack.map((el) => el.name).lastIndexOf(name)
    if (idx === -1) return
    while (stack.length > idx) out += `</${stack.pop()!.emit}>`
  }
  let i = 0
  while (i < html.length) {
    const lt = html.indexOf('<', i)
    if (lt === -1) {
      out += escapeText(html.slice(i))
      break
    }
    out += escapeText(html.slice(i, lt))
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4)
      i = end === -1 ? html.length : end + 3
      continue
    }
    if (html[lt + 1] === '!' || html[lt + 1] === '?') {
      const end = html.indexOf('>', lt)
      i = end === -1 ? html.length : end + 1
      continue
    }
    const m = /^<(\/?)([a-zA-Z][a-zA-Z0-9-]*)(?=[\s/>])/.exec(html.slice(lt, lt + 64))
    if (!m) {
      out += '&lt;'
      i = lt + 1
      continue
    }
    const rawName = m[2]
    const name = rawName.toLowerCase()
    if (!ELEMENTS.has(name) && !RAW_SKIP.has(name)) {
      // not markup (e.g. "slab-<hash8>.bin" in prose): emit as text
      out += '&lt;'
      i = lt + 1
      continue
    }
    const end = findTagEnd(html, lt + m[0].length)
    if (end === -1) {
      out += '&lt;'
      i = lt + 1
      continue
    }
    const inner = html.slice(lt + m[0].length, end)
    i = end + 1
    if (m[1] === '/') {
      if (!RAW_SKIP.has(name)) closeTo(name)
      continue
    }
    if (RAW_SKIP.has(name)) {
      const close = new RegExp(`</${name}\\s*>`, 'i').exec(html.slice(i))
      i = close ? i + close.index + close[0].length : html.length
      continue
    }
    let attrs = inner.trim()
    const selfClose = attrs.endsWith('/')
    if (selfClose) attrs = attrs.slice(0, -1).trim()
    const attrStr = normalizeAttrs(attrs)
    const open = `<${rawName}${attrStr ? ` ${attrStr}` : ''}`
    if (VOID.has(name) || selfClose) {
      out += `${open} />`
    } else {
      out += `${open}>`
      stack.push({ name, emit: rawName })
    }
  }
  while (stack.length) out += `</${stack.pop()!.emit}>`
  return out
}

/** Rewrite root-relative href/src attributes to absolute URLs against `base`. */
export const absolutizeHtml = (html: string, base: string): string =>
  html.replace(/\b(href|src)="\/(?!\/)/g, `$1="${base.replace(/\/+$/, '')}/`)
