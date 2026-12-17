import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  buildCanonicalPayload,
  computeMediaManifestDigest,
  sha256Hex,
  verifyWireArtifact,
  verifyWireDirectory,
  type WireKeyIndex,
  type WireSignature,
} from './wireVerify'
import { importVerifiedWireArticles } from './sources/wireSource'
import type { WireArticleFull, WireReader } from './wire'

function generateEd25519Pair() {
  return generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  })
}

function signArtifact(params: {
  signer: string
  keyId: string
  signedAt?: string
  privateKeyPem: string
  itemYaml: Buffer | string
  bodyAdoc: Buffer | string
  media?: Record<string, Buffer | Uint8Array | string>
}): WireSignature {
  const itemYamlSha256 = sha256Hex(params.itemYaml)
  const bodyAdocSha256 = sha256Hex(params.bodyAdoc)
  const { media, mediaManifest } = computeMediaManifestDigest(params.media ?? {})

  const payload = buildCanonicalPayload({
    signer: params.signer,
    keyId: params.keyId,
    itemYamlSha256,
    bodyAdocSha256,
    mediaManifestSha256: mediaManifest,
  })

  const signature = sign(
    null,
    Buffer.from(payload, 'utf8'),
    params.privateKeyPem,
  ).toString('base64')

  return {
    format: 'wire-sig/1.0',
    algorithm: 'ed25519',
    signer: params.signer,
    keyId: params.keyId,
    signedAt: params.signedAt ?? '2026-12-14T00:00:00Z',
    digests: {
      'item.yaml': itemYamlSha256,
      'body.adoc': bodyAdocSha256,
      media,
      mediaManifest,
    },
    signature,
  }
}

