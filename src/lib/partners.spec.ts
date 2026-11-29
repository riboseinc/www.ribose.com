import { describe, expect, it } from 'vitest'
import { memberships, nonprofits, partners, supporters } from './collections'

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
      'iso24229', 'atmospheris', 'untded', 'ituob', 'enosema', 'expresslang',
    ])
    expect(ns.every((n) => n.url?.startsWith('https://'))).toBe(true)
  })
})

describe('memberships', () => {
  it('lists every membership with a logo and site URL', () => {
    const ms = memberships()
    expect(ms.map((m) => m.id)).toEqual(['ogc', 'calconnect', 'pdf-association', 'expresslang', 'enosema'])
    expect(ms.every((m) => m.logo && m.url.startsWith('https://'))).toBe(true)
  })
})
