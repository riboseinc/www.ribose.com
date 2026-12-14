import { execFile } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterAll, describe, expect, it } from 'vitest'
import {
  buildIssuePayload,
  formatMarkdownReport,
  loadAuditSites,
  normalizeAuditSite,
  parseCheckerResult,
  selectAuditSites,
  summarizeAudit,
} from './conformance-audit.mjs'

const execFileAsync = promisify(execFile)

describe('normalizeAuditSite', () => {
  it('normalizes entries with site.url and optional repo', () => {
    expect(
      normalizeAuditSite({
        id: 'ribose-com',
        name: 'Ribose',
        url: 'https://www.ribose.com/',
        repo: 'riboseinc/www.ribose.com',
      }),
    ).toEqual({
      id: 'ribose-com',
      name: 'Ribose',
      url: 'https://www.ribose.com',
      repo: 'riboseinc/www.ribose.com',
    })
  })

  it('derives url from site.newsml origin when site.url is absent', () => {
    expect(
      normalizeAuditSite({
        id: 'metanorma-org',
        name: 'Metanorma',
        newsml: 'https://www.metanorma.org/news-data/newsml.xml',
      }),
    ).toEqual({
      id: 'metanorma-org',
      name: 'Metanorma',
      url: 'https://www.metanorma.org',
    })
  })

  it('skips entries without a valid http/https URL or id', () => {
    expect(normalizeAuditSite(null)).toBeNull()
    expect(normalizeAuditSite({ id: '', url: 'https://example.com' })).toBeNull()
    expect(normalizeAuditSite({ id: 'no-url', name: 'No URL' })).toBeNull()
    expect(normalizeAuditSite({ id: 'ftp-only', url: 'ftp://example.com' })).toBeNull()
    expect(normalizeAuditSite({ id: 'bad-url', url: 'not a url' })).toBeNull()
  })
})

