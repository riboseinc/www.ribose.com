import { describe, expect, it } from 'vitest'
import { fromXml, parse, parseItem } from 'relaton'
import type { Article } from './article'
import {
  RELATON_JSON_CONTENT_TYPE,
  RELATON_XML_CONTENT_TYPE,
  RELATON_YAML_CONTENT_TYPE,
  relatonItem,
  relatonJson,
  relatonJsonHref,
  relatonLinks,
  relatonXml,
  relatonXmlHref,
  relatonYaml,
  relatonYamlHref,
} from './relaton'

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

describe('relatonItem', () => {
  it('builds a schema-valid Relaton v3 website record', () => {
    const item = relatonItem(article())
    expect(parseItem(item).ok).toBe(true)
    expect(item).toEqual({
      id: 'urn:ribose:news:2021-12-04:metanorma:pdf-protection',
      schema_version: 'v1.5.6',
      type: 'website',
      title: [
        {
          type: 'main',
          content: 'Metanorma now offers PDF protection mechanisms!',
          language: 'en',
          script: 'Latn',
        },
      ],
      contributor: [
        { role: [{ type: 'author' }], person: { name: { completename: { content: 'Ronald Tse' } } } },
        { role: [{ type: 'author' }], person: { name: { completename: { content: 'Alexander Dyuzhev' } } } },
        { role: [{ type: 'publisher' }], organization: { name: [{ content: 'Ribose' }] } },
      ],
      date: [{ type: 'published', at: '2021-12-04' }],
      source: [{ type: 'src', content: 'https://www.metanorma.org/blog/2021-12-04-pdf-protection/' }],
      docidentifier: [
        {
          type: 'URN',
          content: 'urn:ribose:news:2021-12-04:metanorma:pdf-protection',
          primary: true,
        },
      ],
      language: ['en'],
      keyword: [{ vocab: { content: 'Metanorma' } }],
      abstract: [{ content: 'Metanorma-generated PDFs now support encryption.', language: 'en' }],
      note: [{ content: 'Ribose News' }],
    })
  })

  it('suffixes the id and language for translated editions', () => {
    const item = relatonItem(zhHant)
    expect(parseItem(item).ok).toBe(true)
    expect(item.id).toBe('urn:ribose:news:2022-02-08-ribose-certification:zh-hant')
    expect(item.docidentifier).toEqual([
      { type: 'URN', content: 'urn:ribose:news:2022-02-08-ribose-certification:zh-hant', primary: true },
    ])
    expect(item.title).toEqual([
      { type: 'main', content: 'Ribose 獲得認證', language: 'zh-Hant', script: 'Hant' },
    ])
    expect(item.language).toEqual(['zh-Hant'])
    expect(item.keyword).toEqual([{ vocab: { content: 'Ribose' } }])
    expect(item.abstract).toBeUndefined()
  })

  it('omits date, abstract and keyword when the article has none', () => {
    const item = relatonItem(article({ date: '', subheadline: undefined, origin: '' }))
    expect(parseItem(item).ok).toBe(true)
    expect('date' in item).toBe(false)
    expect('abstract' in item).toBe(false)
    expect('keyword' in item).toBe(false)
  })

  it('cites the publisher when the article has no byline', () => {
    const authors = relatonItem(article({ authors: [] })).contributor
      ?.filter((c) => c.role?.[0]?.type === 'author')
    expect(authors).toEqual([
      { role: [{ type: 'author' }], person: { name: { completename: { content: 'Ribose' } } } },
    ])
  })
})

describe('relatonXml', () => {
  it('serializes the item as Relaton bibdata XML', () => {
    const xml = relatonXml(article())
    expect(xml.startsWith('<bibdata type="website" schema-version="v1.5.6">')).toBe(true)
    expect(xml.endsWith('</bibdata>')).toBe(true)
    expect(xml).toContain(
      '<title type="main" language="en" script="Latn">Metanorma now offers PDF protection mechanisms!</title>',
    )
    expect(xml).toContain('<completename>Ronald Tse</completename>')
    expect(xml).toContain('<completename>Alexander Dyuzhev</completename>')
    expect(xml).toContain('<organization>\n      <name>Ribose</name>\n    </organization>')
    expect(xml).toContain(
      '<docidentifier type="URN" primary="true">urn:ribose:news:2021-12-04:metanorma:pdf-protection</docidentifier>',
    )
    expect(xml).toContain('<uri type="src">https://www.metanorma.org/blog/2021-12-04-pdf-protection/</uri>')
    expect(xml).toContain('<date type="published">\n    <on>2021-12-04</on>\n  </date>')
    expect(xml).toContain('<language>en</language>')
    expect(xml).toContain('<keyword>\n    <vocab>Metanorma</vocab>\n  </keyword>')
    expect(xml).toContain('<abstract language="en">Metanorma-generated PDFs now support encryption.</abstract>')
    expect(xml).toContain('<note>Ribose News</note>')
  })

  it('round-trips through relaton and is deterministic', () => {
    expect(fromXml(relatonXml(article())).ok).toBe(true)
    expect(relatonXml(article())).toBe(relatonXml(article()))
  })

  it('serializes translated editions with their language and script', () => {
    const xml = relatonXml(zhHant)
    expect(xml).toContain('<title type="main" language="zh-Hant" script="Hant">Ribose 獲得認證</title>')
    expect(xml).toContain(
      '<docidentifier type="URN" primary="true">urn:ribose:news:2022-02-08-ribose-certification:zh-hant</docidentifier>',
    )
    expect(xml).toContain('<language>zh-Hant</language>')
  })
})

