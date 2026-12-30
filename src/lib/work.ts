// The case studies under /work. Each entry names the client and the one-line
// summary shown on the home page "Selected work" cards and the /work index;
// the case pages themselves carry the sourced detail.
export interface CaseStudy {
  slug: string
  client: string
  title: string
  summary: string
}

export const caseStudies: readonly CaseStudy[] = Object.freeze([
  {
    slug: 'ietf-bibxml',
    client: 'IETF',
    title: 'The IETF BibXML service',
    summary: 'Bibliographic infrastructure behind RFC and Internet-Draft authoring, operated in production.',
  },
  {
    slug: 'iso-geodetic-register',
    client: 'ISO',
    title: 'ISO Geodetic Register',
    summary: 'Ribose operates the ISO Geodetic Register (ISO 19127 — geodetic codes, coordinate reference systems and transformations).',
  },
  {
    slug: 'iso-24229',
    client: 'ISO',
    title: 'ISO 24229 registry',
    summary: 'Ribose maintains the ISO 24229 registry of written language conversion systems.',
  },
  {
    slug: 'bipm-si-brochure',
    client: 'BIPM',
    title: 'Machine-readable BIPM outcomes',
    summary: 'CGPM and CIPM resolutions as structured, citable data — the semantic edition of the SI Brochure.',
  },
  {
    slug: 'geolexica',
    client: 'ISO/TC 211',
    title: 'Geolexica terminology portals',
    summary: 'The Multi-Lingual Glossary of Terms for ISO/TC 211 and terminology sites for standards committees.',
  },
])

export const caseStudyHref = (slug: string): string => `/work/${slug}`

export const caseStudyBySlug = (slug: string): CaseStudy | undefined =>
  caseStudies.find((study) => study.slug === slug)
