import { describe, expect, it } from 'vitest'
import { SITES, TARGETS, coreDrift, selectSites } from './property-stack.mjs'

describe('TARGETS', () => {
  it('contains exactly the four core packages', () => {
    expect(Object.keys(TARGETS).sort()).toEqual(['astro', 'tailwindcss', 'vite', 'vue'])
    for (const version of Object.values(TARGETS)) {
      expect(typeof version).toBe('string')
      expect(version.length).toBeGreaterThan(0)
    }
  })
})

describe('SITES', () => {
  const EXPECTED_SITES = [
    'lutaml',
    'glossarist',
    'tebako',
    'limnifs',
    'rnpgp',
    'confium',
    'claricle',
    'interscript',
    'relaton',
    'secryst',
    'serialbench',
    'engyon',
    'asciichem',
    'rhoella',
    'kaleidl',
    'logifos',
    'etassia',
    'ceradoc',
    'unidpp',
    'eikogram',
    'geolexica',
    'kotoshu',
    'parsanol',
    'essenfont',
    'capsium',
  ]

  it('has unique site names', () => {
    const names = SITES.map((s) => s.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it('has valid owner/repo format for every site', () => {
    for (const site of SITES) {
      expect(site.repo).toMatch(/^[\w.-]+\/[\w.-]+$/)
    }
  })

  it('includes all 25 issue #217 sites', () => {
    const names = SITES.map((s) => s.name)
    // containment, not exact size: the registry may add sites beyond the
    // issue's 25 (e.g. site-template) without breaking this contract
    for (const expected of EXPECTED_SITES) {
      expect(names).toContain(expected)
    }
  })
})

describe('coreDrift', () => {
  it('returns empty array when every declared core dep matches TARGETS exactly', () => {
    const pkg = {
      dependencies: { ...TARGETS },
    }
    expect(coreDrift(pkg)).toEqual([])
  })

  it('uses strict string equality without caret normalization', () => {
    const pkg = {
      dependencies: {
        astro: TARGETS.astro.replace(/^\^/, ''),
        vite: `~${TARGETS.vite.replace(/^\^/, '')}`,
      },
    }
    expect(coreDrift(pkg)).toEqual([
      { name: 'astro', current: TARGETS.astro.replace(/^\^/, ''), target: TARGETS.astro },
      { name: 'vite', current: `~${TARGETS.vite.replace(/^\^/, '')}`, target: TARGETS.vite },
    ])
  })

  it('records one drift entry per mismatching declared package with current and target', () => {
    const pkg = {
      dependencies: {
        astro: '^7.0.0',
        vite: TARGETS.vite,
        tailwindcss: '^4.0.0',
        vue: '^3.4.0',
      },
    }
    expect(coreDrift(pkg)).toEqual([
      { name: 'astro', current: '^7.0.0', target: TARGETS.astro },
      { name: 'tailwindcss', current: '^4.0.0', target: TARGETS.tailwindcss },
      { name: 'vue', current: '^3.4.0', target: TARGETS.vue },
    ])
  })

  it('reports undeclared astro as drift', () => {
    const pkg = {
      dependencies: {
        vite: TARGETS.vite,
      },
    }
    expect(coreDrift(pkg)).toEqual([
      { name: 'astro', current: '(not declared)', target: TARGETS.astro },
    ])
  })

  it('silently ignores undeclared vite, tailwindcss, and vue', () => {
    const pkg = {
      dependencies: {
        astro: TARGETS.astro,
      },
    }
    expect(coreDrift(pkg)).toEqual([])
  })

  it('checks devDependencies the same as dependencies', () => {
    const pkg = {
      devDependencies: {
        astro: TARGETS.astro,
        vite: '^8.0.0',
      },
    }
    expect(coreDrift(pkg)).toEqual([
      { name: 'vite', current: '^8.0.0', target: TARGETS.vite },
    ])
  })
})

describe('selectSites', () => {
  it('returns all of SITES when called with no argument or empty string', () => {
    expect(selectSites()).toBe(SITES)
    expect(selectSites('')).toBe(SITES)
  })

  it('returns matching entries for comma-separated names', () => {
    const selected = selectSites('lutaml,tebako')
    expect(selected.map((s) => s.name)).toEqual(['lutaml', 'tebako'])
  })

  it('tolerates whitespace around names and trailing commas', () => {
    const selected = selectSites(' lutaml ,  geolexica , ')
    expect(selected.map((s) => s.name)).toEqual(['lutaml', 'geolexica'])
  })

  it('throws an error containing all unknown site names', () => {
    expect(() => selectSites('lutaml,bogus-one,bogus-two')).toThrow(/bogus-one.*bogus-two/)
  })
})
