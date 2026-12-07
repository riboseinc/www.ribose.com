import { describe, expect, it } from 'vitest'
import { clients, memberships, nonprofits, partners, supporters } from './collections'

describe('clients', () => {
  it('acronym-named clients carry the full organization name', () => {
    const byId = (id: string) => clients().find((c) => c.id === id)
    expect(byId('bipm')?.full_name).toBe('International Bureau of Weights and Measures')
    expect(byId('oiml')?.full_name).toBe('International Organization of Legal Metrology')
    expect(byId('ogc')?.full_name).toBe('Open Geospatial Consortium')
    expect(byId('iho')?.full_name).toBe('International Hydrographic Organization')
  })

  it('uses one name per organization across the page', () => {
    const names = clients().map((c) => c.name)
    expect(names).toContain('Enosema Foundation')
    expect(names).not.toContain('Enosema')
  })
})

describe('partners', () => {
  it('lists partners with logos or a letter-tile fallback', () => {
    const ps = partners()
    expect(ps.length).toBeGreaterThanOrEqual(2)
    expect(ps.every((p) => p.name)).toBe(true)
    const plews = ps.find((p) => p.id === 'plews')
    expect(plews?.logo).toBeUndefined()
    expect(plews?.url).toContain('plewsconsulting.co.jp')
  })
})

describe('supporters', () => {
  it('lists funding organizations', () => {
    expect(supporters().map((s) => s.id)).toContain('nlnet')
  })
})

describe('nonprofits', () => {
  it('lists every supported non-profit and community service with its site URL', () => {
    const ns = nonprofits()
    expect(ns.map((n) => n.id)).toEqual([
      'iso', 'iec', 'iso24229', 'atmospheris', 'untded', 'ituob', 'enosema', 'expresslang',
    ])
    expect(ns.every((n) => n.url?.startsWith('https://'))).toBe(true)
  })

  it('ISO and IEC are community work, not customers', () => {
    expect(clients().map((c) => c.id)).not.toContain('iso')
    expect(clients().map((c) => c.id)).not.toContain('iec')
    expect(nonprofits().find((n) => n.id === 'iso')?.full_name).toBe('International Organization for Standardization')
    expect(nonprofits().find((n) => n.id === 'iec')?.full_name).toBe('International Electrotechnical Commission')
  })
})

describe('memberships', () => {
  it('lists every membership with a logo and site URL', () => {
    const ms = memberships()
    expect(ms.map((m) => m.id)).toEqual([
      'ogc', 'calconnect', 'pdf-association', 'expresslang', 'enosema', 'oin', 'epeat', 'gcloud',
    ])
    expect(ms.every((m) => m.url.startsWith('https://'))).toBe(true)
  })

  it('flags legacy memberships; current ones carry marks', () => {
    const gcloud = memberships().find((m) => m.id === 'gcloud')
    expect(gcloud?.legacy).toBe(true)
    expect(gcloud?.logo).toBeUndefined()
    const current = memberships().filter((m) => !m.legacy)
    expect(current.every((m) => m.logo)).toBe(true)
    expect(current.map((m) => m.id)).toContain('oin')
    expect(current.map((m) => m.id)).toContain('epeat')
  })
})
