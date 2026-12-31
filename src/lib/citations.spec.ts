import { describe, expect, it } from 'vitest'
import type { Article } from './article'
import {
  articleBibtex,
  bibtexAuthor,
  bibtexEscape,
  bibtexKey,
  citationAuthor,
  citationAuthorNames,
  citationId,
  citationLinks,
  citationMeta,
  cslJson,
  cslJsonItem,
  highwireDate,
} from './citations'

const article = (over: Partial<Article> = {}): Article => ({
  urn: 'urn:ribose:news:2021-12-04:metanorma:pdf-protection',
  href: '/news/2021-12-04-metanorma-pdf-protection',
  date: '2021-12-04',
  title: 'Metanorma now offers PDF protection mechanisms!',
  subheadline: 'Metanorma-generated PDFs now support encryption.',
  bodyHtml: '<p>Body</p>',
  authors: [{ name: 'Ronald Tse, Alexander Dyuzhev' }],
  origin: 'Metanorma',
  canonical: 'https://www.metanorma.org/blog/2021-12-04-pdf-protection/',
  lang: 'en',
  story: 'urn:ribose:news:2021-12-04:metanorma:pdf-protection',
  ...over,
})

const zhHant = article({
  urn: 'urn:ribose:news:2022-02-08-ribose-certification',
  href: '/news/zh-hant/2022-02-08-ribose-certification',
  date: '2022-02-08',
  title: 'Ribose 獲得認證',
  subheadline: undefined,
  authors: [{ name: 'Ronald Tse' }],
  origin: 'ribose.com',
  canonical: 'https://www.ribose.com/news/zh-hant/2022-02-08-ribose-certification',
  lang: 'zh-hant',
  story: '2022-02-08-ribose-certification',
})

describe('highwireDate', () => {
  it('formats ISO dates as YYYY/MM/DD', () => {
    expect(highwireDate('2021-12-04')).toBe('2021/12/04')
    expect(highwireDate('2021-12-04T09:30:00Z')).toBe('2021/12/04')
  })

  it('rejects missing or impossible dates', () => {
    expect(highwireDate('')).toBeUndefined()
    expect(highwireDate(undefined)).toBeUndefined()
    expect(highwireDate('2021-02-30')).toBeUndefined()
    expect(highwireDate('04/12/2021')).toBeUndefined()
  })
})

describe('citationAuthorNames', () => {
  it('splits comma- and and-joined bylines into one name per author', () => {
    expect(citationAuthorNames(article())).toEqual(['Ronald Tse', 'Alexander Dyuzhev'])
    expect(citationAuthorNames(article({ authors: [{ name: 'Ronald Tse and Hassan Akbar' }] })))
      .toEqual(['Ronald Tse', 'Hassan Akbar'])
  })

  it('keeps one entry per stored author for hub posts', () => {
    expect(citationAuthorNames(article({ authors: [{ name: 'Ribose' }, { name: 'Ronald Tse' }] })))
      .toEqual(['Ribose', 'Ronald Tse'])
  })

  it('falls back to the publisher when there is no byline', () => {
    expect(citationAuthorNames(article({ authors: [] }))).toEqual(['Ribose'])
  })
})

describe('citationAuthor', () => {
  it('splits person names into family and given names', () => {
    expect(citationAuthor('Ronald Tse')).toEqual({ family: 'Tse', given: 'Ronald' })
    expect(citationAuthor('Wai Kit Wong')).toEqual({ family: 'Wong', given: 'Wai Kit' })
  })

  it('keeps single-name and organizational bylines literal', () => {
    expect(citationAuthor('Ribose')).toEqual({ literal: 'Ribose' })
    expect(citationAuthor('Ribose Inc.')).toEqual({ literal: 'Ribose Inc.' })
    expect(citationAuthor('The Tebako team')).toEqual({ literal: 'The Tebako team' })
    expect(citationAuthor('Precono contributors')).toEqual({ literal: 'Precono contributors' })
  })
})

describe('citationMeta', () => {
  it('emits the Highwire citation tags for an article', () => {
    expect(citationMeta(article())).toEqual([
      { name: 'citation_title', content: 'Metanorma now offers PDF protection mechanisms!' },
      { name: 'citation_publication_date', content: '2021/12/04' },
      { name: 'citation_author', content: 'Ronald Tse' },
      { name: 'citation_author', content: 'Alexander Dyuzhev' },
      { name: 'citation_publisher', content: 'Ribose' },
      { name: 'citation_abstract_html_url', content: 'https://www.metanorma.org/blog/2021-12-04-pdf-protection/' },
      { name: 'citation_language', content: 'en' },
      { name: 'citation_journal_title', content: 'Ribose News' },
      { name: 'citation_keywords', content: 'Metanorma' },
    ])
  })

  it('marks a translated edition with its own language and origin keyword', () => {
    const tags = citationMeta(zhHant)
    expect(tags.find((t) => t.name === 'citation_language')).toEqual({ name: 'citation_language', content: 'zh-Hant' })
    expect(tags.find((t) => t.name === 'citation_keywords')).toEqual({ name: 'citation_keywords', content: 'Ribose' })
    expect(tags.find((t) => t.name === 'citation_abstract_html_url')?.content)
      .toBe('https://www.ribose.com/news/zh-hant/2022-02-08-ribose-certification')
  })

  it('cites the publisher when the article has no byline', () => {
    const authors = citationMeta(article({ authors: [] })).filter((t) => t.name === 'citation_author')
    expect(authors).toEqual([{ name: 'citation_author', content: 'Ribose' }])
  })
})

