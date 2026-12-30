// Entity decoding and plain-text extraction shared by the reading-time
// estimator and the Markdown rendition. No DOM, no dependencies.

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’',
  ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', copy: '©', reg: '®',
  trade: '™', middot: '·', bull: '•', times: '×', divide: '÷',
  deg: '°', plusmn: '±', larr: '←', rarr: '→', uarr: '↑', darr: '↓',
  euro: '€', pound: '£', yen: '¥',
}

const fromCodePoint = (code: number): string | null => {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return null
  if (code >= 0xd800 && code <= 0xdfff) return null
  return String.fromCodePoint(code)
}

/** Decode the HTML character references that appear in article bodies. */
export const decodeEntities = (input: string): string =>
  input.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (match, entity: string) => {
    const lower = entity.toLowerCase()
    if (lower.startsWith('#x')) return fromCodePoint(Number.parseInt(lower.slice(2), 16)) ?? match
    if (lower.startsWith('#')) return fromCodePoint(Number.parseInt(lower.slice(1), 10)) ?? match
    return NAMED_ENTITIES[lower] ?? match
  })

/** Raw-text blocks (script, style): the HTML end tag is the tag name
 *  followed by whitespace, `/` or `>` (e.g. `</script\t\n bar>`). */
const stripRawText = (html: string, tag: string): string =>
  html.replace(new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*?<\\/${tag}(?=[\\s/>])[^>]*>`, 'gi'), ' ')

/** Plain text of an HTML fragment: scripts, styles and comments dropped,
 *  tags stripped, entities decoded, whitespace collapsed. */
export const htmlToText = (html: string): string =>
  decodeEntities(
    stripRawText(stripRawText(html, 'script'), 'style')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim()
