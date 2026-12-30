// CSAF 2.0 (OASIS Common Security Advisory Framework) builder for Ribose
// security advisories (issue #267).
//
// Pure helpers only: no filesystem or network access. The post-build CLI
// (scripts/emit-csaf.mjs) reads src/content/advisories/*.adoc and writes the
// output tree into dist/.well-known/csaf/.
//
// Every fact in a CSAF document comes from the advisory AsciiDoc itself —
// versions, fixed versions, CWE ids, references and remediation text. CVSS
// scores are deliberately omitted because the advisories do not state any.
//
// References: CSAF 2.0 OS — document schema csaf_json_schema.json, provider
// metadata schema provider_json_schema.json, and section 7.1 (distribution
// requirements: year folders, index.txt, changes.csv, ROLIE feed).

import { parse as parseYaml } from 'yaml'

export const SITE_ORIGIN = 'https://www.ribose.com'
export const CSAF_PATH = '/.well-known/csaf'
export const CSAF_BASE_URL = `${SITE_ORIGIN}${CSAF_PATH}`
export const CSAF_SCHEMA_URL = 'https://docs.oasis-open.org/csaf/csaf/v2.0/csaf_json_schema.json'
export const ROLIE_FEED_FILE = 'feed-tlp-white.json'
export const ROLIE_FEED_URL = `${CSAF_BASE_URL}/${ROLIE_FEED_FILE}`
export const CSAF_DOCUMENT_CATEGORY = 'csaf_security_advisory'

export const PUBLISHER = {
  category: 'vendor',
  name: 'Ribose',
  namespace: SITE_ORIGIN,
  contact_details: 'security.reports@ribose.com',
}