const tempDirs: string[] = []
function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterAll(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('wireVerify (wire-sig/1.0)', () => {
  const primaryPair = generateEd25519Pair()
  const wrongPair = generateEd25519Pair()

  const keyIndex: WireKeyIndex = {
    keys: [
      {
        site: 'ribose-com',
        keyId: '2026-01',
        algorithm: 'ed25519',
        path: 'keys/ribose-com/2026-01.pub',
        publicKeyPem: primaryPair.publicKey,
      },
    ],
  }

  const baseItemYaml = [
    'id: urn:ribose:news:2026-12-14:ribose-com:sample',
    'headline: Sample News',
    'language: en',
    'originSite: ribose-com',
    'canonical: https://www.ribose.com/news/2026-12-14-ribose-com-sample',
  ].join('\n')
  const baseBodyAdoc = '= Sample News\n\nHello from Ribose wire.\n'
  const baseMedia = {
    'media/hero.svg': '<svg xmlns="http://www.w3.org/2000/svg"><circle r="10"/></svg>',
    'media/a-diagram.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  }

  it('verifies a valid signed artifact', () => {
    const sig = signArtifact({
      signer: 'ribose-com',
      keyId: '2026-01',
      privateKeyPem: primaryPair.privateKey,
      itemYaml: baseItemYaml,
      bodyAdoc: baseBodyAdoc,
      media: baseMedia,
    })

    const result = verifyWireArtifact(
      {
        itemYaml: baseItemYaml,
        bodyAdoc: baseBodyAdoc,
        media: baseMedia,
        signature: sig,
      },
      keyIndex,
    )

    expect(result).toEqual({
      status: 'signed',
      signer: 'ribose-com',
      keyId: '2026-01',
      signedAt: '2026-12-14T00:00:00Z',
    })
  })

  it('rejects body bit-flip as tampered', () => {
    const sig = signArtifact({
      signer: 'ribose-com',
      keyId: '2026-01',
      privateKeyPem: primaryPair.privateKey,
      itemYaml: baseItemYaml,
      bodyAdoc: baseBodyAdoc,
      media: baseMedia,
    })

    const result = verifyWireArtifact(
      {
        itemYaml: baseItemYaml,
        bodyAdoc: baseBodyAdoc.replace('Hello', 'Jello'),
        media: baseMedia,
        signature: sig,
      },
      keyIndex,
    )

    expect(result.status).toBe('tampered')
    expect(result.reason).toMatch(/body\.adoc/)
  })

  it('rejects item.yaml modification as tampered', () => {
    const sig = signArtifact({
      signer: 'ribose-com',
      keyId: '2026-01',
      privateKeyPem: primaryPair.privateKey,
      itemYaml: baseItemYaml,
      bodyAdoc: baseBodyAdoc,
      media: baseMedia,
    })

    const result = verifyWireArtifact(
      {
        itemYaml: baseItemYaml.replace('Sample News', 'Altered News'),
        bodyAdoc: baseBodyAdoc,
        media: baseMedia,
        signature: sig,
      },
      keyIndex,
    )

    expect(result.status).toBe('tampered')
    expect(result.reason).toMatch(/item\.yaml/)
  })

  it('rejects media swap, added media, and missing media as tampered', () => {
    const sig = signArtifact({
      signer: 'ribose-com',
      keyId: '2026-01',
      privateKeyPem: primaryPair.privateKey,
      itemYaml: baseItemYaml,
      bodyAdoc: baseBodyAdoc,
      media: baseMedia,
    })

    const swapped = verifyWireArtifact(
      {
        itemYaml: baseItemYaml,
        bodyAdoc: baseBodyAdoc,
        media: {
          ...baseMedia,
          'media/hero.svg': '<svg><rect width="1" height="1"/></svg>',
        },
        signature: sig,
      },
      keyIndex,
    )
    expect(swapped.status).toBe('tampered')
    expect(swapped.reason).toMatch(/media digest mismatch/)

    const added = verifyWireArtifact(
      {
        itemYaml: baseItemYaml,
        bodyAdoc: baseBodyAdoc,
        media: {
          ...baseMedia,
          'media/extra.txt': 'injected',
        },
        signature: sig,
      },
      keyIndex,
    )
    expect(added.status).toBe('tampered')
    expect(added.reason).toMatch(/unexpected media/)

    const missing = verifyWireArtifact(
      {
        itemYaml: baseItemYaml,
        bodyAdoc: baseBodyAdoc,
        media: {
          'media/hero.svg': baseMedia['media/hero.svg'],
        },
        signature: sig,
      },
      keyIndex,
    )
    expect(missing.status).toBe('tampered')
    expect(missing.reason).toMatch(/missing media/)
  })

  it('rejects signature signed by wrong private key as tampered', () => {
    const sig = signArtifact({
      signer: 'ribose-com',
      keyId: '2026-01',
      privateKeyPem: wrongPair.privateKey,
      itemYaml: baseItemYaml,
      bodyAdoc: baseBodyAdoc,
      media: baseMedia,
    })

    const result = verifyWireArtifact(
      {
        itemYaml: baseItemYaml,
        bodyAdoc: baseBodyAdoc,
        media: baseMedia,
        signature: sig,
      },
      keyIndex,
    )

    expect(result.status).toBe('tampered')
    expect(result.reason).toMatch(/Ed25519 signature verification failed/)
  })

  it('marks unknown keyId as unverifiable', () => {
    const sig = signArtifact({
      signer: 'ribose-com',
      keyId: '2026-99',
      privateKeyPem: primaryPair.privateKey,
      itemYaml: baseItemYaml,
      bodyAdoc: baseBodyAdoc,
      media: baseMedia,
    })

    const result = verifyWireArtifact(
      {
        itemYaml: baseItemYaml,
        bodyAdoc: baseBodyAdoc,
        media: baseMedia,
        signature: sig,
      },
      keyIndex,
    )

    expect(result.status).toBe('unverifiable')
    expect(result.signer).toBe('ribose-com')
    expect(result.keyId).toBe('2026-99')
    expect(result.reason).toMatch(/unknown key/)
  })

  it('marks missing signature as unsigned', () => {
    const result = verifyWireArtifact(
      {
        itemYaml: baseItemYaml,
        bodyAdoc: baseBodyAdoc,
        media: baseMedia,
        signature: null,
      },
      keyIndex,
    )

    expect(result).toEqual({
      status: 'unsigned',
      reason: 'no signature present',
    })
  })

  it('verifies an article directory on disk', () => {
    const dir = makeTempDir('wire-dir-')
    mkdirSync(path.join(dir, 'media'), { recursive: true })
    writeFileSync(path.join(dir, 'item.yaml'), baseItemYaml)
    writeFileSync(path.join(dir, 'body.adoc'), baseBodyAdoc)
    writeFileSync(path.join(dir, 'media/hero.svg'), baseMedia['media/hero.svg'])
    writeFileSync(path.join(dir, 'media/a-diagram.png'), baseMedia['media/a-diagram.png'])

    const sig = signArtifact({
      signer: 'ribose-com',
      keyId: '2026-01',
      privateKeyPem: primaryPair.privateKey,
      itemYaml: baseItemYaml,
      bodyAdoc: baseBodyAdoc,
      media: baseMedia,
    })
    writeFileSync(path.join(dir, 'signature.json'), JSON.stringify(sig, null, 2))

    const ok = verifyWireDirectory(dir, keyIndex)
    expect(ok.status).toBe('signed')
    expect(ok.signer).toBe('ribose-com')
    expect(ok.keyId).toBe('2026-01')
  })
})

describe('hub wire import verification', () => {
  it('imports signed/unsigned/unverifiable items with explicit provenance and rejects tampered items', () => {
    const primaryPair = generateEd25519Pair()
    const publishDir = makeTempDir('wire-publish-')

    const keysDir = path.join(publishDir, 'keys', 'ribose-com')
    mkdirSync(keysDir, { recursive: true })
    writeFileSync(path.join(keysDir, '2026-01.pub'), primaryPair.publicKey)

    const keyIndex: WireKeyIndex = {
      keys: [
        {
          site: 'ribose-com',
          keyId: '2026-01',
          algorithm: 'ed25519',
          path: 'keys/ribose-com/2026-01.pub',
          publicKeyPem: primaryPair.publicKey,
        },
      ],
    }
    writeFileSync(
      path.join(publishDir, 'keys', 'index.json'),
      JSON.stringify(keyIndex, null, 2),
    )

    const items: Array<{
      slug: string
      mode: 'signed' | 'unsigned' | 'unverifiable' | 'tampered'
    }> = [
      { slug: 'valid-story', mode: 'signed' },
      { slug: 'unsigned-story', mode: 'unsigned' },
      { slug: 'unverifiable-story', mode: 'unverifiable' },
      { slug: 'tampered-story', mode: 'tampered' },
    ]

    const fullArticles: WireArticleFull[] = []

    for (const item of items) {
      const relPath = `2026-12-14/${item.slug}/`
      const itemDir = path.join(publishDir, relPath)
      mkdirSync(itemDir, { recursive: true })

      const id = `urn:ribose:news:2026-12-14:ribose-com:${item.slug}`
      const itemYaml = [
        `id: ${id}`,
        `headline: Story ${item.slug}`,
        `language: en`,
        `originSite: ribose-com`,
        `canonical: https://www.ribose.com/news/2026-12-14-ribose-com-${item.slug}`,
      ].join('\n')
      const bodyAdoc = `= Story ${item.slug}\n\nOriginal content for ${item.slug}.\n`

      writeFileSync(path.join(itemDir, 'item.yaml'), itemYaml)
      writeFileSync(path.join(itemDir, 'body.adoc'), bodyAdoc)

      if (item.mode === 'signed') {
        const sig = signArtifact({
          signer: 'ribose-com',
          keyId: '2026-01',
          privateKeyPem: primaryPair.privateKey,
          itemYaml,
          bodyAdoc,
        })
        writeFileSync(path.join(itemDir, 'signature.json'), JSON.stringify(sig, null, 2))
      } else if (item.mode === 'unverifiable') {
        const sig = signArtifact({
          signer: 'ribose-com',
          keyId: '2026-99',
          privateKeyPem: primaryPair.privateKey,
          itemYaml,
          bodyAdoc,
        })
        writeFileSync(path.join(itemDir, 'signature.json'), JSON.stringify(sig, null, 2))
      } else if (item.mode === 'tampered') {
        const sig = signArtifact({
          signer: 'ribose-com',
          keyId: '2026-01',
          privateKeyPem: primaryPair.privateKey,
          itemYaml,
          bodyAdoc,
        })
        writeFileSync(path.join(itemDir, 'signature.json'), JSON.stringify(sig, null, 2))
        // Tamper with body.adoc on disk after signing
        writeFileSync(
          path.join(itemDir, 'body.adoc'),
          `= Story ${item.slug}\n\nTampered content!\n`,
        )
      }

      fullArticles.push({
        id,
        version: 1,
        status: 'published',
        headline: `Story ${item.slug}`,
        language: 'en',
        originSite: 'ribose-com',
        canonical: `https://www.ribose.com/news/2026-12-14-ribose-com-${item.slug}`,
        path: relPath,
        published: '2026-12-14T00:00:00Z',
        subjects: [],
        topics: [],
        bodyAdoc,
        authors: [{ name: 'Ribose' }],
        media: [],
      })
    }

    writeFileSync(
      path.join(publishDir, 'index-full.json'),
      JSON.stringify({ generatedAt: '2026-12-14T00:00:00Z', articles: fullArticles }, null, 2),
    )

    const warnings: string[] = []
    const report = importVerifiedWireArticles({
      publishDir,
      onWarn: (msg) => warnings.push(msg),
    })

    // Tampered item is rejected and absent from imported articles
    expect(report.articles.map((a) => a.urn)).toEqual([
      'urn:ribose:news:2026-12-14:ribose-com:valid-story',
      'urn:ribose:news:2026-12-14:ribose-com:unsigned-story',
      'urn:ribose:news:2026-12-14:ribose-com:unverifiable-story',
    ])
    expect(report.rejected).toHaveLength(1)
    expect(report.rejected[0]).toMatchObject({
      id: 'urn:ribose:news:2026-12-14:ribose-com:tampered-story',
      status: 'tampered',
      signer: 'ribose-com',
      keyId: '2026-01',
    })
    expect(report.rejected[0].reason).toMatch(/body\.adoc/)

    // Valid item carries signed provenance
    const validArticle = report.articles.find((a) => a.urn.endsWith(':valid-story'))
    expect(validArticle?.provenance).toEqual({
      status: 'signed',
      signer: 'ribose-com',
      keyId: '2026-01',
      signedAt: '2026-12-14T00:00:00Z',
    })

    // Unsigned item carries explicit unsigned provenance (never silently signed)
    const unsignedArticle = report.articles.find((a) => a.urn.endsWith(':unsigned-story'))
    expect(unsignedArticle?.provenance).toEqual({
      status: 'unsigned',
      reason: 'no signature present',
    })

    // Unverifiable item carries explicit unverifiable provenance and is surfaced
    const unverifiableArticle = report.articles.find((a) =>
      a.urn.endsWith(':unverifiable-story'),
    )
    expect(unverifiableArticle?.provenance).toMatchObject({
      status: 'unverifiable',
      signer: 'ribose-com',
      keyId: '2026-99',
    })
    expect(report.unverifiable).toHaveLength(1)
    expect(report.unverifiable[0].id).toBe(
      'urn:ribose:news:2026-12-14:ribose-com:unverifiable-story',
    )

    expect(report.summary).toEqual({
      total: 4,
      signed: 1,
      unsigned: 1,
      unverifiable: 1,
      rejected: 1,
    })

    expect(warnings.some((w) => w.includes('REJECTED') && w.includes('tampered-story'))).toBe(
      true,
    )
    expect(
      warnings.some((w) => w.includes('UNVERIFIABLE') && w.includes('unverifiable-story')),
    ).toBe(true)
  })

  it('rejects a tampered item even when its keyId is unknown (checks digests before key lookup)', () => {
    const pair = generateEd25519Pair()
    const keys: WireKeyIndex = {
      keys: [
        {
          site: 'ribose-com',
          keyId: '2026-01',
          algorithm: 'ed25519',
          publicKeyPem: pair.publicKey,
        },
      ],
    }
    const itemYaml = 'id: urn:ribose:news:2026-12-14:ribose-com:tampered-unknown-key\n'
    const bodyAdoc = '= Original\n\nBody.\n'
    const sig = signArtifact({
      signer: 'ribose-com',
      keyId: '2026-99',
      privateKeyPem: pair.privateKey,
      itemYaml,
      bodyAdoc,
    })

    const result = verifyWireArtifact(
      { itemYaml, bodyAdoc: `${bodyAdoc}\nTampered\n`, signature: sig },
      keys,
    )
    expect(result.status).toBe('tampered')
    expect(result.reason).toContain('body.adoc digest mismatch')
  })

  it('classifies unsupported signature format as tampered (matching wire-sig/1.0 spec)', () => {
    const pair = generateEd25519Pair()
    const keys: WireKeyIndex = {
      keys: [
        {
          site: 'ribose-com',
          keyId: '2026-01',
          algorithm: 'ed25519',
          publicKeyPem: pair.publicKey,
        },
      ],
    }
    const itemYaml = 'id: urn:ribose:news:2026-12-14:ribose-com:bad-format\n'
    const bodyAdoc = '= Story\n'
    const sig = {
      ...signArtifact({
        signer: 'ribose-com',
        keyId: '2026-01',
        privateKeyPem: pair.privateKey,
        itemYaml,
        bodyAdoc,
      }),
      format: 'wire-sig/9.9',
    }

    const result = verifyWireArtifact({ itemYaml, bodyAdoc, signature: sig }, keys)
    expect(result.status).toBe('tampered')
    expect(result.reason).toContain('unsupported signature format')
  })

  it('sorts non-BMP media filenames by UTF-8 codepoint order matching Ruby', () => {
    const { mediaManifest } = computeMediaManifestDigest({
      'media/😀.svg': 'emoji',
      'media/Ａ.svg': 'fullwidth',
    })
    const expectedOrder = [
      `media/Ａ.svg\t${sha256Hex('fullwidth')}\n`,
      `media/😀.svg\t${sha256Hex('emoji')}\n`,
    ].join('')
    expect(mediaManifest).toBe(sha256Hex(expectedOrder))
  })
})

describe('wire import story lifecycle', () => {
  it('imports only the highest version of a corrected story', () => {
    const story = (version: number, headline: string, published: string) => ({
      id: 'urn:ribose:news:2026-09-02:ribose-wire-format',
      version,
      status: version === 1 ? 'published' : 'corrected',
      headline,
      language: 'en',
      originSite: 'ribose-com',
      canonical: 'https://www.ribose.com/news/ribose-wire-format/',
      path: `articles/2026-09-02-ribose-wire-format/${version}/`,
      published,
      subjects: [],
      topics: [],
      bodyAdoc: `= ${headline}\n\nBody text.\n`,
      authors: [{ name: 'Ribose' }],
      media: [],
    })
    const entries = [
      story(1, 'Original headline', '2026-08-30T18:00:00+08:00'),
      story(2, 'Corrected headline', '2026-09-02T14:00:00+08:00'),
    ]
    const byPath = new Map(entries.map((e) => [e.path, e]))
    const reader: WireReader = {
      index: () => entries,
      article: (entry) => byPath.get(entry.path)!,
    }

    const report = importVerifiedWireArticles({ reader })

    expect(report.articles).toHaveLength(1)
    expect(report.articles[0].title).toBe('Corrected headline')
    expect(report.summary.total).toBe(1)
  })
})
