// /news/<slug>.bib — the BibTeX citation record of every article
// (and each zh-hant / zh-hans edition at /news/<lang>/<slug>.bib).
// Linked from the article head and the "Cite this article" block.
import type { APIRoute, GetStaticPaths } from 'astro'
import { allArticles } from '../../lib/newsIndex'
import type { Article } from '../../lib/article'
import { BIBTEX_CONTENT_TYPE, articleBibtex } from '../../lib/citations'

export const getStaticPaths = (async () => {
  const all = await allArticles()
  return all.map((article) => ({
    params: { slug: article.href.replace(/^\/news\//, '') },
    props: { article },
  }))
}) satisfies GetStaticPaths

export const GET: APIRoute = ({ props }) => {
  const { article } = props as { article: Article }
  return new Response(articleBibtex(article), {
    headers: { 'Content-Type': BIBTEX_CONTENT_TYPE },
  })
}
