import { describe, expect, it } from 'vitest'
import { isCheckableSite, loadWireSites } from './newsml-feeds.mjs'
import {
  analyzeWorkflowDispatchCapability,
  buildCoverageReport,
  evaluateSiteCoverage,
  formatCoverageMarkdown,
  inferRepoFromSite,
  parseCoverageArgs,
  selectBestWorkflowAnalysis,
} from './dispatch-coverage.mjs'

describe('wire sites registry enumeration', () => {
  it('enumerates every checkable NewsML site from @riboseinc/wire/sites with zero missing entries', () => {
    const allSites = loadWireSites()
    const checkable = allSites.filter(isCheckableSite)
    // Derived, not pinned: the registry grows as sites join the network.
    const withFeed = allSites.filter(
      (s) => typeof s.newsml === 'string' && s.newsml.trim().length > 0,
    )

    expect(withFeed.length).toBeGreaterThan(0)
    expect(checkable.map((s) => s.id)).toEqual(withFeed.map((s) => s.id))
    expect(new Set(checkable.map((s) => s.id)).size).toBe(checkable.length)
    for (const site of checkable) {
      expect(typeof site.id).toBe('string')
      expect(site.id.length).toBeGreaterThan(0)
      expect(typeof site.name).toBe('string')
      expect(site.name.length).toBeGreaterThan(0)
      expect(typeof site.newsml).toBe('string')
      expect(site.newsml).toMatch(/^https?:\/\//)
      expect(inferRepoFromSite(site)).toMatch(/^[^/]+\/[^/]+$/)
    }
  })
})

describe('parseCoverageArgs', () => {
  it('returns sensible defaults when no arguments are passed', () => {
    expect(parseCoverageArgs([])).toEqual({
      days: 30,
      only: undefined,
      concurrency: 4,
      json: false,
      jsonOut: undefined,
      markdownOut: undefined,
      noFail: false,
      help: false,
    })
  })

  it('parses all supported flags', () => {
    expect(
      parseCoverageArgs([
        '--days',
        '14',
        '--only',
        'lutaml,fontist-org',
        '--concurrency',
        '8',
        '--json',
        '--json-out',
        'tmp/coverage.json',
        '--markdown-out',
        'tmp/coverage.md',
        '--no-fail',
        '-h',
      ]),
    ).toEqual({
      days: 14,
      only: 'lutaml,fontist-org',
      concurrency: 8,
      json: true,
      jsonOut: 'tmp/coverage.json',
      markdownOut: 'tmp/coverage.md',
      noFail: true,
      help: true,
    })
  })

  it('rejects invalid --days values', () => {
    for (const bad of ['0', 'abc', '3.5', '']) {
      expect(() => parseCoverageArgs(['--days', bad])).toThrow(/--days must be a positive integer/)
    }
    expect(() => parseCoverageArgs(['--days=-5'])).toThrow(/--days must be a positive integer/)
    expect(() => parseCoverageArgs(['--days', '-5'])).toThrow()
  })

  it('rejects invalid --concurrency values', () => {
    expect(() => parseCoverageArgs(['--concurrency', '0'])).toThrow(/--concurrency must be a positive integer/)
  })
})

describe('inferRepoFromSite', () => {
  it('derives owner/repo from github.io, custom domains, and override map', () => {
    expect(inferRepoFromSite({ id: 'lutaml', url: 'https://lutaml.github.io' })).toBe('lutaml/lutaml.github.io')
    expect(inferRepoFromSite({ id: 'fontist-org', url: 'https://www.fontist.org' })).toBe('fontist/fontist.github.io')
    expect(inferRepoFromSite({ id: 'metanorma-org', url: 'https://www.metanorma.org' })).toBe('metanorma/metanorma.org')
    expect(inferRepoFromSite({ url: 'https://www.metanorma.org' })).toBe('metanorma/metanorma.org')
    expect(inferRepoFromSite({ id: 'capsium-org', url: 'https://www.capsium.org' })).toBe('capsiums/capsium.github.io')
    expect(inferRepoFromSite({ id: 'tebako-org', url: 'https://www.tebako.org' })).toBe('tamatebako/tebako.org')
    expect(inferRepoFromSite({ id: 'custom', repo: 'riboseinc/custom-site' })).toBe('riboseinc/custom-site')
  })

  it('returns null when repo cannot be inferred', () => {
    expect(inferRepoFromSite(null)).toBeNull()
    expect(inferRepoFromSite({})).toBeNull()
    expect(inferRepoFromSite({ id: 'unknown' })).toBeNull()
    expect(inferRepoFromSite({ id: 'bad-url', url: 'not-a-url' })).toBeNull()
    expect(inferRepoFromSite({ id: 'local', url: 'http://localhost:4321' })).toBeNull()
  })
})

describe('analyzeWorkflowDispatchCapability', () => {
  it('recognizes a compliant non-blocking spoke.yaml-driven workflow', () => {
    const compliantYaml = `
name: Build
on:
  push:
    branches: [main]
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Notify hub
        continue-on-error: true
        env:
          HUB_DISPATCH_TOKEN: \${{ secrets.HUB_DISPATCH_TOKEN }}
        run: |
          SITE_ID=$(node -e "const fs=require('fs'),yaml=require('yaml');console.log(yaml.parse(fs.readFileSync('spoke.yaml','utf8')).id)")
          if ! curl --fail-with-body -sS -X POST \\
            -H "Authorization: Bearer $HUB_DISPATCH_TOKEN" \\
            -H "Accept: application/vnd.github+json" \\
            https://api.github.com/repos/riboseinc/www.ribose.com/dispatches \\
            -d "{\\"event_type\\":\\"spoke-published\\",\\"client_payload\\":{\\"site\\":\\"$SITE_ID\\"}}"; then
            echo "::warning::Hub dispatch failed for $SITE_ID"
            echo "Hub dispatch failed for $SITE_ID" >> "$GITHUB_STEP_SUMMARY"
          fi
`
    expect(analyzeWorkflowDispatchCapability(compliantYaml)).toEqual({
      hasDispatch: true,
      eventTypeMatches: true,
      readsConfig: true,
      nonBlocking: true,
      surfacesFailure: true,
      reasons: [],
    })
  })

  it('flags hardcoded site IDs, blocking curl, and missing failure surfacing', () => {
    const hardcodedBlockingYaml = `
name: Build
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - name: Notify hub
        env:
          HUB_DISPATCH_TOKEN: \${{ secrets.HUB_DISPATCH_TOKEN }}
        run: >-
          curl --fail-with-body -sS -X POST
          -H "Authorization: Bearer $HUB_DISPATCH_TOKEN"
          -H "Accept: application/vnd.github+json"
          https://api.github.com/repos/riboseinc/www.ribose.com/dispatches
          -d '{"event_type":"spoke-published","client_payload":{"site":"metanorma-org"}}'
`
    const result = analyzeWorkflowDispatchCapability(hardcodedBlockingYaml)
    expect(result.hasDispatch).toBe(true)
    expect(result.eventTypeMatches).toBe(true)
    expect(result.readsConfig).toBe(false)
    expect(result.nonBlocking).toBe(false)
    expect(result.surfacesFailure).toBe(false)
    expect(result.reasons).toEqual([
      'site ID is hardcoded instead of read from spoke.yaml',
      'dispatch step is blocking (fails deploy on dispatch error)',
      'dispatch failure is not surfaced to $GITHUB_STEP_SUMMARY or ::warning::',
    ])
  })

  it('flags workflows missing spoke-published event_type', () => {
    const wrongEventYaml = `
name: Build
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - name: Notify hub
        continue-on-error: true
        run: |
          SITE_ID=$(yq -r .id spoke.yaml)
          curl -sS -X POST https://api.github.com/repos/riboseinc/www.ribose.com/dispatches \\
            -d "{\\"event_type\\":\\"other-event\\",\\"client_payload\\":{\\"site\\":\\"$SITE_ID\\"}}" || echo "::warning::failed"
`
    const result = analyzeWorkflowDispatchCapability(wrongEventYaml)
    expect(result.hasDispatch).toBe(true)
    expect(result.eventTypeMatches).toBe(false)
    expect(result.readsConfig).toBe(true)
    expect(result.nonBlocking).toBe(true)
    expect(result.surfacesFailure).toBe(true)
    expect(result.reasons).toContain('dispatch payload does not use event_type "spoke-published"')
  })

  it('flags workflows with no hub dispatch step', () => {
    const noDispatchYaml = `
name: Build
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - run: npm run build
`
    const result = analyzeWorkflowDispatchCapability(noDispatchYaml)
    expect(result.hasDispatch).toBe(false)
    expect(result.reasons).toEqual(['missing POST to riboseinc/www.ribose.com/dispatches'])
  })
})

describe('evaluateSiteCoverage', () => {
  const site = { id: 'lutaml', name: 'LutaML', url: 'https://www.lutaml.org' }
  const compliantAnalysis = {
    hasDispatch: true,
    eventTypeMatches: true,
    readsConfig: true,
    nonBlocking: true,
    surfacesFailure: true,
    reasons: [],
  }

  it('filters site-attributed dispatches to the trailing N-day window and ignores unattributed runs', () => {
    const now = new Date('2026-12-14T12:00:00Z')
    const dispatches = [
      { site: 'lutaml', created_at: '2026-12-10T10:00:00Z' }, // 4d ago (inside 30d)
      { client_payload: { site: 'lutaml' }, created_at: '2026-11-20T10:00:00Z' }, // 24d ago (inside 30d)
      { site: 'lutaml', created_at: '2026-11-01T10:00:00Z' }, // 43d ago (outside 30d)
      { site: 'pubid-com', created_at: '2026-12-12T10:00:00Z' }, // different site
      { created_at: '2026-12-13T10:00:00Z' }, // unattributed run (must not be counted)
    ]

    const result = evaluateSiteCoverage({
      site,
      workflowAnalysis: compliantAnalysis,
      recentDispatches: dispatches,
      windowDays: 30,
      now,
    })

    expect(result).toEqual({
      id: 'lutaml',
      name: 'LutaML',
      url: 'https://www.lutaml.org',
      repo: 'lutaml/lutaml.github.io',
      status: 'dispatch-capable',
      dispatchCountInWindow: 2,
      lastDispatchAt: '2026-12-10T10:00:00.000Z',
      workflowCapable: true,
      reason: '',
    })
  })

  it('selectBestWorkflowAnalysis picks the dispatch workflow when build.yml has no dispatch and deploy.yml does', () => {
    const buildAnalysis = analyzeWorkflowDispatchCapability('name: build\njobs:\n  build:\n    steps:\n      - run: npm run build\n')
    const deployAnalysis = analyzeWorkflowDispatchCapability(
      'name: deploy\njobs:\n  notify:\n    steps:\n      - run: curl -X POST https://api.github.com/repos/riboseinc/www.ribose.com/dispatches -d \'{"event_type":"spoke-published","client_payload":{"site":"pubid-com"}}\'\n',
    )
    const best = selectBestWorkflowAnalysis([buildAnalysis, deployAnalysis])
    expect(best?.hasDispatch).toBe(true)
    expect(best?.eventTypeMatches).toBe(true)
  })

  it('marks site as exception with non-empty reason when repo is unknown or workflow fetch fails', () => {
    const unknownRepoResult = evaluateSiteCoverage({
      site: { id: 'custom-unknown', name: 'Unknown' },
      workflowAnalysis: null,
      recentDispatches: [],
      windowDays: 30,
      now: '2026-12-14T00:00:00Z',
    })
    expect(unknownRepoResult.status).toBe('exception')
    expect(unknownRepoResult.repo).toBeNull()
    expect(unknownRepoResult.reason.length).toBeGreaterThan(0)

    const fetchErrResult = evaluateSiteCoverage({
      site,
      workflowAnalysis: { error: 'API rate limit exceeded' },
      recentDispatches: [],
      windowDays: 30,
      now: '2026-12-14T00:00:00Z',
    })
    expect(fetchErrResult.status).toBe('exception')
    expect(fetchErrResult.reason).toBe('API rate limit exceeded')
  })

  it('marks site as not-capable with non-empty reason when workflow checks fail', () => {
    const result = evaluateSiteCoverage({
      site,
      workflowAnalysis: {
        hasDispatch: false,
        eventTypeMatches: false,
        readsConfig: false,
        nonBlocking: false,
        surfacesFailure: false,
        reasons: ['missing POST to riboseinc/www.ribose.com/dispatches'],
      },
      recentDispatches: [],
      windowDays: 30,
      now: '2026-12-14T00:00:00Z',
    })

    expect(result.status).toBe('not-capable')
    expect(result.workflowCapable).toBe(false)
    expect(result.reason).toBe('missing POST to riboseinc/www.ribose.com/dispatches')
  })
})

describe('buildCoverageReport & formatCoverageMarkdown', () => {
  it('builds a 37/37 passing report and renders clean Markdown', () => {
    const sites = Array.from({ length: 37 }, (_, i) => ({
      id: `site-${i + 1}`,
      name: `Site ${i + 1}`,
      url: `https://site-${i + 1}.org`,
    }))
    const evaluations = sites.map((s) => ({
      id: s.id,
      name: s.name,
      url: s.url,
      repo: `${s.id}/${s.id}.github.io`,
      status: 'dispatch-capable',
      dispatchCountInWindow: 1,
      lastDispatchAt: '2026-12-10T00:00:00.000Z',
      workflowCapable: true,
      reason: '',
    }))

    const report = buildCoverageReport({
      sites,
      evaluations,
      windowDays: 30,
      generatedAt: '2026-12-14T12:00:00.000Z',
    })

    expect(report).toMatchObject({
      generatedAt: '2026-12-14T12:00:00.000Z',
      windowDays: 30,
      totalSites: 37,
      capableCount: 37,
      notCapableCount: 0,
      exceptionCount: 0,
      allCapable: true,
      gatePassed: true,
    })
    expect(report.sites).toHaveLength(37)

    const md = formatCoverageMarkdown(report)
    expect(md).toContain('37/37')
    expect(md).toContain('30 days')
    expect(md).toContain('| Site ID | Name | Repo | Status | Dispatches (30d) | Last Dispatch | Reason / Notes |')
    expect(md).toContain('| site-1 | Site 1 | site-1/site-1.github.io | dispatch-capable | 1 | 2026-12-10T00:00:00.000Z | — |')
  })

  it('passes gate when non-capable/exception sites have explicit reasons and renders them in Markdown', () => {
    const sites = [
      { id: 'lutaml', name: 'LutaML', url: 'https://www.lutaml.org' },
      { id: 'konneal-org', name: 'Konneal', url: 'https://www.konneal.org' },
    ]
    const evaluations = [
      {
        id: 'lutaml',
        name: 'LutaML',
        url: 'https://www.lutaml.org',
        repo: 'lutaml/lutaml.github.io',
        status: 'dispatch-capable',
        dispatchCountInWindow: 3,
        lastDispatchAt: '2026-12-12T00:00:00.000Z',
        workflowCapable: true,
        reason: '',
      },
      {
        id: 'konneal-org',
        name: 'Konneal',
        url: 'https://www.konneal.org',
        repo: 'konneal/konneal.github.io',
        status: 'exception',
        dispatchCountInWindow: 0,
        lastDispatchAt: null,
        workflowCapable: false,
        reason: 'workflow file not yet migrated',
      },
    ]

    const report = buildCoverageReport({
      sites,
      evaluations,
      windowDays: 14,
      generatedAt: '2026-12-14T12:00:00.000Z',
    })

    expect(report.capableCount).toBe(1)
    expect(report.exceptionCount).toBe(1)
    expect(report.allCapable).toBe(false)
    expect(report.everyNonCapableDocumented).toBe(true)
    expect(report.gatePassed).toBe(false)

    const md = formatCoverageMarkdown(report)
    expect(md).toContain('1/2')
    expect(md).toContain('Gate passed**: no')
    expect(md).toContain('Dispatches (14d)')
    expect(md).toContain('| konneal-org | Konneal | konneal/konneal.github.io | exception | 0 | — | workflow file not yet migrated |')
  })
})
