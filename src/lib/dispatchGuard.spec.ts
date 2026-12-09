import { describe, expect, it } from 'vitest'
import { validateDispatch } from '../../scripts/dispatch-guard.mjs'

const knownSites = new Set(['metanorma-org', 'pubid-com', 'konneal-org'])

describe('validateDispatch', () => {
  it('accepts a well-formed dispatch from a known spoke', () => {
    const res = validateDispatch(
      {
        action: 'spoke-published',
        client_payload: { site: 'pubid-com' },
      },
      knownSites,
    )
    expect(res).toEqual({ ok: true })
  })

  it('rejects a wrong action', () => {
    const res = validateDispatch(
      {
        action: 'other-event',
        client_payload: { site: 'pubid-com' },
      },
      knownSites,
    )
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.reason).toMatch(/action/i)
  })

  it('rejects a missing action', () => {
    const res = validateDispatch(
      {
        client_payload: { site: 'pubid-com' },
      },
      knownSites,
    )
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.reason).toMatch(/action/i)
  })

  it('rejects a missing client_payload', () => {
    const res = validateDispatch(
      {
        action: 'spoke-published',
      },
      knownSites,
    )
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.reason).toMatch(/client_payload/i)
  })

  it('rejects a non-string site', () => {
    for (const site of [123, null, undefined, {}, ['pubid-com'], '']) {
      const res = validateDispatch(
        {
          action: 'spoke-published',
          client_payload: { site },
        },
        knownSites,
      )
      expect(res.ok).toBe(false)
      if (!res.ok) expect(res.reason).toMatch(/site/i)
    }
  })

  it('rejects an unknown site id', () => {
    const res = validateDispatch(
      {
        action: 'spoke-published',
        client_payload: { site: 'evil-spoke' },
      },
      knownSites,
    )
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.reason).toMatch(/unknown/i)
  })

  it('rejects null, array, and string events', () => {
    for (const event of [null, undefined, [], ['spoke-published'], 'spoke-published', 42]) {
      const res = validateDispatch(event, knownSites)
      expect(res.ok).toBe(false)
    }
  })
})
