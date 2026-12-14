import { createHash, verify } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

export interface WireKeyEntry {
  site: string
  keyId: string
  algorithm: string
  path?: string
  publicKeyPem: string
}

export interface WireKeyIndex {
  keys: WireKeyEntry[]
}

export interface WireSignature {
  format: string
  algorithm: string
  signer: string
  keyId: string
  signedAt?: string
  digests: {
    'item.yaml': string
    'body.adoc': string
    media: Record<string, string>
    mediaManifest: string
  }
  signature: string
}

export interface VerificationResult {
  status: 'signed' | 'unsigned' | 'unverifiable' | 'tampered'
  signer?: string
  keyId?: string
  signedAt?: string
  reason?: string
}

export interface CanonicalPayloadParams {
  signer: string
  keyId: string
  itemYamlSha256: string
  bodyAdocSha256: string
  mediaManifestSha256: string
}

function toBuffer(input: Buffer | Uint8Array | string): Buffer {
  if (Buffer.isBuffer(input)) return input
  if (typeof input === 'string') return Buffer.from(input, 'utf8')
  return Buffer.from(input.buffer, input.byteOffset, input.byteLength)
}

export function sha256Hex(input: Buffer | Uint8Array | string): string {
  return createHash('sha256').update(toBuffer(input)).digest('hex')
}

export function computeMediaManifestDigest(
  mediaFiles: Record<string, Buffer | Uint8Array | string>,
): { media: Record<string, string>; mediaManifest: string } {
  const normalizedEntries = Object.entries(mediaFiles).map(([rel, content]) => [
    rel.replace(/\\/g, '/'),
    content,
  ] as const)

  normalizedEntries.sort(([a], [b]) =>
    Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8')),
  )

  const media: Record<string, string> = {}
  const lines: string[] = []
  for (const [rel, content] of normalizedEntries) {
    const digest = sha256Hex(content)
    media[rel] = digest
    lines.push(`${rel}\t${digest}\n`)
  }

  const mediaManifestStr = lines.join('')
  const mediaManifest = sha256Hex(Buffer.from(mediaManifestStr, 'utf8'))
  return { media, mediaManifest }
}

export function buildCanonicalPayload(params: CanonicalPayloadParams): string {
  return [
    'wire-sig/1.0',
    `signer:${params.signer}`,
    `keyId:${params.keyId}`,
    `item.yaml:${params.itemYamlSha256}`,
    `body.adoc:${params.bodyAdocSha256}`,
    `mediaManifest:${params.mediaManifestSha256}`,
    '',
  ].join('\n')
}

function isMalformedSignature(sig: unknown): sig is WireSignature {
  if (!sig || typeof sig !== 'object') return true
  const s = sig as Record<string, unknown>
  if (
    typeof s.format !== 'string' ||
    typeof s.algorithm !== 'string' ||
    typeof s.signer !== 'string' ||
    typeof s.keyId !== 'string' ||
    typeof s.signature !== 'string'
  ) {
    return true
  }
  if (!s.digests || typeof s.digests !== 'object') return true
  const d = s.digests as Record<string, unknown>
  if (
    typeof d['item.yaml'] !== 'string' ||
    typeof d['body.adoc'] !== 'string' ||
    typeof d.mediaManifest !== 'string' ||
    !d.media ||
    typeof d.media !== 'object' ||
    Array.isArray(d.media)
  ) {
    return true
  }
  return false
}