describe('citationId', () => {
  it('uses the urn for the English edition and suffixes other languages', () => {
    expect(citationId(article())).toBe('urn:ribose:news:2021-12-04:metanorma:pdf-protection')
    expect(citationId(zhHant)).toBe('urn:ribose:news:2022-02-08-ribose-certification:zh-hant')
  })
})

describe('citationLinks', () => {
  it('links the BibTeX and CSL-JSON renditions next to the article', () => {
    expect(citationLinks(article())).toEqual([
      { type: 'application/x-bibtex', href: '/news/2021-12-04-metanorma-pdf-protection.bib' },
      { type: 'application/vnd.citationstyles.csl+json', href: '/news/2021-12-04-metanorma-pdf-protection.csl.json' },
    ])
  })
})

describe('cslJson', () => {
  it('builds a CSL-JSON webpage record', () => {
    expect(cslJsonItem(article())).toEqual({
      id: 'urn:ribose:news:2021-12-04:metanorma:pdf-protection',
      type: 'webpage',
      title: 'Metanorma now offers PDF protection mechanisms!',
      author: [
        { family: 'Tse', given: 'Ronald' },
        { family: 'Dyuzhev', given: 'Alexander' },
      ],
      issued: { 'date-parts': [[2021, 12, 4]] },
      URL: 'https://www.metanorma.org/blog/2021-12-04-pdf-protection/',
      'container-title': 'Ribose News',
      publisher: 'Ribose',
      language: 'en',
      abstract: 'Metanorma-generated PDFs now support encryption.',
      keyword: 'Metanorma',
    })
  })

  it('keeps organizational authors literal and omits optional fields it has no data for', () => {
    const item = cslJsonItem(article({ authors: [{ name: 'The Tebako team' }], subheadline: undefined, origin: '' }))
    expect(item.author).toEqual([{ literal: 'The Tebako team' }])
    expect('abstract' in item).toBe(false)
    expect('keyword' in item).toBe(false)
  })

  it('serializes deterministically with a trailing newline', () => {
    const json = cslJson(article())
    expect(json.endsWith('}\n')).toBe(true)
    expect(JSON.parse(json).title).toBe('Metanorma now offers PDF protection mechanisms!')
    expect(json).toBe(cslJson(article()))
  })
})

describe('bibtexEscape', () => {
  it('escapes the BibTeX special characters', () => {
    expect(bibtexEscape('R&D 100% #1 $x$ a_b {c} \\d')).toBe(
      'R\\&D 100\\% \\#1 \\$x\\$ a\\_b \\{c\\} \\textbackslash{}d',
    )
  })
})

describe('bibtexAuthor', () => {
  it('renders people as Family, Given and organizations braced', () => {
    expect(bibtexAuthor('Ronald Tse')).toBe('Tse, Ronald')
    expect(bibtexAuthor('Ribose Inc.')).toBe('{Ribose Inc.}')
  })
})

describe('bibtexKey', () => {
  it('is a stable ASCII key derived from the urn', () => {
    expect(bibtexKey(article())).toBe('ribose:news:2021-12-04:metanorma:pdf-protection')
    expect(bibtexKey(zhHant)).toBe('ribose:news:2022-02-08-ribose-certification:zh-hant')
  })

  it('sanitizes slugs with punctuation and non-ASCII characters', () => {
    expect(bibtexKey(article({
      urn: 'urn:ribose:news:2022-12-13-bs-202000:2022-édition',
      lang: 'en',
    }))).toBe('ribose:news:2022-12-13-bs-202000:2022-dition')
  })
})

describe('articleBibtex', () => {
  it('emits a deterministic @misc entry', () => {
    expect(articleBibtex(article())).toBe(
      '@misc{ribose:news:2021-12-04:metanorma:pdf-protection,\n' +
      '  author = {Tse, Ronald and Dyuzhev, Alexander},\n' +
      '  title = {{Metanorma now offers PDF protection mechanisms!}},\n' +
      '  year = {2021},\n' +
      '  month = dec,\n' +
      '  url = {https://www.metanorma.org/blog/2021-12-04-pdf-protection/},\n' +
      '  publisher = {Ribose},\n' +
      '  note = {Ribose News}\n' +
      '}\n',
    )
  })

  it('escapes title specials and braces organizational authors', () => {
    const bib = articleBibtex(article({
      title: 'Metanorma CLI 1.10.4 & 1.10.5: Line_Break {Handling}',
      authors: [{ name: 'The Tebako team' }],
    }))
    expect(bib).toContain('author = {{The Tebako team}}')
    expect(bib).toContain('title = {{Metanorma CLI 1.10.4 \\& 1.10.5: Line\\_Break \\{Handling\\}}}')
  })

  it('falls back to the publisher and omits year/month for an undated article', () => {
    const bib = articleBibtex(article({ authors: [], date: '', title: 'Undated' }))
    expect(bib).toContain('author = {{Ribose}}')
    expect(bib).toContain('title = {{Undated}}')
    expect(bib).not.toContain('year =')
    expect(bib).not.toContain('month =')
  })
})
