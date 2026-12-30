import { describe, expect, it } from 'vitest'
import { domains, stats, suiteById, suites } from './registry'
import { registryJson, registrySnapshot } from './registrySnapshot'

describe('registrySnapshot', () => {
  it('covers the whole portfolio registry', () => {
    const snap = registrySnapshot()
    expect(snap.counts).toEqual(stats())
    expect(snap.suites).toHaveLength(suites.length)
    expect(snap.domains).toHaveLength(domains.length)
    expect(snap.site).toBe('https://www.ribose.com')
  })

  it('is deterministic: no clock input, same JSON on every call', () => {
    expect(registryJson()).toBe(registryJson())
    expect(registryJson().endsWith('\n')).toBe(true)
    expect(registryJson()).not.toMatch(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/)
  })

  it('is valid JSON with the documented top-level shape', () => {
    const parsed = JSON.parse(registryJson())
    expect(Object.keys(parsed)).toEqual(['site', 'counts', 'suites', 'platforms', 'domains'])
    expect(parsed.counts).toEqual({ suites: expect.any(Number), domains: expect.any(Number), platforms: expect.any(Number), softwares: expect.any(Number) })
  })

  it('projects each suite with its org URL and real website only', () => {
    const snap = registrySnapshot()
    const metanorma = snap.suites.find((s) => s.id === 'metanorma')!
    expect(metanorma).toMatchObject({
      id: 'metanorma',
      name: 'Metanorma',
      org: 'metanorma',
      github: 'https://github.com/metanorma',
      domain: 'standards',
      site: 'https://www.metanorma.org',
    })
    expect(metanorma.tagline).toBeTruthy()
    expect(metanorma.softwares.length).toBeGreaterThan(0)
    // "todo: none found" placeholders never reach the snapshot
    for (const suite of snap.suites) {
      expect(suite.site ?? '', suite.id).not.toMatch(/^todo:/)
      expect(suite.github).toBe(`https://github.com/${suite.org}`)
    }
  })

  it('flags deprecated suites effectively, including via their domain', () => {
    const snap = registrySnapshot()
    const byId = new Map(snap.suites.map((s) => [s.id, s]))
    expect(byId.get('cryptode')?.deprecated).toBe(true)
    expect(byId.get('ribose-platform')?.deprecated).toBe(true)
    expect(byId.get('metanorma')?.deprecated).toBeUndefined()
    expect(snap.domains.find((d) => d.id === 'collaboration')?.deprecated).toBe(true)
    expect(snap.domains.find((d) => d.id === 'standards')?.deprecated).toBeUndefined()
  })

  it('projects platforms with their suite ids and editions', () => {
    const snap = registrySnapshot()
    for (const platform of snap.platforms) {
      expect(platform.name).toBeTruthy()
      expect(platform.tagline).toBeTruthy()
      expect(platform.story).toBeTruthy()
      expect(platform.suites.length).toBeGreaterThan(0)
      for (const id of platform.suites) expect(suiteById(id), `${platform.id} → ${id}`).toBeDefined()
    }
    const primmel = snap.platforms.find((p) => p.id === 'primmel-digital-cab')!
    expect(primmel.vendor).toBe('Ribose')
    expect(primmel.editions?.map((e) => e.id)).toEqual(['smart', 'smart-plus'])
  })

  it('projects every domain with name and description', () => {
    const snap = registrySnapshot()
    for (const domain of snap.domains) {
      expect(domain.name).toBeTruthy()
      expect(domain.description).toBeTruthy()
    }
  })
})