const FM_RE = /^---\r?\n(?:([\s\S]*?)\r?\n)?---\r?\n?/
const ADVISORY_ID_RE = /^(CVE-[0-9]{4}-[0-9]{4,}|GHSA-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{4})$/i
const CVE_JSON_LINK_RE = /link:\/cves\/(CVE-[0-9]{4}-[0-9]{4,})\.json\[/

// ---------------------------------------------------------------------------
// AsciiDoc helpers (house advisory grammar only — see ribose-advisory skill)
// ---------------------------------------------------------------------------

export function splitFrontmatter(raw) {
  const match = String(raw).match(FM_RE)
  return {
    frontmatter: match ? (parseYaml(match[1] ?? '') ?? {}) : {},
    body: match ? String(raw).slice(match[0].length) : String(raw),
  }
}

const dateOnly = (value) => {
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  const match = String(value ?? '').match(/^\d{4}-\d{2}-\d{2}/)
  return match ? match[0] : ''
}

const isoDate = (date) => `${date}T00:00:00.000Z`

const cleanLabel = (label) => String(label ?? '').replace(/\^\s*$/, '').trim()

const absoluteUrl = (url) => (url.startsWith('/') ? `${SITE_ORIGIN}${url}` : url)

// Turn the limited AsciiDoc used inside advisories into plain text for CSAF
// notes/remediations: unwrap links to their labels, drop inline markup, keep
// bullet lists and source blocks readable, join wrapped lines into paragraphs.
export function adocToText(input) {
  if (!input) return ''
  const rawLines = String(input).replace(/\r\n?/g, '\n').split('\n')
  const blocks = []
  let para = []
  let list = []
  let listing = null

  const flushPara = () => {
    if (!para.length) return
    blocks.push(para.join(' ').replace(/\s+/g, ' ').trim())
    para = []
  }
  const flushList = () => {
    if (!list.length) return
    blocks.push(list.join('\n').trim())
    list = []
  }

  for (const line of rawLines) {
    const trimmed = line.trim()
    if (/^-{4,}$/.test(trimmed)) {
      if (listing) {
        blocks.push(listing.join('\n').trimEnd())
        listing = null
      } else {
        flushPara()
        flushList()
        listing = []
      }
      continue
    }
    if (listing) {
      listing.push(line.trimEnd())
      continue
    }
    if (/^\[source[^\]]*\]\s*$/i.test(trimmed)) continue
    if (trimmed === '') {
      flushPara()
      flushList()
      continue
    }
    if (/^[*\-]\s+/.test(trimmed)) {
      flushPara()
      list.push('- ' + convertInline(trimmed.replace(/^[*\-]\s+/, '')))
      continue
    }
    if (list.length) {
      if (/^\s+/.test(line)) {
        list[list.length - 1] += ' ' + convertInline(trimmed)
        continue
      }
      flushList()
    }
    para.push(convertInline(trimmed))
  }
  flushPara()
  flushList()
  if (listing) blocks.push(listing.join('\n').trimEnd())

  return blocks
    .filter(Boolean)
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function convertInline(text) {
  let out = String(text)
  // AsciiDoc cross references: <<CVE-2021-33589>>
  out = out.replace(/<<([^>]+)>>/g, '$1')
  // link:/path[Label^] and link:https://...[Label]
  out = out.replace(/link:([^\s[\]]+)\[([^\]]*)\](?:\^)?/g, (_m, target, label) => cleanLabel(label) || target)
  // https://url[Label^]
  out = out.replace(/(https?:\/\/[^\s[\]<>]+)\[([^\]]*)\](?:\^)?/g, (_m, url, label) => cleanLabel(label) || url)
  // Monospace and bold
  out = out.replace(/`([^`]+)`/g, '$1')
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '$1')
  out = out.replace(/(^|[^\w*])\*([^*\n]+)\*(?=[^\w*]|$)/g, '$1$2')
  return out.replace(/\s+/g, ' ').trim()
}

function extractBulletItems(raw) {
  const items = []
  for (const line of String(raw ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    if (/^[*\-]\s+/.test(trimmed)) items.push(trimmed.replace(/^[*\-]\s+/, ''))
    else if (items.length && /^\s+/.test(line)) items[items.length - 1] += ' ' + trimmed
  }
  return items
}

export function parseLinkValue(raw) {
  const text = String(raw ?? '').trim()
  let match = text.match(/^link:([^\s[\]]+)\[([^\]]*)\](?:\^)?$/)
  if (match) {
    const url = absoluteUrl(match[1])
    return { url, label: cleanLabel(match[2]) || url }
  }
  match = text.match(/^(https?:\/\/[^\s[\]<>]+)\[([^\]]*)\](?:\^)?$/)
  if (match) return { url: match[1], label: cleanLabel(match[2]) || match[1] }
  match = text.match(/^(https?:\/\/[^\s[\]<>]+)\s*$/)
  if (match) return { url: match[1], label: match[1] }
  return null
}

export function parseCwes(text) {
  const cwes = []
  for (const match of String(text ?? '').matchAll(/CWE-([1-9][0-9]{0,5})\b[:\s-]*([^\n;]*)/g)) {
    const id = `CWE-${match[1]}`
    const name = String(match[2] ?? '').replace(/^[-:.\s]+/, '').trim()
    if (!name) continue
    if (!cwes.some((c) => c.id === id)) cwes.push({ id, name })
  }
  return cwes
}

// "RNP, versions prior to 0.15.1" / "RNP, from versions 0.16.1 through 0.16.2" /
// "RNP, version 0.18.0 ONLY" / "moxml (moxml-ruby), versions 0.6.76 and earlier (…)"
export function parseAffectedProducts(text) {
  const full = String(text ?? '').trim()
  if (!full) return []
  return full.split(/\s*;\s*/).filter(Boolean).map(parseOneAffectedProduct)
}

function parseOneAffectedProduct(part) {
  const comma = part.indexOf(',')
  const label = (comma === -1 ? part : part.slice(0, comma)).trim()
  const rest = comma === -1 ? '' : part.slice(comma + 1).trim()
  const productName = label.replace(/\s*\([^)]*\)\s*$/, '').trim() || label
  let match
  if ((match = rest.match(/^versions?\s+prior to\s+([0-9][\w.+-]*)/i))) {
    return {
      productName,
      kind: 'range',
      constraint: `<${match[1]}`,
      display: `< ${match[1]}`,
      text: part,
    }
  }
  if ((match = rest.match(/^from\s+versions?\s+([0-9][\w.+-]*)\s+through\s+([0-9][\w.+-]*)/i))) {
    return {
      productName,
      kind: 'range',
      constraint: `>=${match[1]}|<=${match[2]}`,
      display: `>= ${match[1]}, <= ${match[2]}`,
      text: part,
    }
  }
  if ((match = rest.match(/^version\s+([0-9][\w.+-]*)\s+ONLY\b/i))) {
    return { productName, kind: 'version', version: match[1], display: match[1], text: part }
  }
  if ((match = rest.match(/^versions?\s+([0-9][\w.+-]*)\s+and earlier\b/i))) {
    return {
      productName,
      kind: 'range',
      constraint: `<=${match[1]}`,
      display: `<= ${match[1]}`,
      text: part,
    }
  }
  return { productName, kind: 'raw', text: part }
}

export function productSpec(parsed) {
  if (parsed.kind === 'version') {
    return {
      productName: parsed.productName,
      leafCategory: 'product_version',
      leafName: parsed.version,
      fullName: `${parsed.productName} ${parsed.display}`,
    }
  }
  if (parsed.kind === 'range') {
    return {
      productName: parsed.productName,
      leafCategory: 'product_version_range',
      leafName: `vers:generic/${parsed.constraint}`,
      fullName: `${parsed.productName} ${parsed.display}`,
    }
  }
  return {
    productName: parsed.productName,
    leafCategory: 'product_name',
    leafName: parsed.productName,
    fullName: parsed.text,
    inlineProduct: true,
  }
}

export function fixedProductSpec(productName, version) {
  return {
    productName,
    leafCategory: 'product_version',
    leafName: version,
    fullName: `${productName} ${version}`,
  }
}

// ---------------------------------------------------------------------------
// Advisory parsing
// ---------------------------------------------------------------------------

export function parseAdvisory(raw, fallbackSlug = 'advisory') {
  const { frontmatter: fm, body } = splitFrontmatter(raw)
  const slug = String(fallbackSlug)
  const id = String(fm.id ?? slug)
  const title = String(fm.title ?? id).trim()
  const date = dateOnly(fm.date)
  const excerpt = fm.excerpt ? String(fm.excerpt).replace(/\s+/g, ' ').trim() : undefined

  const topSections = splitTopSections(body)
  const vulnerabilities = []
  let vendor
  for (const section of topSections) {
    if (!ADVISORY_ID_RE.test(section.name)) continue
    const vuln = parseVulnerabilitySection(section, title)
    if (!vendor && vuln.affectedVendors) vendor = vuln.affectedVendors
    vulnerabilities.push(vuln)
  }
  if (!vulnerabilities.length) {
    // An advisory without a per-ID section still yields a valid CSAF
    // document: one vulnerability carrying the frontmatter cve_id (if any),
    // the title and the excerpt.
    const cveId = typeof fm.cve_id === 'string' && fm.cve_id ? fm.cve_id : undefined
    vulnerabilities.push({
      id: cveId ?? id,
      kind: cveId ? 'cve' : 'other',
      name: title.replace(/^[^:]+:\s*/, ''),
      link: null,
      cwes: [],
      cweText: '',
      impact: '',
      affectedVendors: '',
      affectedProductsText: '',
      affected: [],
      fixed: parseFixedProduct('', title),
      description: excerpt ?? '',
      additionalDetails: '',
      references: [],
    })
  }

  const cveIds = vulnerabilities.filter((v) => v.kind === 'cve').map((v) => v.id)
  const ghsaIds = vulnerabilities.filter((v) => v.kind === 'ghsa').map((v) => v.id)

  return {
    slug,
    id,
    title,
    date,
    excerpt,
    vendor: vendor || 'Ribose',
    cveIds,
    ghsaIds,
    vulnerabilities,
  }
}

function splitTopSections(body) {
  const sections = []
  for (const line of String(body).replace(/\r\n?/g, '\n').split('\n')) {
    const heading = line.match(/^==\s+(.+?)\s*$/)
    if (heading) {
      sections.push({ name: heading[1].trim(), lines: [] })
      continue
    }
    if (sections.length) sections[sections.length - 1].lines.push(line)
  }
  return sections
}

function parseVulnerabilitySection(section, advisoryTitle) {
  const id = section.name
  const kind = id.toUpperCase().startsWith('CVE-') ? 'cve' : id.toUpperCase().startsWith('GHSA-') ? 'ghsa' : 'other'

  const subsectionLines = {}
  const metaLines = []
  let subsection = null
  for (const line of section.lines) {
    const heading = line.match(/^={3,}\s+(.+?)\s*$/)
    if (heading) {
      subsection = heading[1].trim()
      subsectionLines[subsection] = []
      continue
    }
    if (subsection) subsectionLines[subsection].push(line)
    else metaLines.push(line)
  }

  const fields = parseDefinitionFields(metaLines)
  const preambleText = metaLines.join('\n')
  const cveJsonMatch = preambleText.match(CVE_JSON_LINK_RE)
  const cveJsonUrl = cveJsonMatch ? `${SITE_ORIGIN}/cves/${cveJsonMatch[1]}.json` : null

  const name = adocToText(fields.Name ?? '')
  const link = parseLinkValue(fields.Link ?? '')
  const problemText = adocToText(fields.Problem ?? '')
  const cwes = parseCwes(problemText)
  const impact = adocToText(fields.Impact ?? '')
  const affectedVendors = adocToText(fields['Affected vendors'] ?? '')
  const affectedProductsText = adocToText(fields['Affected products'] ?? '')

  const abstract = adocToText((subsectionLines.Abstract ?? []).join('\n'))
  const details = adocToText((subsectionLines['Vulnerability details'] ?? []).join('\n'))
  const description = [abstract, details].filter(Boolean).join('\n\n')
  const additionalDetails = adocToText((subsectionLines['Additional details'] ?? []).join('\n'))

  const references = []
  const pushRef = (ref) => {
    if (ref && ref.url && !references.some((r) => r.url === ref.url)) references.push(ref)
  }
  if (link) {
    pushRef({ summary: link.label && link.label !== link.url ? link.label : `${id} record`, url: link.url })
  }
  if (cveJsonUrl) pushRef({ summary: 'CVE JSON 5.0 record', url: cveJsonUrl })
  for (const ref of parseReferenceList((subsectionLines.References ?? []).join('\n'))) pushRef(ref)

  const affected = parseAffectedProducts(affectedProductsText).map(productSpec)
  const fixed = parseFixedProduct(additionalDetails, advisoryTitle)

  return {
    id,
    kind,
    name,
    link,
    cwes,
    cweText: problemText,
    impact,
    affectedVendors,
    affectedProductsText,
    affected,
    fixed,
    description,
    additionalDetails,
    references,
  }
}

function parseDefinitionFields(lines) {
  const fields = {}
  let current = null
  for (const line of lines) {
    if (/^\s*$/.test(line)) {
      current = null
      continue
    }
    const match = line.match(/^([A-Z][A-Za-z ]*)::\s*(.*)$/)
    if (match) {
      current = match[1].trim()
      fields[current] = match[2] ?? ''
      continue
    }
    if (current) fields[current] += '\n' + line
  }
  return fields
}

function parseReferenceList(raw) {
  const refs = []
  for (const item of extractBulletItems(raw)) {
    const urlMatch = item.match(/https?:\/\/[^\s[\]<>]+/)
    if (!urlMatch) continue
    const url = urlMatch[0]
    let summary = ''
    const bold = item.match(/\*\*([^*]+?)\*\*/)
    if (bold) summary = bold[1].replace(/:\s*$/, '').trim()
    if (!summary) {
      const labelled = item.match(/https?:\/\/[^\s[\]<>]+\[([^\]]*)\]/)
      if (labelled) summary = cleanLabel(labelled[1])
    }
    if (!summary) summary = url
    refs.push({ summary, url })
  }
  return refs
}

function parseFixedProduct(additionalDetails, advisoryTitle) {
  let match = String(additionalDetails ?? '').match(
    /Upgrading to\s+(.+?)\s+([0-9][\w.+-]*)\s+fixes this issue/i,
  )
  if (!match) {
    const titleWithoutId = String(advisoryTitle ?? '').replace(/^[^:]+:\s*/, '')
    match = titleWithoutId.match(/fixed in\s+(.+?)\s+([0-9][\w.+-]*)\s*$/i)
  }
  if (!match) return null
  const productName = match[1].replace(/\s*\([^)]*\)\s*$/, '').trim() || match[1].trim()
  return fixedProductSpec(productName, match[2])
}

// ---------------------------------------------------------------------------
// CSAF document construction
// ---------------------------------------------------------------------------

export function csafFilename(trackingId) {
  const base = String(trackingId)
    .toLowerCase()
    .replace(/[^+\-a-z0-9]+/g, '_')
  return `${base}.json`
}

export function csafDocumentPath(advisory) {
  const year = String(advisory.date ?? '').slice(0, 4)
  return `${year}/${csafFilename(advisory.id)}`
}

export const csafDocumentUrl = (advisory) => `${CSAF_BASE_URL}/${csafDocumentPath(advisory)}`

export const advisoryPageUrl = (advisory) => `${SITE_ORIGIN}/security/advisories/${advisory.slug}`

export function buildCsafDocument(advisory) {
  const released = isoDate(advisory.date)

  const registry = new Map()
  const registerProduct = (spec, vendorName = advisory.vendor) => {
    const key = JSON.stringify([spec.productName, spec.leafCategory, spec.leafName])
    if (!registry.has(key)) {
      registry.set(key, {
        ...spec,
        vendor: vendorName,
        productId: `CSAFPID-${String(registry.size + 1).padStart(4, '0')}`,
      })
    }
    return registry.get(key)
  }

  const vulnerabilities = []
  for (const vuln of advisory.vulnerabilities) {
    const affectedSpecs = vuln.affected.length
      ? vuln.affected
      : [productSpec({ productName: advisory.id, kind: 'raw', text: advisory.title })]
    const affectedIds = affectedSpecs.map((spec) => registerProduct(spec).productId)
    const fixedIds = vuln.fixed ? [registerProduct(vuln.fixed).productId] : []

    const notes = []
    if (vuln.name) notes.push({ category: 'summary', title: 'Summary', text: vuln.name })
    if (vuln.description) {
      notes.push({ category: 'description', title: 'Vulnerability details', text: vuln.description })
    }
    if (vuln.additionalDetails) {
      notes.push({ category: 'details', title: 'Additional details', text: vuln.additionalDetails })
    }
    if (vuln.impact) notes.push({ category: 'details', title: 'Impact', text: vuln.impact })
    if (vuln.cwes.length > 1) {
      notes.push({
        category: 'details',
        title: 'Weaknesses',
        text: vuln.cwes.map((c) => `${c.id} ${c.name}`).join('; '),
      })
    }
    if (vuln.affectedProductsText) {
      notes.push({ category: 'general', title: 'Affected products', text: vuln.affectedProductsText })
    }
    if (!notes.length) notes.push({ category: 'general', text: advisory.title })

    const item = { title: vuln.name || vuln.id }
    if (vuln.kind === 'cve') {
      item.cve = vuln.id
    } else {
      item.ids = [
        {
          system_name: vuln.kind === 'ghsa' ? 'GitHub Security Advisory' : 'Advisory ID',
          text: vuln.id,
        },
      ]
    }
    if (vuln.cwes.length) item.cwe = { id: vuln.cwes[0].id, name: vuln.cwes[0].name }
    item.notes = notes
    item.product_status = {
      known_affected: affectedIds,
      ...(fixedIds.length ? { fixed: fixedIds } : {}),
    }
    if (vuln.references.length) item.references = vuln.references
    if (vuln.fixed && fixedIds.length && vuln.additionalDetails) {
      item.remediations = [
        {
          category: 'vendor_fix',
          details: vuln.additionalDetails,
          product_ids: fixedIds,
        },
      ]
    }
    vulnerabilities.push(item)
  }

  return {
    document: {
      category: CSAF_DOCUMENT_CATEGORY,
      csaf_version: '2.0',
      lang: 'en',
      title: advisory.title,
      publisher: PUBLISHER,
      distribution: { tlp: { label: 'WHITE' } },
      tracking: {
        id: advisory.id,
        initial_release_date: released,
        current_release_date: released,
        status: 'final',
        version: '1',
        revision_history: [{ date: released, number: '1', summary: 'Initial version.' }],
      },
      references: documentReferences(advisory),
      ...(advisory.excerpt
        ? { notes: [{ category: 'summary', title: 'Summary', text: advisory.excerpt }] }
        : {}),
    },
    product_tree: buildProductTree(registry, advisory),
    vulnerabilities,
  }
}

function productTreeBranches(registry, advisory) {
  const grouped = new Map()
  const inline = []
  for (const entry of registry.values()) {
    if (entry.inlineProduct) {
      inline.push(entry)
      continue
    }
    if (!grouped.has(entry.productName)) grouped.set(entry.productName, [])
    grouped.get(entry.productName).push(entry)
  }
  const productBranches = []
  for (const [productName, entries] of grouped) {
    productBranches.push({
      category: 'product_name',
      name: productName,
      branches: entries.map((entry) => ({
        category: entry.leafCategory,
        name: entry.leafName,
        product: { name: entry.fullName, product_id: entry.productId },
      })),
    })
  }
  for (const entry of inline) {
    productBranches.push({
      category: 'product_name',
      name: entry.productName,
      product: { name: entry.fullName, product_id: entry.productId },
    })
  }
  if (!productBranches.length) return null
  return [
    {
      category: 'vendor',
      name: advisory.vendor || 'Ribose',
      branches: productBranches,
    },
  ]
}

function buildProductTree(registry, advisory) {
  const branches = productTreeBranches(registry, advisory)
  if (branches) return { branches }
  // CSAF 2.0 requires product_tree for csaf_security_advisory; keep the
  // document schema-valid even if an advisory names no product.
  return {
    full_product_names: [{ name: advisory.title, product_id: 'CSAFPID-0001' }],
  }
}

function documentReferences(advisory) {
  const refs = [
    {
      category: 'self',
      summary: `Ribose advisory ${advisory.id}`,
      url: advisoryPageUrl(advisory),
    },
  ]
  for (const cve of advisory.cveIds) {
    refs.push({
      category: 'external',
      summary: `${cve} JSON 5.0 record`,
      url: `${SITE_ORIGIN}/cves/${cve}.json`,
    })
  }
  return refs
}

// ---------------------------------------------------------------------------
// Distribution artifacts: provider metadata, ROLIE feed, index.txt, changes.csv
// ---------------------------------------------------------------------------

const byDateDesc = (advisories) =>
  [...advisories].sort((a, b) => {
    const byDate = String(b.date).localeCompare(String(a.date))
    return byDate !== 0 ? byDate : String(a.id).localeCompare(String(b.id))
  })

export function latestReleaseDate(advisories) {
  const dates = advisories.map((a) => a.date).filter(Boolean).sort()
  return dates.length ? isoDate(dates[dates.length - 1]) : new Date().toISOString()
}

export function buildProviderMetadata(advisories) {
  return {
    canonical_url: `${CSAF_BASE_URL}/provider-metadata.json`,
    distributions: [
      { directory_url: `${CSAF_BASE_URL}/` },
      {
        rolie: {
          feeds: [
            {
              summary: 'All TLP:WHITE advisories of Ribose.',
              tlp_label: 'WHITE',
              url: ROLIE_FEED_URL,
            },
          ],
        },
      },
    ],
    last_updated: latestReleaseDate(advisories),
    list_on_CSAF_aggregators: true,
    metadata_version: '2.0',
    mirror_on_CSAF_aggregators: true,
    publisher: PUBLISHER,
    // The CSAF documents are not OpenPGP-signed, so the role is
    // csaf_provider (csaf_trusted_provider additionally requires signatures).
    role: 'csaf_provider',
  }
}

export function buildRolieFeed(advisories) {
  return {
    feed: {
      id: 'ribose-csaf-feed-tlp-white',
      title: 'Ribose CSAF advisories (TLP:WHITE)',
      link: [{ rel: 'self', href: ROLIE_FEED_URL }],
      category: [{ scheme: 'urn:ietf:params:rolie:category:information-type', term: 'csaf' }],
      updated: latestReleaseDate(advisories),
      entry: byDateDesc(advisories).map((advisory) => {
        const url = csafDocumentUrl(advisory)
        const published = isoDate(advisory.date)
        return {
          id: advisory.id,
          title: advisory.title,
          link: [{ rel: 'self', href: url }],
          published,
          updated: published,
          summary: { content: advisory.excerpt || advisory.title },
          content: { type: 'application/json', src: url },
          format: { schema: CSAF_SCHEMA_URL, version: '2.0' },
        }
      }),
    },
  }
}

export function buildIndexTxt(advisories) {
  const lines = byDateDesc(advisories).map(csafDocumentPath)
  return lines.length ? lines.join('\n') + '\n' : ''
}

export function buildChangesCsv(advisories) {
  const rows = byDateDesc(advisories).map(
    (advisory) => `"${csafDocumentPath(advisory)}","${isoDate(advisory.date)}"`,
  )
  return rows.length ? rows.join('\n') + '\n' : ''
}

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

// Cloudflare Pages has no autoindex; static directory pages keep CSAF 2.0
// requirement 14 (directory listings for manual navigation) satisfied.
export function buildCsafDirectoryIndexHtml(advisories) {
  const years = [...new Set(byDateDesc(advisories).map((a) => String(a.date).slice(0, 4)))]
  const items = [
    `<li><a href="${CSAF_PATH}/provider-metadata.json">provider-metadata.json</a></li>`,
    `<li><a href="${CSAF_PATH}/${ROLIE_FEED_FILE}">${ROLIE_FEED_FILE}</a></li>`,
    `<li><a href="${CSAF_PATH}/index.txt">index.txt</a></li>`,
    `<li><a href="${CSAF_PATH}/changes.csv">changes.csv</a></li>`,
  ].join('\n')
  const yearItems = years
    .map((year) => `<li><a href="${CSAF_PATH}/${year}/">${year}/</a></li>`)
    .join('\n')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>CSAF advisories — Ribose</title>
</head>
<body data-pagefind-ignore>
<h1>CSAF 2.0 advisories — Ribose</h1>
<p>Machine-readable security advisories published by Ribose.</p>
<ul>
${items}
</ul>
<h2>Years</h2>
<ul>
${yearItems}
</ul>
</body>
</html>
`
}

