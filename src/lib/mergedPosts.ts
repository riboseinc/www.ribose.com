// Duplicate posts merged into one surviving story. The map lives in
// data/merged-post-redirects.json (language -> retired slug -> survivor
// slug); every URL form of a retired post redirects to the survivor: the
// hub URL, its date-form URL, its old /blog/ URL, and any earlier legacy
// redirect that pointed at the retired post.

export interface MergedPosts {
  /** URL to redirect -> survivor URL */
  redirects: Record<string, string>
  /** retired hub URL -> survivor URL (retargets older redirects) */
  targets: Map<string, string>
}

export const buildMergedPostRedirects = (
  byLang: Record<string, Record<string, string>>,
): MergedPosts => {
  const redirects: Record<string, string> = {}
  const targets = new Map<string, string>()
  for (const [lang, posts] of Object.entries(byLang)) {
    const base = lang === 'en' ? '/news/' : `/news/${lang}/`
    const blog = lang === 'en' ? '/blog' : `/${lang}/blog`
    for (const [from, to] of Object.entries(posts)) {
      // A survivor in another language is written as an absolute path
      // (e.g. an untranslated duplicate redirects to the English story).
      const survivor = to.startsWith('/') ? to : `${base}${to}`
      const date = from.slice(0, 10)
      const rest = from.slice(11)
      targets.set(`${base}${from}`, survivor)
      redirects[`${base}${from}`] = survivor
      redirects[`${base}${date}/${rest}`] = survivor
      redirects[`${blog}/${date}/${rest}`] = survivor
    }
  }
  return { redirects, targets }
}