describe('loadAuditSites', () => {
  it('loads real sites from @riboseinc/wire/sites and returns normalized entries', () => {
    const sites = loadAuditSites()
    expect(sites.length).toBeGreaterThan(0)
    for (const site of sites) {
      expect(typeof site.id).toBe('string')
      expect(site.id.length).toBeGreaterThan(0)
      expect(typeof site.name).toBe('string')
      expect(site.name.length).toBeGreaterThan(0)
      expect(site.url).toMatch(/^https?:\/\//)
    }
    expect(sites.some((s) => s.id === 'ribose-com')).toBe(true)
    expect(sites.some((s) => s.id === 'metanorma-org')).toBe(true)
  })
})

describe('selectAuditSites', () => {
  const sample = [
    { id: 'ribose-com', name: 'Ribose', url: 'https://www.ribose.com' },
    { id: 'metanorma-org', name: 'Metanorma', url: 'https://www.metanorma.org' },
    { id: 'lutaml', name: 'LutaML', url: 'https://lutaml.github.io' },
  ]

  it('returns all sites when no --only filter is provided', () => {
    expect(selectAuditSites(sample)).toEqual(sample)
    expect(selectAuditSites(sample, '')).toEqual(sample)
  })

  it('filters by comma-separated ids or names and throws on unknown names', () => {
    expect(selectAuditSites(sample, ' lutaml , Metanorma ').map((s) => s.id)).toEqual([
      'metanorma-org',
      'lutaml',
    ])
    expect(() => selectAuditSites(sample, 'ribose-com,missing-site')).toThrow(/missing-site/)
  })
})

describe('parseCheckerResult', () => {
  const site = { id: 'ribose-com', name: 'Ribose', url: 'https://www.ribose.com' }

  it('parses passing JSON output on exit code 0', () => {
    const result = parseCheckerResult(site, {
      exitCode: 0,
      stdout: JSON.stringify({
        ok: true,
        checks: [
          { name: 'canonical-url', ok: true },
          { name: 'sitemap', ok: true },
        ],
      }),
    })
    expect(result.status).toBe('passed')
    expect(result.passed).toBe(2)
    expect(result.failed).toBe(0)
  })

  it('parses failing JSON output even when exit code is 1', () => {
    const result = parseCheckerResult(site, {
      exitCode: 1,
      stdout: JSON.stringify({
        ok: false,
        checks: [
          { name: 'canonical-url', ok: true },
          { name: 'trailing-slash', ok: false, message: '301 missing on /news' },
        ],
      }),
    })
    expect(result.status).toBe('failed')
    expect(result.passed).toBe(1)
    expect(result.failed).toBe(1)
    expect(result.checks[1]).toMatchObject({
      name: 'trailing-slash',
      ok: false,
      message: '301 missing on /news',
    })
  })

  it('marks exit code 2 or invalid JSON as errored', () => {
    const exit2 = parseCheckerResult(site, {
      exitCode: 2,
      stderr: 'Invalid --url argument',
    })
    expect(exit2.status).toBe('errored')
    expect(exit2.error).toContain('Invalid --url argument')

    const badJson = parseCheckerResult(site, {
      exitCode: 0,
      stdout: '{not valid json',
    })
    expect(badJson.status).toBe('errored')
    expect(badJson.error).toContain('Invalid JSON')
  })
})

describe('summarizeAudit', () => {
  it('accurately counts total, passed, failed, errored, and ok', () => {
    expect(
      summarizeAudit([
        { id: 'a', status: 'passed' },
        { id: 'b', status: 'passed' },
      ]),
    ).toEqual({ total: 2, passed: 2, failed: 0, errored: 0, ok: true })

    expect(
      summarizeAudit([
        { id: 'a', status: 'passed' },
        { id: 'b', status: 'failed' },
        { id: 'c', status: 'errored' },
      ]),
    ).toEqual({ total: 3, passed: 1, failed: 1, errored: 1, ok: false })
  })
})

describe('formatMarkdownReport', () => {
  it('produces a Markdown table and Failed Sites section with failing check details', () => {
    const results = [
      {
        id: 'ribose-com',
        name: 'Ribose',
        url: 'https://www.ribose.com',
        status: 'passed',
        passed: 5,
        failed: 0,
        summary: '5/5 checks passed',
        checks: [{ name: 'canonical', ok: true }],
      },
      {
        id: 'metanorma-org',
        name: 'Metanorma',
        url: 'https://www.metanorma.org',
        status: 'failed',
        passed: 4,
        failed: 1,
        summary: '1 failed, 4 passed',
        checks: [
          { name: 'canonical', ok: true },
          {
            name: 'robots-txt',
            ok: false,
            url: 'https://www.metanorma.org/robots.txt',
            message: 'HTTP 404',
          },
        ],
      },
    ]

    const md = formatMarkdownReport(results, { generatedAt: '2026-12-14T00:00:00.000Z' })
    expect(md).toContain('# Network URL Conformance Audit')
    expect(md).toContain('2026-12-14T00:00:00.000Z')
    expect(md).toContain('| Site | URL | Status | Passed | Failed | Summary |')
    expect(md).toContain('| Ribose (`ribose-com`) | https://www.ribose.com | PASS | 5 | 0 | 5/5 checks passed |')
    expect(md).toContain('| Metanorma (`metanorma-org`) | https://www.metanorma.org | FAIL | 4 | 1 | 1 failed, 4 passed |')
    expect(md).toContain('## Failed Sites')
    expect(md).toContain('### Metanorma (`metanorma-org`)')
    expect(md).toContain('`robots-txt` (https://www.metanorma.org/robots.txt): HTTP 404')
  })
})

describe('buildIssuePayload', () => {
  it('produces an actionable title and body referencing riboseinc/www.ribose.com#241', () => {
    const payload = buildIssuePayload({
      id: 'metanorma-org',
      name: 'Metanorma',
      url: 'https://www.metanorma.org',
      repo: 'metanorma/metanorma.org',
      status: 'failed',
      summary: '1 failed, 4 passed',
      checks: [
        {
          name: 'robots-txt',
          ok: false,
          url: 'https://www.metanorma.org/robots.txt',
          message: 'HTTP 404',
        },
      ],
    })

    expect(payload.title).toContain('Metanorma')
    expect(payload.title).toContain('metanorma-org')
    expect(payload.body).toContain('riboseinc/www.ribose.com#241')
    expect(payload.body).toContain('metanorma/metanorma.org')
    expect(payload.body).toContain('`robots-txt` (https://www.metanorma.org/robots.txt): HTTP 404')
    expect(payload.body).toContain('node scripts/network-conformance-audit.mjs --only metanorma-org')
  })
})

describe('network-conformance-audit CLI', () => {
  const tempDir = mkdtempSync(join(tmpdir(), 'conformance-audit-test-'))
  const mockCheckerPath = join(tempDir, 'mock-checker.mjs')

  writeFileSync(
    mockCheckerPath,
    `#!/usr/bin/env node
const urlIdx = process.argv.indexOf('--url')
const url = urlIdx !== -1 ? process.argv[urlIdx + 1] : ''
if (url.includes('metanorma.org')) {
  console.log(JSON.stringify({
    ok: false,
    checks: [
      { name: 'https-redirect', ok: true },
      { name: 'sitemap-xml', ok: false, url: url + '/sitemap.xml', message: 'Expected 200, got 404' }
    ]
  }))
  process.exit(1)
}
if (url.includes('lutaml.github.io')) {
  console.error('Checker fatal configuration error')
  process.exit(2)
}
console.log(JSON.stringify({
  ok: true,
  checks: [
    { name: 'https-redirect', ok: true },
    { name: 'sitemap-xml', ok: true }
  ]
}))
process.exit(0)
`,
    'utf8',
  )

  afterAll(() => {
    rmSync(tempDir, { recursive: true, force: true })
  })

  async function runCli(args) {
    try {
      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        ['scripts/network-conformance-audit.mjs', ...args],
        { cwd: process.cwd() },
      )
      return { exitCode: 0, stdout, stderr }
    } catch (err) {
      return {
        exitCode: typeof err.code === 'number' ? err.code : 1,
        stdout: err.stdout ?? '',
        stderr: err.stderr ?? '',
      }
    }
  }

  it('exits 0 when all selected sites pass', async () => {
    const res = await runCli([
      '--only',
      'ribose-com,pubid-com',
      '--checker',
      mockCheckerPath,
      '--json',
    ])
    expect(res.exitCode).toBe(0)
    const parsed = JSON.parse(res.stdout)
    expect(parsed.summary).toEqual({
      total: 2,
      passed: 2,
      failed: 0,
      errored: 0,
      ok: true,
    })
  })

  it('exits 1 on partial failure and writes detailed --json-out and --markdown-out', async () => {
    const jsonOut = join(tempDir, 'out', 'report.json')
    const mdOut = join(tempDir, 'out', 'report.md')
    const res = await runCli([
      '--only',
      'ribose-com,metanorma-org,lutaml',
      '--checker',
      mockCheckerPath,
      '--concurrency',
      '2',
      '--timeout',
      '5000',
      '--max-pages',
      '25',
      '--json-out',
      jsonOut,
      '--markdown-out',
      mdOut,
    ])

    expect(res.exitCode).toBe(1)
    expect(res.stdout).toContain('1/3 sites passed (1 failed, 1 errored)')

    const jsonReport = JSON.parse(readFileSync(jsonOut, 'utf8'))
    expect(jsonReport.summary).toEqual({
      total: 3,
      passed: 1,
      failed: 1,
      errored: 1,
      ok: false,
    })

    const mdReport = readFileSync(mdOut, 'utf8')
    expect(mdReport).toContain('## Failed Sites')
    expect(mdReport).toContain('`sitemap-xml` (https://www.metanorma.org/sitemap.xml): Expected 200, got 404')
    expect(mdReport).toContain('Checker fatal configuration error')
  })

  it('exits 0 with --no-fail even when sites fail', async () => {
    const res = await runCli([
      '--only',
      'ribose-com,metanorma-org',
      '--checker',
      mockCheckerPath,
      '--no-fail',
    ])
    expect(res.exitCode).toBe(0)
  })

  it('exits 2 on invalid --only site name', async () => {
    const res = await runCli(['--only', 'nonexistent-site', '--checker', mockCheckerPath])
    expect(res.exitCode).toBe(2)
    expect(res.stderr).toContain('nonexistent-site')
  })

  it('exits 0 and prints usage on --help', async () => {
    const res = await runCli(['--help'])
    expect(res.exitCode).toBe(0)
    expect(res.stdout).toContain('Usage: node scripts/network-conformance-audit.mjs')
    expect(res.stdout).toContain('--markdown-out')
  })

  it('passes --hub to the checker for type: hub sites and preserves check details in reports', async () => {
    const hubCheckPath = join(tempDir, 'hub-checker.mjs')
    writeFileSync(
      hubCheckPath,
      `
const args = process.argv.slice(2);
const url = args[args.indexOf('--url') + 1];
const isHub = args.includes('--hub');
if (url.includes('ribose.com')) {
  console.log(JSON.stringify({
    summary: { passed: isHub ? 15 : 14, failed: isHub ? 0 : 1 },
    checks: [
      { name: 'hub-flag-check', ok: isHub, message: isHub ? 'hub mode active' : 'missing --hub' }
    ]
  }));
  process.exit(isHub ? 0 : 1);
}
console.log(JSON.stringify({
  summary: { passed: 10, failed: 1 },
  checks: [
    {
      name: 'internal-links',
      ok: false,
      message: '2 broken',
      details: ['/index.html -> /missing-a (404)', '/about/ -> /missing-b (404)']
    }
  ]
}));
process.exit(1);
`,
      'utf8',
    )

    const mdOut = join(tempDir, 'hub-details.md')
    const res = await runCli([
      '--only',
      'ribose-com,fontist-org',
      '--checker',
      hubCheckPath,
      '--markdown-out',
      mdOut,
    ])
    expect(res.exitCode).toBe(1)

    const sites = loadAuditSites()
    expect(sites.find((s) => s.id === 'ribose-com')?.type).toBe('hub')

    const md = readFileSync(mdOut, 'utf8')
    expect(md).toContain('| Ribose (`ribose-com`) | https://www.ribose.com | PASS |')
    expect(md).toContain('/index.html -> /missing-a (404)')
    expect(md).toContain('/about/ -> /missing-b (404)')
  })
})
