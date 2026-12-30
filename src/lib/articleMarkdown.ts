// /news/<slug>.md — an article as a self-contained Markdown document:
// YAML frontmatter (title, date, authors, origin, canonical URL, license)
// followed by the body converted from the rendered HTML.
import { stringify as stringifyYaml } from 'yaml'
import type { Article } from './article'
import { htmlToMarkdown } from './markdown'
import { CONTENT_LICENSE_URL } from './seo'

export const articleFrontmatter = (article: Article): Record<string, unknown> => ({
  title: article.title,
  date: article.date,
  authors: article.authors.map((author) => author.name),
  origin: article.origin,
  canonical: article.canonical,
  license: CONTENT_LICENSE_URL,
  lang: article.lang,
})

export const articleMarkdown = (article: Article): string => {
  const frontmatter = stringifyYaml(articleFrontmatter(article)).trimEnd()
  const header = [`# ${article.title}`, article.subheadline ? `> ${article.subheadline}` : '']
    .filter(Boolean)
    .join('\n\n')
  const body = htmlToMarkdown(article.bodyHtml)
  return `---\n${frontmatter}\n---\n\n${header}${body ? `\n\n${body}` : ''}\n`
}
