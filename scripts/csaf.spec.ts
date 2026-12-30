import { mkdtempSync, cpSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  CSAF_BASE_URL,
  CSAF_PATH,
  ROLIE_FEED_URL,
  adocToText,
  buildChangesCsv,
  buildCsafBundle,
  buildCsafDirectoryIndexHtml,
  buildCsafDocument,
  buildCsafYearIndexHtml,
  buildIndexTxt,
  buildProviderMetadata,
  buildRolieFeed,
  csafDocumentPath,
  csafDocumentUrl,
  csafFilename,
  fixedProductSpec,
  parseAdvisory,
  parseAffectedProducts,
  parseCwes,
} from './csaf.mjs'
import { emitCsaf, loadAdvisories } from './emit-csaf.mjs'

const advisoriesDir = fileURLToPath(new URL('../src/content/advisories', import.meta.url))
const advisories = loadAdvisories(advisoriesDir)
const byId = (id: string) => advisories.find((a) => a.id === id)!

// Every product_id that appears anywhere in a CSAF document, minus the ones
// defined in the product tree (for the 6.1.1 mandatory test).
function definedProductIds(doc: any): string[] {
  const ids: string[] = []
  const walkBranch = (branch: any) => {
    if (branch.product?.product_id) ids.push(branch.product.product_id)
    for (const child of branch.branches ?? []) walkBranch(child)
  }
  for (const branch of doc.product_tree.branches ?? []) walkBranch(branch)
  for (const product of doc.product_tree.full_product_names ?? []) ids.push(product.product_id)
  return ids
}

function referencedProductIds(doc: any): string[] {
  const ids: string[] = []
  for (const vuln of doc.vulnerabilities ?? []) {
    for (const list of Object.values(vuln.product_status ?? {})) {
      for (const id of list as string[]) ids.push(id)
    }
    for (const remediation of vuln.remediations ?? []) {
      for (const id of remediation.product_ids ?? []) ids.push(id)
    }
  }
  return ids
}

describe('csafFilename / csafDocumentPath', () => {
  it('follows the CSAF 5.1 filename rules', () => {
    expect(csafFilename('RA-2021-05-30')).toBe('ra-2021-05-30.json')
    expect(csafFilename('Example_ID #2+A')).toBe('example_id_2+a.json')
  })

  it('places documents in a folder named after the release year', () => {
    expect(csafDocumentPath(byId('RA-2021-05-30'))).toBe('2021/ra-2021-05-30.json')
    expect(csafDocumentPath(byId('RA-2026-12-26'))).toBe('2026/ra-2026-12-26.json')
  })
})

describe('parseAffectedProducts', () => {
  it('parses the versions prior to range', () => {
    expect(parseAffectedProducts('RNP, versions prior to 0.15.1')).toEqual([
      { productName: 'RNP', kind: 'range', constraint: '<0.15.1', display: '< 0.15.1', text: 'RNP, versions prior to 0.15.1' },
    ])
  })

  it('parses a from-through range', () => {
    expect(parseAffectedProducts('RNP, from versions 0.16.1 through 0.16.2')[0]).toMatchObject({
      productName: 'RNP',
      kind: 'range',
      constraint: '>=0.16.1|<=0.16.2',
    })
  })

  it('parses a single affected version', () => {
    expect(parseAffectedProducts('RNP, version 0.18.0 ONLY')[0]).toMatchObject({
      productName: 'RNP',
      kind: 'version',
      version: '0.18.0',
    })
  })

  it('parses and-earlier ranges and tolerates parenthetical qualifiers', () => {
    expect(
      parseAffectedProducts('moxml (moxml-ruby), versions 0.6.76 and earlier (text-marker adapters, default configuration)')[0],
    ).toMatchObject({ productName: 'moxml', kind: 'range', constraint: '<=0.6.76' })
  })
})

