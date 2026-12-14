import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { validateDispatch } from '../../scripts/dispatch-guard.mjs'
import { isCheckableSite, loadWireSites } from '../../scripts/newsml-feeds.mjs'
import {
  buildDispatchEventForGuard,
  buildDispatchPayload,
  dispatchHubRebuild,
  formatDispatchSummary,
  readSpokeSiteId,
} from '../../scripts/spoke-dispatch.mjs'

const wireSites = loadWireSites()
const checkableSiteIds = new Set(wireSites.filter(isCheckableSite).map((s) => s.id))

const tempDirs: string[] = []

function makeTempSpokeYaml(content: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'spoke-dispatch-'))
  tempDirs.push(dir)
  const filePath = join(dir, 'spoke.yaml')
  writeFileSync(filePath, content, 'utf8')
  return filePath
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

describe('spoke-dispatch contract against wire registry', () => {
  it('loads the real checkable wire sites registry', () => {
    expect(checkableSiteIds.size).toBeGreaterThanOrEqual(37)
    expect(checkableSiteIds.has('pubid-com')).toBe(true)
    expect(checkableSiteIds.has('fontist-org')).toBe(true)
  })

  it('reads id from valid spoke.yaml and passes validateDispatch', () => {
    const siteId = readSpokeSiteId('id: pubid-com\nname: PubID\n')
    expect(siteId).toBe('pubid-com')

    const event = buildDispatchEventForGuard(siteId)
    expect(event).toEqual({
      action: 'spoke-published',
      client_payload: { site: 'pubid-com' },
    })
    expect(validateDispatch(event, checkableSiteIds)).toEqual({ ok: true })
  })

  it('prefers siteId or hubSiteId over local id and passes validateDispatch', () => {
    const withSiteId = readSpokeSiteId('id: fontist\nsiteId: fontist-org\n')
    expect(withSiteId).toBe('fontist-org')
    expect(validateDispatch(buildDispatchEventForGuard(withSiteId), checkableSiteIds)).toEqual({ ok: true })

    const withHubSiteId = readSpokeSiteId('id: fontist\nsiteId: wrong-id\nhubSiteId: fontist-org\n')
    expect(withHubSiteId).toBe('fontist-org')
    expect(validateDispatch(buildDispatchEventForGuard(withHubSiteId), checkableSiteIds)).toEqual({ ok: true })
  })

  it('DoD gate: rejects unregistered or mismatched spoke site IDs with unknown spoke site id', () => {
    for (const yamlContent of ['id: fontist\n', 'id: nonexistent-spoke\n']) {
      const siteId = readSpokeSiteId(yamlContent)
      const event = buildDispatchEventForGuard(siteId)
      const result = validateDispatch(event, checkableSiteIds)
      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(result.reason).toContain('unknown spoke site id')
        expect(result.reason).toContain(siteId)
      }
    }
  })

  it('fails cleanly on missing, empty, or malformed spoke.yaml', () => {
    expect(() => readSpokeSiteId('')).toThrow(/empty/i)
    expect(() => readSpokeSiteId('   \n  ')).toThrow(/empty/i)
    expect(() => readSpokeSiteId(':\n  - [unclosed')).toThrow(/parse/i)
    expect(() => readSpokeSiteId('- just-a-list\n')).toThrow(/mapping/i)
    expect(() => readSpokeSiteId('name: missing-id\n')).toThrow(/missing.*site id/i)
    expect(() => readSpokeSiteId('id: ""\n')).toThrow(/missing.*site id/i)
  })

  it('builds the repository_dispatch payload shape', () => {
    expect(buildDispatchPayload('pubid-com')).toEqual({
      event_type: 'spoke-published',
      client_payload: { site: 'pubid-com' },
    })
  })
})