describe('relatonJson', () => {
  it('serializes a Relaton v3 JSON record', () => {
    const json = relatonJson(article())
    const parsed = JSON.parse(json)
    expect(parsed.id).toBe('urn:ribose:news:2021-12-04:metanorma:pdf-protection')
    expect(parsed.schema_version).toBe('v1.5.6')
    expect(parsed.type).toBe('website')
    expect(parsed.title).toEqual([
      {
        type: 'main',
        content: 'Metanorma now offers PDF protection mechanisms!',
        language: 'en',
        script: 'Latn',
      },
    ])
    expect(parsed.contributor).toEqual([
      { role: [{ type: 'author' }], person: { name: { completename: { content: 'Ronald Tse' } } } },
      { role: [{ type: 'author' }], person: { name: { completename: { content: 'Alexander Dyuzhev' } } } },
      { role: [{ type: 'publisher' }], organization: { name: [{ content: 'Ribose' }] } },
    ])
    expect(parsed.date).toEqual([{ type: 'published', at: '2021-12-04' }])
    expect(parsed.source).toEqual([
      { type: 'src', content: 'https://www.metanorma.org/blog/2021-12-04-pdf-protection/' },
    ])
    expect(parsed.docidentifier).toEqual([
      { type: 'URN', content: 'urn:ribose:news:2021-12-04:metanorma:pdf-protection', primary: true },
    ])
    expect(parsed.language).toEqual(['en'])
    expect(parsed.keyword).toEqual([{ vocab: { content: 'Metanorma' } }])
    expect(parsed.abstract).toEqual([
      { content: 'Metanorma-generated PDFs now support encryption.', language: 'en' },
    ])
    expect(parsed.note).toEqual([{ content: 'Ribose News' }])
  })

  it('round-trips through relaton and is deterministic', () => {
    expect(parse(relatonJson(article())).ok).toBe(true)
    expect(relatonJson(article())).toBe(relatonJson(article()))
  })
})

describe('relatonYaml', () => {
  it('serializes a Relaton v3 YAML record', () => {
    const yaml = relatonYaml(article())
    expect(yaml).toContain('schema_version: v1.5.6')
    expect(yaml).toContain('type: website')
    expect(yaml).toContain('id: urn:ribose:news:2021-12-04:metanorma:pdf-protection')
    expect(yaml).toContain('content: Ronald Tse')
    expect(yaml).toContain('content: Ribose News')
    expect(yaml).toContain('content: https://www.metanorma.org/blog/2021-12-04-pdf-protection/')
  })

  it('round-trips through relaton and is deterministic', () => {
    expect(parse(relatonYaml(article())).ok).toBe(true)
    expect(relatonYaml(article())).toBe(relatonYaml(article()))
  })
})

describe('relaton export links', () => {
  it('addresses the three Relaton renditions next to the article', () => {
    expect(relatonXmlHref(article())).toBe('/news/2021-12-04-metanorma-pdf-protection.relaton.xml')
    expect(relatonJsonHref(article())).toBe('/news/2021-12-04-metanorma-pdf-protection.relaton.json')
    expect(relatonYamlHref(article())).toBe('/news/2021-12-04-metanorma-pdf-protection.relaton.yaml')
  })

  it('links the Relaton alternates for the article head', () => {
    expect(relatonLinks(article())).toEqual([
      { type: 'application/relaton+xml', href: '/news/2021-12-04-metanorma-pdf-protection.relaton.xml' },
      { type: 'application/json', href: '/news/2021-12-04-metanorma-pdf-protection.relaton.json' },
      { type: 'application/yaml', href: '/news/2021-12-04-metanorma-pdf-protection.relaton.yaml' },
    ])
  })

  it('declares the Relaton media types', () => {
    expect(RELATON_XML_CONTENT_TYPE).toBe('application/relaton+xml; charset=utf-8')
    expect(RELATON_JSON_CONTENT_TYPE).toBe('application/json; charset=utf-8')
    expect(RELATON_YAML_CONTENT_TYPE).toBe('application/yaml; charset=utf-8')
  })
})
