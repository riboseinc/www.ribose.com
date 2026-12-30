// Deterministic HTML → Markdown conversion for the article renditions.
// Covers the markup the hub renders: Asciidoctor's HTML5 (wire items and
// migrated posts) and the spoke sites' inline XHTML (tables, definition
// lists, figures, inline SVG and MathML). No DOM, no dependencies.
import { decodeEntities } from './htmlText'
import { ELEMENTS } from './xhtml'

interface El {
  tag: string
  attrs: Record<string, string>
  children: Node[]
}
type Node = El | string

const VOID = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
])
const SKIP = new Set(['script', 'style', 'noscript', 'template'])
const BLOCK = new Set([
  'address', 'article', 'aside', 'blockquote', 'dd', 'details', 'div', 'dl', 'dt',
  'figcaption', 'figure', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header',
  'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'summary', 'table', 'ul',
])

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

const parseAttrs = (raw: string): Record<string, string> => {
  const attrs: Record<string, string> = {}
  const re = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g
  let m: RegExpExecArray | null
  while ((m = re.exec(raw))) attrs[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '')
  return attrs
}

/** Parse an HTML fragment into a node tree. Unknown `<...>` sequences stay
 *  literal text (prose such as `slab-<hash8>.bin` is not markup). */
const parse = (html: string): Node[] => {
  const root: El = { tag: '#root', attrs: {}, children: [] }
  const stack: El[] = [root]
  const append = (node: Node) => { stack[stack.length - 1]!.children.push(node) }
  let i = 0
  while (i < html.length) {
    const lt = html.indexOf('<', i)
    if (lt === -1) { append(decodeEntities(html.slice(i))); break }
    if (lt > i) append(decodeEntities(html.slice(i, lt)))
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4)
      i = end === -1 ? html.length : end + 3
      continue
    }
    if (html.startsWith('<![CDATA[', lt)) {
      const end = html.indexOf(']]>', lt + 9)
      append(decodeEntities(html.slice(lt + 9, end === -1 ? html.length : end)))
      i = end === -1 ? html.length : end + 3
      continue
    }
    if (html[lt + 1] === '!' || html[lt + 1] === '?') {
      const end = html.indexOf('>', lt)
      i = end === -1 ? html.length : end + 1
      continue
    }
    const m = /^<(\/?)([a-zA-Z][a-zA-Z0-9-]*)(?=[\s/>])/.exec(html.slice(lt, lt + 64))
    if (!m) { append('<'); i = lt + 1; continue }
    const tag = m[2]!.toLowerCase()
    if (!ELEMENTS.has(tag) && !SKIP.has(tag)) { append('<'); i = lt + 1; continue }
    const end = findTagEnd(html, lt + m[0].length)
    if (end === -1) { append('<'); i = lt + 1; continue }
    const inner = html.slice(lt + m[0].length, end)
    i = end + 1
    if (m[1] === '/') {
      for (let s = stack.length - 1; s > 0; s--) {
        if (stack[s]!.tag === tag) { stack.length = s; break }
      }
      continue
    }
    if (SKIP.has(tag)) {
      const close = new RegExp(`</${tag}\\s*>`, 'i').exec(html.slice(i))
      i = close ? i + close.index + close[0].length : html.length
      continue
    }
    let attrStr = inner.trim()
    const selfClose = attrStr.endsWith('/')
    if (selfClose) attrStr = attrStr.slice(0, -1).trim()
    const el: El = { tag, attrs: parseAttrs(attrStr), children: [] }
    append(el)
    if (VOID.has(tag) || selfClose) continue
    stack.push(el)
  }
  return root.children
}

const collapse = (text: string): string => text.replace(/\s+/g, ' ')