describe('dispatchHubRebuild miss visibility and success handling', () => {
  it('returns ok: false with ::warning:: and summary when HUB_DISPATCH_TOKEN is missing', async () => {
    const spokeYamlPath = makeTempSpokeYaml('id: pubid-com\n')
    const fetchSpy = vi.fn()

    const result = await dispatchHubRebuild({
      spokeYamlPath,
      token: '',
      fetchImpl: fetchSpy,
    })

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(result.ok).toBe(false)
    expect(result.siteId).toBe('pubid-com')
    expect(result.status).toBeNull()
    expect(result.error).toBe('HUB_DISPATCH_TOKEN is not set')
    expect(result.warning).toMatch(/^::warning\b/)
    expect(result.warning).toContain('pubid-com')
    expect(result.warning).toContain('HUB_DISPATCH_TOKEN is not set')
    expect(result.summary).toContain('pubid-com')
    expect(result.summary).toContain('HUB_DISPATCH_TOKEN is not set')
  })

  it.each([401, 403, 500])(
    'returns ok: false with ::warning:: and summary on HTTP %i without throwing',
    async (statusCode) => {
      const spokeYamlPath = makeTempSpokeYaml('id: fontist\nsiteId: fontist-org\n')
      const fetchImpl = vi.fn(async () => ({
        ok: false,
        status: statusCode,
        statusText: 'Error',
        text: async () => `GitHub API error ${statusCode}`,
      }))

      const result = await dispatchHubRebuild({
        spokeYamlPath,
        token: 'ghp_test_token',
        fetchImpl,
      })

      expect(result.ok).toBe(false)
      expect(result.siteId).toBe('fontist-org')
      expect(result.status).toBe(statusCode)
      expect(result.error).toContain(`GitHub API error ${statusCode}`)
      expect(result.warning).toMatch(/^::warning\b/)
      expect(result.warning).toContain('fontist-org')
      expect(result.warning).toContain(`HTTP ${statusCode}`)
      expect(result.summary).toContain('fontist-org')
      expect(result.summary).toContain(`HTTP ${statusCode}`)
    },
  )

  it('returns ok: false with ::warning:: and summary on network rejection without throwing', async () => {
    const spokeYamlPath = makeTempSpokeYaml('id: konneal-org\n')
    const fetchImpl = vi.fn(async () => {
      throw new Error('ECONNRESET: socket hang up')
    })

    const result = await dispatchHubRebuild({
      spokeYamlPath,
      token: 'ghp_test_token',
      fetchImpl,
    })

    expect(result.ok).toBe(false)
    expect(result.siteId).toBe('konneal-org')
    expect(result.status).toBeNull()
    expect(result.error).toBe('ECONNRESET: socket hang up')
    expect(result.warning).toMatch(/^::warning\b/)
    expect(result.warning).toContain('konneal-org')
    expect(result.warning).toContain('ECONNRESET: socket hang up')
    expect(result.summary).toContain('konneal-org')
    expect(result.summary).toContain('ECONNRESET: socket hang up')
  })

  it('returns ok: false without throwing when spoke.yaml is missing', async () => {
    const result = await dispatchHubRebuild({
      spokeYamlPath: '/nonexistent/path/spoke.yaml',
      token: 'ghp_test_token',
    })

    expect(result.ok).toBe(false)
    expect(result.siteId).toBeNull()
    expect(result.warning).toMatch(/^::warning\b/)
    expect(result.summary).toContain('FAILED')
  })

  it('returns ok: true with a clean success summary on HTTP 204', async () => {
    const spokeYamlPath = makeTempSpokeYaml('id: pubid-com\n')
    const fetchImpl = vi.fn(async (_url, init) => {
      expect(init.method).toBe('POST')
      expect(JSON.parse(init.body)).toEqual({
        event_type: 'spoke-published',
        client_payload: { site: 'pubid-com' },
      })
      return {
        ok: true,
        status: 204,
        text: async () => '',
      }
    })

    const result = await dispatchHubRebuild({
      spokeYamlPath,
      token: 'ghp_valid_token',
      fetchImpl,
    })

    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(result.ok).toBe(true)
    expect(result.siteId).toBe('pubid-com')
    expect(result.status).toBe(204)
    expect(result.error).toBeNull()
    expect(result.warning).toBeNull()
    expect(result.summary).toContain('pubid-com')
    expect(result.summary).toContain('HTTP 204')
    expect(result.summary).toContain('riboseinc/www.ribose.com')
  })

  it('formatDispatchSummary formats success and failure cleanly', () => {
    const okFmt = formatDispatchSummary({ siteId: 'pubid-com', ok: true, status: 204 })
    expect(okFmt.warning).toBeNull()
    expect(okFmt.summary).toContain('pubid-com')

    const errFmt = formatDispatchSummary({
      siteId: 'pubid-com',
      ok: false,
      status: 403,
      error: 'Resource not accessible by integration',
    })
    expect(errFmt.warning).toMatch(/^::warning\b/)
    expect(errFmt.warning).toContain('pubid-com')
    expect(errFmt.warning).toContain('HTTP 403')
    expect(errFmt.summary).toContain('Resource not accessible by integration')
  })

  it('escapes %, CR, and LF in ::warning:: workflow commands to prevent command injection', () => {
    const fmt = formatDispatchSummary({
      siteId: 'pubid-com',
      ok: false,
      status: 500,
      error: 'boom 100%\r\n::error::injected command\n::set-output name=pwn::1',
    })
    expect(fmt.warning).not.toContain('\n')
    expect(fmt.warning).not.toContain('\r')
    expect(fmt.warning).toContain('100%25')
    expect(fmt.warning).toContain('%0D%0A::error::injected command%0A::set-output name=pwn::1')
  })
})
