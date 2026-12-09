import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('cachedFetch', () => {
  let tmpDir: string
  let originalWireRefresh: string | undefined

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'cached-fetch-spec-'))
    originalWireRefresh = process.env.WIRE_REFRESH
    delete process.env.WIRE_REFRESH
    vi.resetModules()
    vi.spyOn(process, 'cwd').mockReturnValue(tmpDir)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    if (originalWireRefresh === undefined) {
      delete process.env.WIRE_REFRESH
    } else {
      process.env.WIRE_REFRESH = originalWireRefresh
    }
    rmSync(tmpDir, { recursive: true, force: true })
  })

  it('returns the cached body when WIRE_REFRESH is unset and cache is fresh', async () => {
    const cacheKey = 'newsml/example/newsml.xml'
    const cacheFile = join(tmpDir, '.wire-cache', cacheKey)
    mkdirSync(dirname(cacheFile), { recursive: true })
    writeFileSync(cacheFile, '<cached-body/>', 'utf8')

    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const { cachedFetch } = await import('./cachedFetch')
    const body = await cachedFetch('https://example.org/news-data/newsml.xml', cacheKey, 'test')

    expect(body).toBe('<cached-body/>')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('re-fetches and updates cache when WIRE_REFRESH=1 even if cache is fresh', async () => {
    const cacheKey = 'newsml/example/newsml.xml'
    const cacheFile = join(tmpDir, '.wire-cache', cacheKey)
    mkdirSync(dirname(cacheFile), { recursive: true })
    writeFileSync(cacheFile, '<stale-body/>', 'utf8')

    process.env.WIRE_REFRESH = '1'
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => '<fresh-body/>',
    })
    vi.stubGlobal('fetch', fetchMock)

    const { cachedFetch } = await import('./cachedFetch')
    const body = await cachedFetch('https://example.org/news-data/newsml.xml', cacheKey, 'test')

    expect(body).toBe('<fresh-body/>')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('https://example.org/news-data/newsml.xml')
    expect(readFileSync(cacheFile, 'utf8')).toBe('<fresh-body/>')
  })
})
