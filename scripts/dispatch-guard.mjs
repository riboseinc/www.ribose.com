import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse as parseYaml } from 'yaml'

export function validateDispatch(event, knownSiteIds) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    return { ok: false, reason: 'event payload must be a JSON object' }
  }

  if (typeof event.action !== 'string' || event.action.length === 0) {
    return { ok: false, reason: 'missing event action' }
  }

  if (event.action !== 'spoke-published') {
    return { ok: false, reason: `unsupported action: ${event.action}` }
  }

  const payload = event.client_payload
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { ok: false, reason: 'missing or invalid client_payload' }
  }

  if (typeof payload.site !== 'string' || payload.site.length === 0) {
    return { ok: false, reason: 'client_payload.site must be a non-empty string' }
  }

  const allowed = knownSiteIds instanceof Set ? knownSiteIds : new Set(knownSiteIds)
  if (!allowed.has(payload.site)) {
    return { ok: false, reason: `unknown spoke site id: ${payload.site}` }
  }

  return { ok: true }
}

function loadKnownSiteIds(registryPath) {
  const raw = readFileSync(registryPath, 'utf8')
  const doc = parseYaml(raw)
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.sites)) {
    throw new Error('wire sites registry is missing a sites array')
  }
  return new Set(
    doc.sites
      .filter((s) => s && typeof s === 'object' && typeof s.newsml === 'string' && s.newsml.length > 0 && typeof s.id === 'string' && s.id.length > 0)
      .map((s) => s.id),
  )
}

function runCli() {
  const eventPath = process.env.GITHUB_EVENT_PATH
  if (!eventPath) {
    console.error('GITHUB_EVENT_PATH is not set')
    process.exit(1)
  }

  let event
  try {
    event = JSON.parse(readFileSync(eventPath, 'utf8'))
  } catch (err) {
    console.error(`failed to read/parse GITHUB_EVENT_PATH (${eventPath}): ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  }

  let knownSiteIds
  try {
    const registryPath = fileURLToPath(new URL('../node_modules/@riboseinc/wire/registries/sites.yaml', import.meta.url))
    knownSiteIds = loadKnownSiteIds(registryPath)
  } catch (err) {
    console.error(`failed to load wire sites registry: ${err instanceof Error ? err.message : String(err)}`)
    process.exit(1)
  }

  const result = validateDispatch(event, knownSiteIds)
  if (!result.ok) {
    console.error(result.reason)
    process.exit(1)
  }

  process.exit(0)
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  runCli()
}
