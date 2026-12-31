// Cache-first HTTP fetch for build-time data imports (wire, spokes).
// LAZY: the network is touched only when the cache is missing or older
// than the TTL (or WIRE_REFRESH=1 forces a refresh). Astro instantiates
// lib modules per route, so any eager fetch is multiplied by every page;
// the on-disk cache with a fresh-enough mtime short-circuits that.
// Writes are atomic (tmp + rename) so parallel route renders never read
// a torn file; a failure writes a .miss marker shared by all renderers.
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, statSync, renameSync } from 'node:fs'
import { join, dirname } from 'node:path'

const CACHE_ROOT = join(process.cwd(), '.wire-cache')
const TTL_MS = (Number(process.env.WIRE_TTL_HOURS ?? 6)) * 3600_000

const fresh = (file: string): boolean => {
  try { return Date.now() - statSync(file).mtimeMs < TTL_MS }
  catch { return false }
}

export const cachedFetch = async (
  url: string,
  cacheKey: string,
  label: string,
): Promise<string | null> => {
  const refresh = Boolean(process.env.WIRE_REFRESH)
  const cacheFile = join(CACHE_ROOT, cacheKey)
  if (existsSync(cacheFile) && !refresh && fresh(cacheFile)) {
    return readFileSync(cacheFile, 'utf8')
  }

  // A miss marker records a failed fetch so the rest of a build does not
  // retry the same URL. It expires with the same TTL as the content cache
  // and is never consulted on a forced refresh: the marker is restored with
  // the Actions wire cache, so honouring it across builds would turn one
  // transient failure into a permanent omission of that feed.
  const missMarker = `${cacheFile}.miss`
  if (!refresh && existsSync(missMarker) && fresh(missMarker)) return null
  // A fetch with no timeout can hang a build forever on a stalled
  // connection; the abort keeps the cache-fallback path reachable.
  const timeoutMs = Number(process.env.WIRE_FETCH_TIMEOUT_MS ?? 30_000)
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
    if (!res.ok) throw new Error(String(res.status))
    const text = await res.text()
    mkdirSync(dirname(cacheFile), { recursive: true })
    const tmp = `${cacheFile}.tmp-${process.pid}`
    writeFileSync(tmp, text)
    renameSync(tmp, cacheFile)
    rmSync(missMarker, { force: true })
    return text
  } catch {
    if (existsSync(cacheFile)) {
      console.warn(`[${label}] using cached ${cacheKey} (fetch failed)`)
      return readFileSync(cacheFile, 'utf8')
    }
    console.warn(`[${label}] no cache and fetch failed for ${cacheKey}; skipping`)
    mkdirSync(dirname(cacheFile), { recursive: true })
    writeFileSync(missMarker, '')
    return null
  }
}