describe('adocToText / parseCwes', () => {
  it('unwraps AsciiDoc links and inline markup', () => {
    expect(adocToText('Upgrading to https://www.rnpgp.org[RNP^] 0.15.1 fixes this issue.')).toBe(
      'Upgrading to RNP 0.15.1 fixes this issue.',
    )
    expect(adocToText('See `rnp_key_protect` and **important** text.')).toBe(
      'See rnp_key_protect and important text.',
    )
    expect(adocToText('- one\n  continued\n- two')).toBe('- one continued\n- two')
  })

  it('extracts CWE id and name pairs', () => {
    expect(parseCwes('- CWE-522 Insufficiently Protected Credentials\n- CWE-922 Insecure Storage of Sensitive Information')).toEqual([
      { id: 'CWE-522', name: 'Insufficiently Protected Credentials' },
      { id: 'CWE-922', name: 'Insecure Storage of Sensitive Information' },
    ])
  })
})

describe('parseAdvisory', () => {
  it('reads all four published advisories', () => {
    expect(advisories.map((a) => a.id)).toEqual([
      'RA-2021-05-30',
      'RA-2023-04-11',
      'RA-2025-11-20',
      'RA-2026-12-26',
    ])
    for (const advisory of advisories) {
      expect(advisory.title).toMatch(/^RA-/)
      expect(advisory.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(advisory.vulnerabilities.length).toBeGreaterThan(0)
    }
  })

  it('derives every CVE from the advisory body, not the frontmatter cve_id', () => {
    expect(byId('RA-2021-05-30').cveIds).toEqual(['CVE-2021-33589'])
    // RA-2023-04-11's frontmatter cve_id still carries CVE-2021-33589 from an
    // older advisory; the body covers CVE-2023-29479 and CVE-2023-29480.
    expect(byId('RA-2023-04-11').cveIds).toEqual(['CVE-2023-29479', 'CVE-2023-29480'])
    expect(byId('RA-2025-11-20').cveIds).toEqual(['CVE-2025-13470'])
    expect(byId('RA-2026-12-26').cveIds).toEqual([])
    expect(byId('RA-2026-12-26').ghsaIds).toEqual(['GHSA-rxc2-66gj-vrmx'])
  })

  it('extracts fixed versions and references from the advisory text', () => {
    const rnp = byId('RA-2021-05-30').vulnerabilities[0]
    expect(rnp.fixed).toEqual(fixedProductSpec('RNP', '0.15.1'))
    expect(rnp.cwes.map((c: any) => c.id)).toEqual(['CWE-522', 'CWE-922'])
    expect(rnp.references.map((r: any) => r.url)).toContain('https://www.ribose.com/cves/CVE-2021-33589.json')

    const moxml = byId('RA-2026-12-26').vulnerabilities[0]
    expect(moxml.fixed).toEqual(fixedProductSpec('moxml', '0.6.77'))
    expect(moxml.references.map((r: any) => r.url)).toContain(
      'https://github.com/moxml/moxml-ruby/releases/tag/v0.6.77',
    )
  })

  it('falls back to the advisory title for the fixed version', () => {
    const raw = `---
title: "RA-2030-01-02: Security vulnerability fixed in widget 2.4.0"
date: 2030-01-02
id: RA-2030-01-02
---
= RA-2030-01-02: Security vulnerability fixed in widget 2.4.0

[[CVE-2030-0001]]
== CVE-2030-0001

Name:: Example issue
Problem:: CWE-79 Improper Neutralization of Input During Web Page Generation ('Cross-site Scripting')
Affected vendors:: Ribose
Affected products:: Widget, versions prior to 2.4.0

=== Vulnerability details

An example.

=== Additional details

Upgrade to 2.4.0.
`
    const advisory = parseAdvisory(raw, 'ra-2030-01-02')
    const vuln = advisory.vulnerabilities[0] as any
    expect(vuln.fixed).toEqual(fixedProductSpec('widget', '2.4.0'))
    expect(vuln.affected[0].leafName).toBe('vers:generic/<2.4.0')
  })

  it('builds a schema-shaped document even when no per-ID section exists', () => {
    const raw = `---
title: "RA-2030-02-03: Security vulnerability in widget"
date: 2030-02-03
id: RA-2030-02-03
cve_id: CVE-2030-0002
excerpt: >-
  A short summary.
---
= RA-2030-02-03: Security vulnerability in widget
`
    const advisory = parseAdvisory(raw, 'ra-2030-02-03')
    expect(advisory.cveIds).toEqual(['CVE-2030-0002'])
    const doc = buildCsafDocument(advisory)
    expect(doc.vulnerabilities).toHaveLength(1)
    expect(doc.vulnerabilities[0].cve).toBe('CVE-2030-0002')
    expect(doc.vulnerabilities[0].notes.length).toBeGreaterThan(0)
    expect(doc.vulnerabilities[0].product_status.known_affected).toHaveLength(1)
    const defined = new Set(definedProductIds(doc))
    expect(defined.has(doc.vulnerabilities[0].product_status.known_affected[0])).toBe(true)
  })
})

describe('buildCsafDocument', () => {
  const docs = Object.fromEntries(advisories.map((a) => [a.id, buildCsafDocument(a)]))

  it('emits CSAF 2.0 security advisories with tracking data', () => {
    for (const advisory of advisories) {
      const doc = docs[advisory.id]
      expect(doc.document.category).toBe('csaf_security_advisory')
      expect(doc.document.csaf_version).toBe('2.0')
      expect(doc.document.lang).toBe('en')
      expect(doc.document.publisher).toMatchObject({ category: 'vendor', name: 'Ribose', namespace: 'https://www.ribose.com' })
      expect(doc.document.distribution.tlp.label).toBe('WHITE')
      expect(doc.document.tracking).toMatchObject({
        id: advisory.id,
        status: 'final',
        version: '1',
        initial_release_date: `${advisory.date}T00:00:00.000Z`,
        current_release_date: `${advisory.date}T00:00:00.000Z`,
      })
      expect(doc.document.tracking.revision_history).toHaveLength(1)
      expect(doc.document.tracking.revision_history[0].number).toBe('1')
      // The ROLIE feed / provider metadata advertise the same canonical links.
      expect(doc.document.references[0].url).toBe(
        `https://www.ribose.com/security/advisories/${advisory.slug}`,
      )
    }
  })

  it('keeps product ids consistent across product_tree and vulnerabilities', () => {
    for (const advisory of advisories) {
      const doc = docs[advisory.id]
      const defined = new Set(definedProductIds(doc))
      expect(defined.size).toBe(definedProductIds(doc).length)
      expect(doc.product_tree.branches).toBeDefined()
      const referenced = referencedProductIds(doc)
      expect(referenced.length).toBeGreaterThan(0)
      for (const id of referenced) expect(defined.has(id), `${advisory.id}: ${id}`).toBe(true)
    }
  })

  it('emits notes and product_status for every vulnerability (CSAF security advisory profile)', () => {
    for (const advisory of advisories) {
      for (const vuln of docs[advisory.id].vulnerabilities) {
        expect(vuln.notes.length).toBeGreaterThan(0)
        expect(vuln.notes.every((n: any) => n.category && n.text)).toBe(true)
        expect(vuln.product_status.known_affected.length).toBeGreaterThan(0)
        expect(vuln.product_status.fixed.length).toBeGreaterThan(0)
        expect(vuln.remediations?.[0].category).toBe('vendor_fix')
        expect(vuln.remediations?.[0].product_ids).toEqual(vuln.product_status.fixed)
      }
    }
  })

  it('does not invent CVSS scores or dates absent from the advisory', () => {
    for (const advisory of advisories) {
      const json = JSON.stringify(docs[advisory.id])
      expect(json).not.toContain('"scores"')
      expect(json).not.toContain('cvss')
    }
  })

  it('maps each advisory to its CVEs / GHSA and product versions', () => {
    const r2021 = docs['RA-2021-05-30']
    expect(r2021.vulnerabilities).toHaveLength(1)
    expect(r2021.vulnerabilities[0].cve).toBe('CVE-2021-33589')
    expect(r2021.vulnerabilities[0].cwe).toEqual({
      id: 'CWE-522',
      name: 'Insufficiently Protected Credentials',
    })
    expect(r2021.product_tree.branches[0].name).toBe('Ribose')
    const rnpLeaves = r2021.product_tree.branches[0].branches[0].branches
    expect(rnpLeaves.map((b: any) => [b.category, b.name, b.product.name])).toEqual([
      ['product_version_range', 'vers:generic/<0.15.1', 'RNP < 0.15.1'],
      ['product_version', '0.15.1', 'RNP 0.15.1'],
    ])

    const r2023 = docs['RA-2023-04-11']
    expect(r2023.vulnerabilities.map((v: any) => v.cve)).toEqual(['CVE-2023-29479', 'CVE-2023-29480'])
    expect(r2023.product_tree.branches[0].branches[0].branches.map((b: any) => b.name)).toEqual([
      'vers:generic/>=0.16.1|<=0.16.2',
      '0.16.3',
    ])

    const r2025 = docs['RA-2025-11-20']
    expect(r2025.product_tree.branches[0].branches[0].branches.map((b: any) => [b.category, b.name])).toEqual([
      ['product_version', '0.18.0'],
      ['product_version', '0.18.1'],
    ])

    const r2026 = docs['RA-2026-12-26']
    expect(r2026.vulnerabilities[0].cve).toBeUndefined()
    expect(r2026.vulnerabilities[0].ids).toEqual([
      { system_name: 'GitHub Security Advisory', text: 'GHSA-rxc2-66gj-vrmx' },
    ])
    expect(r2026.product_tree.branches[0].branches[0].name).toBe('moxml')
    expect(r2026.product_tree.branches[0].branches[0].branches.map((b: any) => b.name)).toEqual([
      'vers:generic/<=0.6.76',
      '0.6.77',
    ])
  })

  it('uses valid vers ranges and CSAF-safe version branch names', () => {
    for (const advisory of advisories) {
      const walk = (branch: any) => {
        if (branch.category === 'product_version_range') {
          expect(branch.name).toMatch(/^vers:[a-z.\-+][a-z0-9.\-+]*\/.+/)
        }
        if (branch.category === 'product_version') {
          expect(branch.name).not.toMatch(/^(v|V)\d/)
          expect(branch.name.toLowerCase()).not.toMatch(/[<>]|after|before|prior|earlier|versions/)
        }
        for (const child of branch.branches ?? []) walk(child)
      }
      for (const branch of docs[advisory.id].product_tree.branches) walk(branch)
    }
  })

  it('quotes the advisory reference lists in vulnerability references', () => {
    const refs2025 = docs['RA-2025-11-20'].vulnerabilities[0].references.map((r: any) => r.url)
    expect(refs2025).toEqual(
      expect.arrayContaining([
        'https://access.redhat.com/security/cve/cve-2025-13402',
        'https://bugzilla.redhat.com/show_bug.cgi?id=2415863',
        'https://github.com/rnpgp/rnp/releases/tag/v0.18.1',
      ]),
    )
    const refs2026 = docs['RA-2026-12-26'].vulnerabilities[0].references.map((r: any) => r.url)
    expect(refs2026).toContain('https://github.com/moxml/moxml-ruby/releases/tag/v0.6.77')
  })
})

describe('distribution artifacts', () => {
  it('builds CSAF 2.0 provider metadata', () => {
    const meta = buildProviderMetadata(advisories)
    expect(meta.canonical_url).toBe(`${CSAF_BASE_URL}/provider-metadata.json`)
    expect(meta.metadata_version).toBe('2.0')
    expect(meta.role).toBe('csaf_provider')
    expect(meta.list_on_CSAF_aggregators).toBe(true)
    expect(meta.mirror_on_CSAF_aggregators).toBe(true)
    expect(meta.last_updated).toBe('2026-12-26T00:00:00.000Z')
    expect(meta.publisher).toMatchObject({ category: 'vendor', name: 'Ribose', namespace: 'https://www.ribose.com' })
    expect(meta.distributions[0].directory_url).toBe(`${CSAF_BASE_URL}/`)
    expect(meta.distributions[1].rolie.feeds[0].url).toBe(ROLIE_FEED_URL)
    expect(meta.distributions[1].rolie.feeds[0].tlp_label).toBe('WHITE')
  })

  it('builds a ROLIE feed listing every CSAF document', () => {
    const feed = buildRolieFeed(advisories).feed
    expect(feed.entry).toHaveLength(advisories.length)
    expect(feed.updated).toBe('2026-12-26T00:00:00.000Z')
    for (const advisory of advisories) {
      const entry = feed.entry.find((e: any) => e.id === advisory.id)
      expect(entry).toBeDefined()
      const url = csafDocumentUrl(advisory)
      expect(url).toBe(`${CSAF_BASE_URL}/${csafDocumentPath(advisory)}`)
      expect(entry.link).toEqual([{ rel: 'self', href: url }])
      expect(entry.content).toEqual({ type: 'application/json', src: url })
      expect(entry.format).toEqual({
        schema: 'https://docs.oasis-open.org/csaf/csaf/v2.0/csaf_json_schema.json',
        version: '2.0',
      })
    }
  })

  it('builds index.txt and changes.csv newest first', () => {
    expect(buildIndexTxt(advisories)).toBe(
      '2026/ra-2026-12-26.json\n2025/ra-2025-11-20.json\n2023/ra-2023-04-11.json\n2021/ra-2021-05-30.json\n',
    )
    expect(buildChangesCsv(advisories)).toBe(
      '"2026/ra-2026-12-26.json","2026-12-26T00:00:00.000Z"\n' +
        '"2025/ra-2025-11-20.json","2025-11-20T00:00:00.000Z"\n' +
        '"2023/ra-2023-04-11.json","2023-04-11T00:00:00.000Z"\n' +
        '"2021/ra-2021-05-30.json","2021-05-30T00:00:00.000Z"\n',
    )
  })

  it('builds directory listing pages for manual navigation', () => {
    const index = buildCsafDirectoryIndexHtml(advisories)
    expect(index).toContain(`${CSAF_PATH}/provider-metadata.json`)
    expect(index).toContain(`${CSAF_PATH}/2026/`)
    const year = buildCsafYearIndexHtml('2026', advisories)
    expect(year).toContain(`${CSAF_PATH}/2026/ra-2026-12-26.json`)
    expect(year).not.toContain('ra-2021-05-30.json')
  })
})

describe('emitCsaf', () => {
  it('writes the full CSAF tree into dist/.well-known/csaf', () => {
    const root = mkdtempSync(join(tmpdir(), 'ribose-csaf-'))
    try {
      cpSync(advisoriesDir, join(root, 'src', 'content', 'advisories'), { recursive: true })
      const written = emitCsaf({ root })
      const out = join(root, 'dist', '.well-known', 'csaf')
      for (const rel of [
        'provider-metadata.json',
        'feed-tlp-white.json',
        'index.txt',
        'changes.csv',
        'index.html',
        '2021/ra-2021-05-30.json',
        '2023/ra-2023-04-11.json',
        '2025/ra-2025-11-20.json',
        '2026/ra-2026-12-26.json',
      ]) {
        expect(existsSync(join(out, rel)), rel).toBe(true)
        expect(written, rel).toContain(rel)
      }
      const meta = JSON.parse(readFileSync(join(out, 'provider-metadata.json'), 'utf8'))
      expect(meta.role).toBe('csaf_provider')
      const doc = JSON.parse(readFileSync(join(out, '2026/ra-2026-12-26.json'), 'utf8'))
      expect(doc.document.csaf_version).toBe('2.0')
      const bundle = buildCsafBundle(advisories)
      expect(bundle.documents).toHaveLength(advisories.length)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
