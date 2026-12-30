// Security advisories moved verbatim from the Jekyll _advisories tree.
import { readDocs } from './frontmatter'
export interface Advisory {
  slug: string; id: string; title: string; date: string
  cveId?: string; cveIds: string[]; excerpt?: string; bodyAdoc: string
}

const files = import.meta.glob('../content/advisories/*.adoc', {
  query: '?raw', import: 'default', eager: true,
}) as Record<string, string>

// CVE ids covered by the advisory body (`[[CVE-YYYY-NNNN]]` anchors), falling
// back to the frontmatter `cve_id` only when the body names none.
export const advisoryCveIds = (body: string, frontmatterCveId?: unknown): string[] => {
  const ids = [...new Set([...body.matchAll(/\[\[(CVE-[0-9]{4}-[0-9]{4,})\]\]/g)].map((m) => m[1]))]
  if (ids.length) return ids
  return typeof frontmatterCveId === 'string' && frontmatterCveId ? [frontmatterCveId] : []
}

// CSAF 2.0 document path (mirrors scripts/csaf.mjs csafDocumentPath).
export const csafHref = (advisory: Pick<Advisory, 'id' | 'date'>): string =>
  `/.well-known/csaf/${advisory.date.slice(0, 4)}/${advisory.id.toLowerCase().replace(/[^+\-a-z0-9]+/g, '_')}.json`

export const advisories = (): Advisory[] =>
  readDocs(files, (key) => key.split('/').pop()!.replace(/\.adoc$/, '')).map((doc) => {
    const fm = doc.frontmatter
    return {
      slug: doc.id,
      id: String(fm.id ?? fm.title ?? doc.id),
      title: String(fm.title ?? doc.id),
      date: String(fm.date ?? '').slice(0, 10),
      cveId: fm.cve_id as string | undefined,
      cveIds: advisoryCveIds(doc.body, fm.cve_id),
      excerpt: fm.excerpt as string | undefined,
      bodyAdoc: doc.body,
    }
  }).sort((a, b) => b.date.localeCompare(a.date))