const escapeText = (text: string): string => text.replace(/([\\`*\[\]<>])/g, '\\$1')

const classList = (el: El): string[] => (el.attrs.class ?? '').split(/\s+/).filter(Boolean)

const rawText = (nodes: Node[]): string =>
  nodes.map((node) => (typeof node === 'string' ? node : node.tag === 'br' ? '\n' : rawText(node.children))).join('')

const descendant = (el: El, pred: (candidate: El) => boolean): El | undefined => {
  for (const child of el.children) {
    if (typeof child === 'string') continue
    if (pred(child)) return child
    const found = descendant(child, pred)
    if (found) return found
  }
  return undefined
}

const linkTarget = (href: string): string => {
  const safe = href.replace(/</g, '%3C').replace(/>/g, '%3E')
  return /[\s()]/.test(safe) ? `<${safe}>` : safe
}

const codeSpan = (text: string): string => {
  const flat = collapse(text).trim()
  if (!flat) return ''
  const runs = flat.match(/`+/g) ?? []
  const fence = '`'.repeat(runs.reduce((n, r) => Math.max(n, r.length), 0) + 1)
  const pad = flat.startsWith('`') || flat.endsWith('`') ? ' ' : ''
  return `${fence}${pad}${flat}${pad}${fence}`
}

const renderInlineEl = (el: El): string => {
  const kids = el.children
  switch (el.tag) {
    case 'br': return '  \n'
    case 'strong': case 'b': {
      const inner = renderInline(kids).trim()
      return inner ? `**${inner}**` : ''
    }
    case 'em': case 'i': {
      const inner = renderInline(kids).trim()
      return inner ? `*${inner}*` : ''
    }
    case 'del': case 's': {
      const inner = renderInline(kids).trim()
      return inner ? `~~${inner}~~` : ''
    }
    case 'code': return codeSpan(rawText(kids))
    case 'a': {
      if (classList(el).includes('anchor')) return ''
      const href = el.attrs.href?.trim()
      const inner = collapse(renderInline(kids)).trim()
      if (!href) return inner
      return `[${inner || href}](${linkTarget(href)})`
    }
    case 'img': {
      const src = el.attrs.src?.trim()
      if (!src) return ''
      return `![${escapeText(collapse(el.attrs.alt ?? ''))}](${linkTarget(src)})`
    }
    case 'svg': case 'script': case 'style': case 'noscript': return ''
    case 'math': {
      const text = collapse(rawText(kids)).trim()
      return text ? `$${text}$` : ''
    }
    default: return renderInline(kids)
  }
}

const renderInline = (nodes: Node[]): string => {
  let out = ''
  for (const node of nodes) {
    if (typeof node === 'string') { out += escapeText(collapse(node)); continue }
    out += renderInlineEl(node)
  }
  return out
}

const flatten = (text: string): string => text.replace(/\s*\n+\s*/g, ' ').trim()

const quoteBlock = (text: string): string =>
  text.trim().split('\n').map((line) => (line.trim() ? `> ${line.trimEnd()}` : '>')).join('\n')

const languageOf = (el: El): string | undefined => {
  if (el.attrs['data-lang']) return el.attrs['data-lang']
  const cls = classList(el).find((c) => c.startsWith('language-'))
  return cls ? cls.slice('language-'.length) : undefined
}

const fence = (el: El): string => {
  const codeEl = el.children.find((c): c is El => typeof c !== 'string' && c.tag === 'code')
  const lang = (codeEl && languageOf(codeEl)) ?? languageOf(el) ?? ''
  const body = rawText(codeEl ? codeEl.children : el.children).replace(/^\n+/, '').replace(/\s+$/, '')
  const runs = body.match(/`{3,}/g) ?? []
  const marker = '`'.repeat(Math.max(3, runs.reduce((n, r) => Math.max(n, r.length), 0) + 1))
  return `${marker}${lang}\n${body}\n${marker}`
}

const renderList = (el: El, ordered: boolean): string => {
  const items = el.children.filter((c): c is El => typeof c !== 'string' && c.tag === 'li')
  const start = Number.parseInt(el.attrs.start ?? '1', 10)
  const base = Number.isFinite(start) ? start : 1
  return items
    .map((li, index) => {
      const marker = ordered ? `${base + index}. ` : '- '
      const indent = ' '.repeat(marker.length)
      const lines = renderBlocks(li.children).split('\n')
      const first = lines[0] ?? ''
      const rest = lines.slice(1).map((line) => (line.trim() ? indent + line : ''))
      return [`${marker}${first}`, ...rest].join('\n').replace(/\s+$/, '')
    })
    .join('\n')
}

const renderTable = (el: El): string => {
  const rows: El[] = []
  const walkRows = (node: El): void => {
    for (const child of node.children) {
      if (typeof child === 'string') continue
      if (child.tag === 'tr') rows.push(child)
      else if (child.tag === 'thead' || child.tag === 'tbody' || child.tag === 'tfoot') walkRows(child)
    }
  }
  walkRows(el)
  if (!rows.length) return ''
  const cellsOf = (row: El): string[] =>
    row.children
      .filter((c): c is El => typeof c !== 'string' && (c.tag === 'th' || c.tag === 'td'))
      // an HTML entity keeps the pipe out of both the cell split and the
      // backslash-escape grammar
      .map((cell) => flatten(renderBlocks(cell.children)).replace(/\|/g, '&#124;'))
  const grid = rows.map(cellsOf)
  const width = Math.max(...grid.map((r) => r.length))
  if (width === 0) return ''
  const pad = (r: string[]): string[] => [...r, ...Array<string>(width - r.length).fill('')]
  const line = (r: string[]): string => `| ${pad(r).join(' | ')} |`
  const [header, ...body] = grid
  return [line(header!), `| ${Array<string>(width).fill('---').join(' | ')} |`, ...body.map(line)].join('\n')
}

const renderDefinitionList = (el: El): string => {
  const parts: string[] = []
  for (const child of el.children) {
    if (typeof child === 'string') continue
    if (child.tag === 'dt') {
      const term = collapse(renderInline(child.children)).trim()
      if (term) parts.push(`**${term}**`)
    } else if (child.tag === 'dd') {
      const def = flatten(renderBlocks(child.children))
      if (def) parts.push(`: ${def}`)
    } else {
      const block = renderBlocks([child]).trim()
      if (block) parts.push(block)
    }
  }
  return parts.join('\n')
}

const renderAdmonition = (el: El): string => {
  const titleEl = descendant(el, (c) => classList(c).includes('title'))
  const contentEl = descendant(el, (c) => classList(c).includes('content'))
  const title = titleEl ? collapse(rawText(titleEl.children)).trim() : 'Note'
  const body = renderBlocks((contentEl ?? el).children)
  return quoteBlock(`**${title}**${body ? `\n\n${body}` : ''}`)
}

const renderContainer = (el: El): string => {
  if (classList(el).includes('admonitionblock')) return renderAdmonition(el)
  if (el.tag === 'figure') {
    const svg = descendant(el, (c) => c.tag === 'svg')
    if (svg) {
      const label = el.attrs['aria-label']?.trim() || collapse(rawText(svg.children)).trim()
      const caption = el.children
        .filter((c): c is El => typeof c !== 'string' && c.tag === 'figcaption')
        .map((c) => renderBlock(c))
        .filter(Boolean)
        .join('\n\n')
      const desc = label ? `*${escapeText(collapse(label))}*` : ''
      return [desc, caption].filter(Boolean).join('\n\n')
    }
  }
  return renderBlocks(el.children)
}

const renderBlock = (el: El): string => {
  switch (el.tag) {
    case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6': {
      const level = Number(el.tag[1])
      const text = collapse(renderInline(el.children)).trim()
      return text ? `${'#'.repeat(level)} ${text}` : ''
    }
    case 'p': return renderInline(el.children).replace(/[ \t]+$/gm, '').trim()
    case 'hr': return '---'
    case 'pre': return fence(el)
    case 'ul': return renderList(el, false)
    case 'ol': return renderList(el, true)
    case 'blockquote': return quoteBlock(renderBlocks(el.children))
    case 'table': return renderTable(el)
    case 'dl': return renderDefinitionList(el)
    case 'dt': {
      const term = collapse(renderInline(el.children)).trim()
      return term ? `**${term}**` : ''
    }
    case 'figcaption': case 'summary': {
      const text = collapse(renderInline(el.children)).trim()
      return text ? `*${text}*` : ''
    }
    case 'img': case 'math': return renderInlineEl(el)
    case 'svg': {
      const title = collapse(rawText(el.children)).trim()
      return title ? `*${escapeText(title)}*` : ''
    }
    case 'div': case 'figure': case 'details': case 'section': case 'article':
    case 'aside': case 'header': case 'footer': case 'nav': case 'main': case 'address':
      return renderContainer(el)
    default:
      return el.children.length ? renderBlocks(el.children) : renderInlineEl(el)
  }
}

const renderBlocks = (nodes: Node[]): string => {
  const parts: string[] = []
  let inlineBuf = ''
  const flush = () => {
    const text = inlineBuf.trim()
    if (text) parts.push(text)
    inlineBuf = ''
  }
  for (const node of nodes) {
    if (typeof node === 'string') {
      const collapsed = collapse(node)
      if (collapsed) inlineBuf += escapeText(collapsed)
      continue
    }
    if (BLOCK.has(node.tag)) {
      flush()
      const block = renderBlock(node).trim()
      if (block) parts.push(block)
    } else {
      inlineBuf += renderInlineEl(node)
    }
  }
  flush()
  return parts.join('\n\n')
}

/** Convert an article HTML body to Markdown. */
export const htmlToMarkdown = (html: string): string => {
  if (!html) return ''
  return renderBlocks(parse(html)).trim()
}
