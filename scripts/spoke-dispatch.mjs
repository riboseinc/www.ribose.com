// Spoke-side hub rebuild dispatch contract (issue #242).
// Reads the registry site ID dynamically from spoke.yaml, constructs the
// repository_dispatch payload for riboseinc/www.ribose.com, and reports
// failures via ::warning:: and $GITHUB_STEP_SUMMARY without failing the
// spoke's Pages deploy.
import { appendFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse as parseYaml } from 'yaml'

const DEFAULT_TARGET_REPO = 'riboseinc/www.ribose.com'

export function readSpokeSiteId(spokeYamlContent) {
  if (typeof spokeYamlContent !== 'string' || spokeYamlContent.trim().length === 0) {
    throw new Error('spoke.yaml is empty or not a string')
  }

  let doc
  try {
    doc = parseYaml(spokeYamlContent)
  } catch (err) {
    throw new Error(`failed to parse spoke.yaml: ${err instanceof Error ? err.message : String(err)}`)
  }

  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new Error('spoke.yaml must parse to a YAML mapping')
  }

  const candidate = [doc.hubSiteId, doc.siteId, doc.id].find(
    (value) => typeof value === 'string' && value.trim().length > 0,
  )

  if (!candidate) {
    throw new Error('spoke.yaml is missing a non-empty string site id (hubSiteId, siteId, or id)')
  }

  return candidate.trim()
}

export function buildDispatchPayload(siteId) {
  if (typeof siteId !== 'string' || siteId.trim().length === 0) {
    throw new Error('siteId must be a non-empty string')
  }

  return {
    event_type: 'spoke-published',
    client_payload: { site: siteId.trim() },
  }
}

export function buildDispatchEventForGuard(siteId) {
  const payload = buildDispatchPayload(siteId)
  return {
    action: payload.event_type,
    client_payload: payload.client_payload,
  }
}

function escapeWorkflowCommandData(value) {
  return String(value ?? '')
    .replace(/%/g, '%25')
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A')
}

export function formatDispatchSummary({
  siteId,
  ok,
  status = null,
  error = null,
  targetRepo = DEFAULT_TARGET_REPO,
}) {
  const siteLabel = typeof siteId === 'string' && siteId.trim().length > 0 ? siteId.trim() : 'unknown'

  if (ok) {
    const statusNote = status != null ? ` (HTTP ${status})` : ''
    return {
      summary: `- **Hub dispatch (\`${siteLabel}\`)**: Triggered \`${targetRepo}\` rebuild${statusNote}.`,
      warning: null,
    }
  }

  const parts = []
  if (status != null && !(typeof error === 'string' && error.includes(`HTTP ${status}`))) {
    parts.push(`HTTP ${status}`)
  }
  if (typeof error === 'string' && error.trim().length > 0) {
    parts.push(error.trim())
  }
  const detail = parts.length > 0 ? parts.join(': ') : 'unknown error'
  const safeTarget = escapeWorkflowCommandData(targetRepo)
  const safeSite = escapeWorkflowCommandData(siteLabel)
  const safeDetail = escapeWorkflowCommandData(detail)

  return {
    summary: `- **Hub dispatch (\`${siteLabel}\`)**: FAILED to trigger \`${targetRepo}\` rebuild (${detail}).`,
    warning: `::warning title=Hub dispatch failed::Failed to trigger ${safeTarget} rebuild for spoke "${safeSite}" (${safeDetail}).`,
  }
}

export async function dispatchHubRebuild({
  spokeYamlPath = 'spoke.yaml',
  token,
  fetchImpl = fetch,
  targetRepo = DEFAULT_TARGET_REPO,
} = {}) {
  let siteId = null
  try {
    const raw = readFileSync(spokeYamlPath, 'utf8')
    siteId = readSpokeSiteId(raw)
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err)
    return {
      ok: false,
      siteId: null,
      status: null,
      error,
      ...formatDispatchSummary({ siteId: null, ok: false, status: null, error, targetRepo }),
    }
  }

  const resolvedToken = typeof token === 'string' ? token.trim() : ''
  if (!resolvedToken) {
    const error = 'HUB_DISPATCH_TOKEN is not set'
    return {
      ok: false,
      siteId,
      status: null,
      error,
      ...formatDispatchSummary({ siteId, ok: false, status: null, error, targetRepo }),
    }
  }

  const payload = buildDispatchPayload(siteId)
  const url = `https://api.github.com/repos/${targetRepo}/dispatches`

  let res
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resolvedToken}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'ribose-spoke-dispatch',
      },
      body: JSON.stringify(payload),
    })
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err)
    return {
      ok: false,
      siteId,
      status: null,
      error,
      ...formatDispatchSummary({ siteId, ok: false, status: null, error, targetRepo }),
    }
  }

  const status = typeof res?.status === 'number' ? res.status : null
  if (res?.ok) {
    return {
      ok: true,
      siteId,
      status,
      error: null,
      ...formatDispatchSummary({ siteId, ok: true, status, error: null, targetRepo }),
    }
  }

  let bodyText = ''
  try {
    if (typeof res?.text === 'function') {
      bodyText = (await res.text()).trim()
    }
  } catch {
    // ignore body read failures
  }

  const statusText = typeof res?.statusText === 'string' ? res.statusText.trim() : ''
  const error = bodyText || statusText || (status != null ? `HTTP ${status}` : 'dispatch request failed')

  return {
    ok: false,
    siteId,
    status,
    error,
    ...formatDispatchSummary({ siteId, ok: false, status, error, targetRepo }),
  }
}

function parseArgs(argv) {
  let spokeYamlPath = 'spoke.yaml'
  let targetRepo = DEFAULT_TARGET_REPO

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--spoke-yaml' && argv[i + 1]) {
      spokeYamlPath = argv[++i]
    } else if (arg === '--target-repo' && argv[i + 1]) {
      targetRepo = argv[++i]
    }
  }

  return { spokeYamlPath, targetRepo }
}

async function runCli() {
  const { spokeYamlPath, targetRepo } = parseArgs(process.argv.slice(2))
  const result = await dispatchHubRebuild({
    spokeYamlPath,
    token: process.env.HUB_DISPATCH_TOKEN,
    targetRepo,
  })

  if (process.env.GITHUB_STEP_SUMMARY) {
    try {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${result.summary}\n`, 'utf8')
    } catch (err) {
      console.error(`::warning::Failed to write GITHUB_STEP_SUMMARY: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  if (result.warning) {
    console.log(result.warning)
  } else {
    console.log(result.summary)
  }

  process.exit(0)
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  runCli()
}
