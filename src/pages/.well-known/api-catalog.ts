// /.well-known/api-catalog — RFC 9727 API catalog listing the hub's
// machine-readable resources (feeds, registry, schemas, OPML, llms.txt).
import type { APIRoute } from 'astro'
import { indexArticles } from '../../lib/newsIndex'
import { originGroups, originFeedHref } from '../../lib/originHubs'
import {
  API_CATALOG_CONTENT_TYPE,
  buildApiCatalog,
} from '../../lib/apiCatalog'

export const GET: APIRoute = async () => {
  const groups = originGroups(await indexArticles()).sort((a, b) => a.label.localeCompare(b.label))
  const catalog = buildApiCatalog({
    originFeeds: groups.map((group) => originFeedHref(group.origin)),
  })
  return new Response(JSON.stringify(catalog, null, 2) + '\n', {
    headers: { 'Content-Type': API_CATALOG_CONTENT_TYPE },
  })
}
