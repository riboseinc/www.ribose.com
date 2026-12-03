import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { legalPages } from './pages'

// Jekyll-era Liquid never renders under Astro — it reaches visitors as
// literal `{{ ... }}` text. Pages must carry resolved values.
const LIQUID = /\{\{\s*(site|page|revision)\b|\{%\s*(link|include|raw|endraw)\b/

describe('legalPages', () => {
  it('no page body carries unrendered Jekyll Liquid', () => {
    const offenders = legalPages()
      .filter((p) => LIQUID.test(p.bodyAdoc))
      .map((p) => p.slug)
    expect(offenders).toEqual([])
  })

  it('the OpenPGP keys page is a real page with the release-signing keys', () => {
    const page = legalPages().find((p) => p.slug === 'openpgp_keys')
    expect(page?.title).toBe('OpenPGP keys')
    expect(page?.bodyAdoc).toContain('31AF5A24 D861EFCB 7CB79A19 24900CE0 AEFB5417')
    expect(page?.bodyAdoc).toContain('/openpgp/31AF5A24D861EFCB7CB79A1924900CE0AEFB5417-50DA59D5B9134FA2DB1EB20CFB829AB5D0FE017F.asc')
  })

  it('no redirect source shadows a real page route', () => {
    const cfg = readFileSync(new URL('../../astro.config.mjs', import.meta.url), 'utf8')
    const block = cfg.match(/redirects:\s*\{([\s\S]*?)\n\s*\}/)?.[1] ?? ''
    const sources = [...block.matchAll(/'([^']+)':\s*'[^']+'/g)]
      .map((m) => m[1].replace(/^\//, '').replace(/\/$/, ''))
    const shadowed = legalPages()
      .map((p) => p.slug)
      .filter((slug) => sources.includes(slug))
    expect(shadowed).toEqual([])
  })
})
