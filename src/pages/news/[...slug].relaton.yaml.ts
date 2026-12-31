// /news/<slug>.relaton.yaml — the Relaton YAML citation record of every article
// (and each zh-hant / zh-hans edition at /news/<lang>/<slug>.relaton.yaml).
// Linked from the article head and the "Cite this article" block.
import type { APIRoute, GetStaticPaths } from 'astro'
import { allArticles } from '../../lib/newsIndex'
import type { Article } from '../../lib/article'
import { RELATON_YAML_CONTENT_TYPE, relatonYaml } from '../../lib/relaton'

export const getStaticPaths = (async () => {
  const all = await allArticles()
  return all.map((article) => ({
    params: { slug: article.href.replace(/^\/news\//, '') },
    props: { article },
  }))
}) satisfies GetStaticPaths

export const GET: APIRoute = ({ props }) => {
  const { article } = props as { article: Article }
  return new Response(relatonYaml(article), {
    headers: { 'Content-Type': RELATON_YAML_CONTENT_TYPE },
  })
}
