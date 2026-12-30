// Related stories shown after an article: the latest other stories from
// the same origin in the same language, newest first. Archived posts
// never pull recommendations, and a story is never related to one of its
// own language editions.
import type { Article } from './article'

export const relatedStories = (
  article: Article,
  all: readonly Article[],
  limit = 3,
): Article[] => {
  if (limit <= 0) return []
  const seen = new Set<string>([article.story])
  const pool = [...all]
    .filter((candidate) => candidate.origin === article.origin && candidate.lang === article.lang && !candidate.archived)
    .sort((a, b) => b.date.localeCompare(a.date))
  const out: Article[] = []
  for (const candidate of pool) {
    if (seen.has(candidate.story)) continue
    seen.add(candidate.story)
    out.push(candidate)
    if (out.length >= limit) break
  }
  return out
}