export function verifyWireArtifact(
  artifact: {
    itemYaml: Buffer | string
    bodyAdoc: Buffer | string
    media?: Record<string, Buffer | Uint8Array | string>
    signature?: WireSignature | null
  },
  keys: WireKeyIndex,
): VerificationResult {
  const sig = artifact.signature
  if (sig == null) {
    return {
      status: 'unsigned',
      reason: 'no signature present',
    }
  }

  if (isMalformedSignature(sig)) {
    const raw = sig as Partial<WireSignature>
    return {
      status: 'tampered',
      signer: typeof raw?.signer === 'string' ? raw.signer : undefined,
      keyId: typeof raw?.keyId === 'string' ? raw.keyId : undefined,
      signedAt: typeof raw?.signedAt === 'string' ? raw.signedAt : undefined,
      reason: 'malformed signature',
    }
  }

  if (sig.format !== 'wire-sig/1.0') {
    return {
      status: 'tampered',
      signer: sig.signer,
      keyId: sig.keyId,
      signedAt: sig.signedAt,
      reason: `unsupported signature format: ${sig.format}`,
    }
  }

  if (sig.algorithm !== 'ed25519') {
    return {
      status: 'tampered',
      signer: sig.signer,
      keyId: sig.keyId,
      signedAt: sig.signedAt,
      reason: `unsupported signature algorithm: ${sig.algorithm}`,
    }
  }

  const itemYamlSha256 = sha256Hex(artifact.itemYaml)
  if (sig.digests['item.yaml'] !== itemYamlSha256) {
    return {
      status: 'tampered',
      signer: sig.signer,
      keyId: sig.keyId,
      signedAt: sig.signedAt,
      reason: 'item.yaml digest mismatch',
    }
  }

  const bodyAdocSha256 = sha256Hex(artifact.bodyAdoc)
  if (sig.digests['body.adoc'] !== bodyAdocSha256) {
    return {
      status: 'tampered',
      signer: sig.signer,
      keyId: sig.keyId,
      signedAt: sig.signedAt,
      reason: 'body.adoc digest mismatch',
    }
  }

  const { media: actualMedia, mediaManifest: actualMediaManifest } =
    computeMediaManifestDigest(artifact.media ?? {})

  const sigMedia = sig.digests.media
  for (const [mediaPath, digest] of Object.entries(actualMedia)) {
    if (!(mediaPath in sigMedia)) {
      return {
        status: 'tampered',
        signer: sig.signer,
        keyId: sig.keyId,
        signedAt: sig.signedAt,
        reason: `unexpected media file: ${mediaPath}`,
      }
    }
    if (sigMedia[mediaPath] !== digest) {
      return {
        status: 'tampered',
        signer: sig.signer,
        keyId: sig.keyId,
        signedAt: sig.signedAt,
        reason: `media digest mismatch: ${mediaPath}`,
      }
    }
  }

  for (const mediaPath of Object.keys(sigMedia)) {
    if (!(mediaPath in actualMedia)) {
      return {
        status: 'tampered',
        signer: sig.signer,
        keyId: sig.keyId,
        signedAt: sig.signedAt,
        reason: `missing media file: ${mediaPath}`,
      }
    }
  }

  if (sig.digests.mediaManifest !== actualMediaManifest) {
    return {
      status: 'tampered',
      signer: sig.signer,
      keyId: sig.keyId,
      signedAt: sig.signedAt,
      reason: 'mediaManifest digest mismatch',
    }
  }

  const keyEntry = keys.keys.find(
    (k) => k.site === sig.signer && k.keyId === sig.keyId,
  )
  if (!keyEntry) {
    return {
      status: 'unverifiable',
      signer: sig.signer,
      keyId: sig.keyId,
      signedAt: sig.signedAt,
      reason: `unknown key: ${sig.signer}/${sig.keyId}`,
    }
  }

  if (keyEntry.algorithm !== 'ed25519' || !keyEntry.publicKeyPem) {
    return {
      status: 'unverifiable',
      signer: sig.signer,
      keyId: sig.keyId,
      signedAt: sig.signedAt,
      reason: `unusable key entry: ${sig.signer}/${sig.keyId}`,
    }
  }

  const canonicalPayload = buildCanonicalPayload({
    signer: sig.signer,
    keyId: sig.keyId,
    itemYamlSha256,
    bodyAdocSha256,
    mediaManifestSha256: actualMediaManifest,
  })

  let isValid = false
  try {
    isValid = verify(
      null,
      Buffer.from(canonicalPayload, 'utf8'),
      keyEntry.publicKeyPem,
      Buffer.from(sig.signature, 'base64'),
    )
  } catch (err) {
    return {
      status: 'unverifiable',
      signer: sig.signer,
      keyId: sig.keyId,
      signedAt: sig.signedAt,
      reason: `verification error: ${err instanceof Error ? err.message : String(err)}`,
    }
  }

  if (!isValid) {
    return {
      status: 'tampered',
      signer: sig.signer,
      keyId: sig.keyId,
      signedAt: sig.signedAt,
      reason: 'Ed25519 signature verification failed',
    }
  }

  return {
    status: 'signed',
    signer: sig.signer,
    keyId: sig.keyId,
    signedAt: sig.signedAt,
  }
}

function collectMediaFiles(
  dir: string,
  relPrefix: string,
  out: Record<string, Buffer>,
): void {
  const entries = readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    const relPath = `${relPrefix}/${entry.name}`
    if (entry.isDirectory()) {
      collectMediaFiles(fullPath, relPath, out)
    } else if (entry.isFile()) {
      out[relPath] = readFileSync(fullPath)
    }
  }
}

export function loadWireKeyIndex(keyIndexPath: string): WireKeyIndex {
  if (!existsSync(keyIndexPath)) {
    return { keys: [] }
  }
  const parsed = JSON.parse(readFileSync(keyIndexPath, 'utf8')) as Partial<WireKeyIndex>
  return {
    keys: Array.isArray(parsed.keys) ? parsed.keys : [],
  }
}

export function verifyWireDirectory(
  articleDir: string,
  keys: WireKeyIndex,
): VerificationResult {
  const itemPath = path.join(articleDir, 'item.yaml')
  const bodyPath = path.join(articleDir, 'body.adoc')
  if (!existsSync(itemPath) || !existsSync(bodyPath)) {
    return {
      status: 'unverifiable',
      reason: 'missing item.yaml or body.adoc',
    }
  }

  const sigPath = path.join(articleDir, 'signature.json')
  let signature: WireSignature | null = null
  if (existsSync(sigPath)) {
    try {
      signature = JSON.parse(readFileSync(sigPath, 'utf8')) as WireSignature
    } catch {
      return {
        status: 'tampered',
        reason: 'malformed signature.json',
      }
    }
  }

  const media: Record<string, Buffer> = {}
  const mediaDir = path.join(articleDir, 'media')
  if (existsSync(mediaDir)) {
    collectMediaFiles(mediaDir, 'media', media)
  }

  return verifyWireArtifact(
    {
      itemYaml: readFileSync(itemPath),
      bodyAdoc: readFileSync(bodyPath),
      media,
      signature,
    },
    keys,
  )
}
