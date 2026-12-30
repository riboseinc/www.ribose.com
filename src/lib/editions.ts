// Language editions of a story: sibling lookup by `story` and the
// hreflang alternates emitted in the page head.
import type { Article } from './article'
import { canonicalUrl } from './seo'

export interface StoryEdition {
  lang: string
  href: string
  /** true for the article being rendered */
  current: boolean
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  'zh-hant': '繁體中文',
  'zh-hans': '简体中文',
  fr: 'Français',
  ja: '日本語',
}

export const languageName = (lang: string): string => LANGUAGE_NAMES[lang] ?? lang

/** BCP 47 tag for hreflang: script subtags are title-cased (zh-Hant). */
export const hreflangOf = (lang: string): string =>
  lang === 'zh-hant' ? 'zh-Hant' : lang === 'zh-hans' ? 'zh-Hans' : lang

/** Every language edition of the same story, including `article` itself.
 *  English leads; the rest follow by language tag. */
export const storyEditions = (article: Article, all: readonly Article[]): StoryEdition[] => {
  const seen = new Set<string>()
  const editions: StoryEdition[] = []
  for (const candidate of [article, ...all]) {
    if (candidate.story !== article.story || seen.has(candidate.href)) continue
    seen.add(candidate.href)
    editions.push({ lang: candidate.lang, href: candidate.href, current: candidate.href === article.href })
  }
  return editions.sort(
    (a, b) =>
      Number(b.lang === 'en') - Number(a.lang === 'en') ||
      a.lang.localeCompare(b.lang) ||
      a.href.localeCompare(b.href),
  )
}

export interface HreflangAlternate {
  hreflang: string
  href: string
}

/** hreflang alternates for the page head: one per edition plus x-default
 *  (the English edition when one exists, else the first edition).
 *  Undefined for single-edition stories — the head keeps its lone
 *  x-default then. */
export const hreflangAlternates = (
  editions: readonly StoryEdition[],
): HreflangAlternate[] | undefined => {
  if (editions.length < 2) return undefined
  const defaultEdition = editions.find((edition) => edition.lang === 'en') ?? editions[0]
  return [
    ...editions.map((edition) => ({ hreflang: hreflangOf(edition.lang), href: canonicalUrl(edition.href) })),
    { hreflang: 'x-default', href: canonicalUrl(defaultEdition.href) },
  ]
}
