import { describe, expect, it } from 'vitest'
import {
  breadcrumbJsonLd,
  canonicalUrl,
  CONTENT_LICENSE_URL,
  itemListJsonLd,
  newsArticleJsonLd,
  organizationJsonLd,
  personJsonLd,
  softwareJsonLd,
} from './seo'

describe('canonicalUrl', () => {
  it('resolves paths against the site origin', () => {
    expect(canonicalUrl('/platforms/metanorma')).toBe('https://www.ribose.com/platforms/metanorma')
    expect(canonicalUrl()).toBe('https://www.ribose.com/')
  })
})

describe('organizationJsonLd', () => {
  it('is a valid Organization with GitHub sameAs entries', () => {
    const org = organizationJsonLd()
    expect(org['@type']).toBe('Organization')
    expect(org.url).toBe('https://www.ribose.com')
    expect(org.sameAs.every((u: string) => u.startsWith('https://github.com/'))).toBe(true)
    expect(org.sameAs).toContain('https://github.com/riboseinc')
  })
})

describe('softwareJsonLd', () => {
  it('describes a suite with its repository and publisher', () => {
    const ld = softwareJsonLd({ name: 'RNP', tagline: 'OpenPGP', org: 'riboseinc', id: 'rnp' })
    expect(ld['@type']).toBe('SoftwareSourceCode')
    expect(ld.codeRepository).toBe('https://github.com/riboseinc')
    expect(ld.url).toBe('https://www.ribose.com/technologies/rnp')
    expect(ld.publisher.name).toBe('Ribose')
    expect(ld.sameAs).toEqual(['https://github.com/riboseinc'])
    expect('applicationCategory' in ld).toBe(false)
  })

  it('adds the project website and domain category the registry carries', () => {
    const ld = softwareJsonLd({
      name: 'Metanorma', tagline: 'Standards authoring', org: 'metanorma', id: 'metanorma',
      site: 'https://www.metanorma.org', domain: 'standards',
    })
    expect(ld.sameAs).toEqual(['https://github.com/metanorma', 'https://www.metanorma.org'])
    expect('applicationCategory' in ld).toBe(true)
  })

  it('ignores registry placeholder sites', () => {
    const ld = softwareJsonLd({
      name: 'X', tagline: 'Y', org: 'x', id: 'x', site: 'todo: none found', domain: 'standards',
    })
    expect(ld.sameAs).toEqual(['https://github.com/x'])
  })
})

describe('itemListJsonLd', () => {
  it('numbers the items from 1 with absolute URLs', () => {
    const ld = itemListJsonLd('Ribose products', [
      { name: 'Metanorma', path: '/technologies/metanorma' },
      { name: 'RNP', path: '/technologies/rnp' },
    ])
    expect(ld['@type']).toBe('ItemList')
    expect(ld.numberOfItems).toBe(2)
    expect(ld.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Metanorma', url: 'https://www.ribose.com/technologies/metanorma' },
      { '@type': 'ListItem', position: 2, name: 'RNP', url: 'https://www.ribose.com/technologies/rnp' },
    ])
  })
})

describe('personJsonLd', () => {
  it('describes a team member with role, portrait and employer', () => {
    const ld = personJsonLd({ name: 'Ronald Tse', role: 'Founder and CEO', picture: 'pages/about/ronald.jpg' })
    expect(ld['@type']).toBe('Person')
    expect(ld.name).toBe('Ronald Tse')
    expect(ld.jobTitle).toBe('Founder and CEO')
    expect(ld.image).toBe('https://www.ribose.com/images/pages/about/ronald.jpg')
    expect(ld.url).toBe('https://www.ribose.com/people')
    expect(ld.worksFor).toEqual({ '@type': 'Organization', name: 'Ribose', url: 'https://www.ribose.com' })
    expect('sameAs' in ld).toBe(false)
  })

  it('lists an advisor profile URL as sameAs and omits absent fields', () => {
    const ld = personJsonLd({ name: 'David Douglas', profileUrl: 'http://nearwalden.com' })
    expect(ld.sameAs).toEqual(['http://nearwalden.com'])
    expect('jobTitle' in ld).toBe(false)
    expect('image' in ld).toBe(false)
  })

  it('ignores non-http profile values', () => {
    const ld = personJsonLd({ name: 'X', profileUrl: 'javascript:alert(1)' })
    expect('sameAs' in ld).toBe(false)
  })
})

describe('newsArticleJsonLd', () => {
  it('carries the canonical origin URL, publication date, and language', () => {
    const ld = newsArticleJsonLd({
      headline: 'Ribose wins award',
      canonical: 'https://www.metanorma.org/blog/2026-01-01-x/',
      published: '2026-01-01',
      language: 'en',
    })
    expect(ld.mainEntityOfPage).toBe('https://www.metanorma.org/blog/2026-01-01-x/')
    expect(ld.datePublished).toBe('2026-01-01T00:00:00Z')
    expect(ld.inLanguage).toBe('en')
    expect(ld.license).toBe(CONTENT_LICENSE_URL)
    expect('author' in ld).toBe(false)
    expect('isBasedOn' in ld).toBe(false)
  })

  it('omits datePublished when the date is unknown', () => {
    const ld = newsArticleJsonLd({ headline: 'H', canonical: 'https://x/', published: null, language: 'en' })
    expect('datePublished' in ld).toBe(false)
  })

  it('adds authors, isBasedOn, and articleSection for a republished story', () => {
    const ld = newsArticleJsonLd({
      headline: 'H',
      canonical: 'https://www.metanorma.org/blog/2026-01-01-x/',
      published: '2026-01-01',
      language: 'en',
      authors: [{ name: 'Ronald Tse' }, { name: 'Jeffrey Lau' }],
      isBasedOn: 'https://www.metanorma.org/blog/2026-01-01-x/',
      articleSection: 'Metanorma',
    })
    expect(ld.author).toEqual([
      { '@type': 'Person', name: 'Ronald Tse', url: 'https://www.ribose.com/people' },
      { '@type': 'Person', name: 'Jeffrey Lau', url: 'https://www.ribose.com/people' },
    ])
    expect(ld.isBasedOn).toBe('https://www.metanorma.org/blog/2026-01-01-x/')
    expect(ld.articleSection).toBe('Metanorma')
  })

  it('normalises a datetime with an offset to a UTC RFC 3339 stamp', () => {
    const ld = newsArticleJsonLd({
      headline: 'H', canonical: 'https://x/', published: '2026-09-02T14:00:00+08:00', language: 'en',
    })
    expect(ld.datePublished).toBe('2026-09-02T06:00:00Z')
  })
})

describe('breadcrumbJsonLd', () => {
  it('numbers the trail from 1 with absolute URLs', () => {
    const ld = breadcrumbJsonLd([
      { name: 'News', path: '/news' },
      { name: 'Press', path: '/news/2026-01-01-x' },
    ])
    expect(ld.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'News', item: 'https://www.ribose.com/news' },
      { '@type': 'ListItem', position: 2, name: 'Press', item: 'https://www.ribose.com/news/2026-01-01-x' },
    ])
  })
})
