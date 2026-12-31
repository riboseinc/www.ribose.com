// /news/<slug>.csl.json — the CSL-JSON citation record of every article
// (and each zh-hant / zh-hans edition at /news/<lang>/<slug>.csl.json).
// Linked from the article head and the "Cite this article" block.
import type { APIRoute, GetStaticPaths } from 'astro'
import { allArticles } from '../../lib/newsIndex'
import type { Article } from '../../lib/article'
import { CSL_JSON_CONTENT_TYPE, cslJson } from '../../lib/citations'

export const getStaticPaths = (async () => {
  const all = await allArticles()
  return all.map((article) => ({
    params: { slug: article.href.replace(/^\/news\//, '') },
    props: { article },
  }))
}) satisfies GetStaticPaths

export const GET: APIRoute = ({ props }) => {
  const { article } = props as { article: Article }
  return new Response(cslJson(article), {
    headers: { 'Content-Type': CSL_JSON_CONTENT_TYPE },
  })
}
