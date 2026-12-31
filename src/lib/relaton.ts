// Relaton citation records for news articles: the Relaton v3 bibliographic
// item behind the deterministic .relaton.xml / .relaton.json /
// .relaton.yaml exports served at /news/<slug>.relaton.*. The item derives
// from the Article through the same citation helpers as BibTeX and CSL-JSON,
// so a rebuild reproduces the same record byte for byte.
import { toJson, toXml, toYaml, type BibItem } from 'relaton'
import type { Article } from './article'
import {
  CITATION_JOURNAL,
  CITATION_PUBLISHER,
  citationAuthorNames,
  citationDateParts,
  citationId,
  citationKeyword,
  type CitationLink,
  type DateParts,
} from './citations'
import { hreflangOf } from './editions'

export const RELATON_SCHEMA_VERSION = 'v1.5.6'

// Media types follow relaton.org's API (api.relaton.org/v3/documents):
// XML as application/relaton+xml, JSON as application/json, YAML as
// application/yaml.
export const RELATON_XML_CONTENT_TYPE = 'application/relaton+xml; charset=utf-8'
export const RELATON_JSON_CONTENT_TYPE = 'application/json; charset=utf-8'
export const RELATON_YAML_CONTENT_TYPE = 'application/yaml; charset=utf-8'

export const relatonXmlHref = (article: Pick<Article, 'href'>): string => `${article.href}.relaton.xml`
export const relatonJsonHref = (article: Pick<Article, 'href'>): string => `${article.href}.relaton.json`
export const relatonYamlHref = (article: Pick<Article, 'href'>): string => `${article.href}.relaton.yaml`

/** Machine-readable Relaton renditions linked from the article head. */
export const relatonLinks = (article: Pick<Article, 'href'>): CitationLink[] => [
  { type: 'application/relaton+xml', href: relatonXmlHref(article) },
  { type: 'application/json', href: relatonJsonHref(article) },
  { type: 'application/yaml', href: relatonYamlHref(article) },
]

// ISO 15924 script subtag for the editions this site publishes.
const SCRIPTS: Record<string, string> = {
  en: 'Latn',
  fr: 'Latn',
  ja: 'Jpan',
  'zh-hant': 'Hant',
  'zh-hans': 'Hans',
}

const relatonScript = (lang: string): string => SCRIPTS[lang] ?? 'Latn'

/** YYYY-MM-DD from validated date parts. */
const isoDate = (parts: DateParts): string =>
  parts.map((n, i) => String(n).padStart(i === 0 ? 4 : 2, '0')).join('-')

/** The Relaton v3 bibliographic record of an article. */
export const relatonItem = (article: Article): BibItem => {
  const language = hreflangOf(article.lang)
  const id = citationId(article)
  const date = citationDateParts(article.date)
  const keyword = citationKeyword(article)
  const abstract = article.subheadline?.trim()
  return {
    id,
    schema_version: RELATON_SCHEMA_VERSION,
    type: 'website',
    title: [{ type: 'main', content: article.title, language, script: relatonScript(article.lang) }],
    contributor: [
      ...citationAuthorNames(article).map((name) => ({
        role: [{ type: 'author' as const }],
        person: { name: { completename: { content: name } } },
      })),
      {
        role: [{ type: 'publisher' as const }],
        organization: { name: [{ content: CITATION_PUBLISHER }] },
      },
    ],
    ...(date ? { date: [{ type: 'published' as const, at: isoDate(date) }] } : {}),
    source: [{ type: 'src', content: article.canonical }],
    docidentifier: [{ type: 'URN', content: id, primary: true }],
    language: [language],
    ...(keyword ? { keyword: [{ vocab: { content: keyword } }] } : {}),
    ...(abstract ? { abstract: [{ content: abstract, language }] } : {}),
    note: [{ content: CITATION_JOURNAL }],
  }
}

export const relatonXml = (article: Article): string => toXml(relatonItem(article))
export const relatonJson = (article: Article): string => toJson(relatonItem(article))
export const relatonYaml = (article: Article): string => toYaml(relatonItem(article))