export function buildCsafYearIndexHtml(year, advisories) {
  const rows = byDateDesc(advisories)
    .filter((a) => String(a.date).slice(0, 4) === String(year))
    .map((a) => {
      const path = csafDocumentPath(a)
      return `<li><a href="${CSAF_PATH}/${escapeHtml(path)}">${escapeHtml(path)}</a> — ${escapeHtml(a.title)}</li>`
    })
    .join('\n')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>CSAF advisories ${escapeHtml(year)} — Ribose</title>
</head>
<body data-pagefind-ignore>
<h1>CSAF 2.0 advisories — ${escapeHtml(year)}</h1>
<p><a href="${CSAF_PATH}/">CSAF index</a></p>
<ul>
${rows}
</ul>
</body>
</html>
`
}

export function buildCsafBundle(advisories) {
  const sorted = byDateDesc(advisories)
  const documents = advisories.map((advisory) => ({
    path: csafDocumentPath(advisory),
    advisory,
    document: buildCsafDocument(advisory),
  }))
  const years = [...new Set(sorted.map((a) => String(a.date).slice(0, 4)))]
  return {
    documents,
    providerMetadata: buildProviderMetadata(advisories),
    rolieFeed: buildRolieFeed(advisories),
    indexTxt: buildIndexTxt(advisories),
    changesCsv: buildChangesCsv(advisories),
    directoryIndexHtml: buildCsafDirectoryIndexHtml(advisories),
    yearIndexHtml: Object.fromEntries(
      years.map((year) => [year, buildCsafYearIndexHtml(year, advisories)]),
    ),
  }
}
