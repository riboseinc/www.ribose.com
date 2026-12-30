// /news/<slug>.md — the Markdown rendition of every article (and each
// zh-hant / zh-hans edition at /news/<lang>/<slug>.md). Linked from the
// article head as rel="alternate" type="text/markdown".
import type { APIRoute, GetStaticPaths } from 'astro'
import { allArticles } from '../../lib/newsIndex'
import type { Article } from '../../lib/article'
import { articleMarkdown } from '../../lib/articleMarkdown'

export const getStaticPaths = (async () => {
  const all = await allArticles()
  return all.map((article) => ({
    params: { slug: article.href.replace(/^\/news\//, '') },
    props: { article },
  }))
}) satisfies GetStaticPaths

export const GET: APIRoute = ({ props }) => {
  const { article } = props as { article: Article }
  return new Response(articleMarkdown(article), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  })
}
