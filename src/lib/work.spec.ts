import { describe, expect, it } from 'vitest'
import { caseStudies, caseStudyBySlug, caseStudyHref } from './work'

describe('case studies', () => {
  it('lists the five published case studies in order', () => {
    expect(caseStudies.map((c) => c.slug)).toEqual([
      'ietf-bibxml',
      'iso-geodetic-register',
      'iso-24229',
      'bipm-si-brochure',
      'geolexica',
    ])
  })

  it('gives every case study a unique slug, client, title and summary', () => {
    expect(new Set(caseStudies.map((c) => c.slug)).size).toBe(caseStudies.length)
    expect(caseStudies.every((c) => c.client && c.title && c.summary)).toBe(true)
  })

  it('resolves hrefs from slugs', () => {
    expect(caseStudyHref('geolexica')).toBe('/work/geolexica')
    expect(caseStudyBySlug('geolexica')?.title).toBe('Geolexica terminology portals')
    expect(caseStudyBySlug('does-not-exist')).toBeUndefined()
  })
})
