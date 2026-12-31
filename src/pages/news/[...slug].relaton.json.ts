// /news/<slug>.relaton.json — the Relaton JSON citation record of every article
// (and each zh-hant / zh-hans edition at /news/<lang>/<slug>.relaton.json).
// Linked from the article head and the "Cite this article" block.
import type { APIRoute, GetStaticPaths } from 'astro'
import { allArticles } from '../../lib/newsIndex'
import type { Article } from '../../lib/article'
import { RELATON_JSON_CONTENT_TYPE, relatonJson } from '../../lib/relaton'

export const getStaticPaths = (async () => {
  const all = await allArticles()
  return all.map((article) => ({
    params: { slug: article.href.replace(/^\/news\//, '') },
    props: { article },
  }))
}) satisfies GetStaticPaths

export const GET: APIRoute = ({ props }) => {
  const { article } = props as { article: Article }
  return new Response(relatonJson(article), {
    headers: { 'Content-Type': RELATON_JSON_CONTENT_TYPE },
  })
}
