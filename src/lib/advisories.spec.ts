import { describe, expect, it } from 'vitest'
import { advisories, advisoryCveIds, csafHref } from './advisories'

describe('advisoryCveIds', () => {
  it('reads CVE anchors from the advisory body', () => {
    expect(
      advisoryCveIds('[[CVE-2023-29479]]\n...\n[[CVE-2023-29480]]', 'CVE-2021-33589'),
    ).toEqual(['CVE-2023-29479', 'CVE-2023-29480'])
  })

  it('falls back to the frontmatter cve_id only when the body names none', () => {
    expect(advisoryCveIds('no CVE anchor here', 'CVE-2021-33589')).toEqual(['CVE-2021-33589'])
    expect(advisoryCveIds('no CVE anchor here')).toEqual([])
  })
})

describe('csafHref', () => {
  it('matches the emitted CSAF document path', () => {
    expect(csafHref({ id: 'RA-2026-12-26', date: '2026-12-26' })).toBe(
      '/.well-known/csaf/2026/ra-2026-12-26.json',
    )
    expect(csafHref({ id: 'RA-2021-05-30', date: '2021-05-30' })).toBe(
      '/.well-known/csaf/2021/ra-2021-05-30.json',
    )
  })
})

describe('advisories', () => {
  it('exposes body-derived CVE ids, including both CVEs in RA-2023-04-11', () => {
    const all = advisories()
    expect(all.find((a) => a.id === 'RA-2021-05-30')?.cveIds).toEqual(['CVE-2021-33589'])
    expect(all.find((a) => a.id === 'RA-2023-04-11')?.cveIds).toEqual([
      'CVE-2023-29479',
      'CVE-2023-29480',
    ])
    expect(all.find((a) => a.id === 'RA-2026-12-26')?.cveIds).toEqual([])
  })
})
