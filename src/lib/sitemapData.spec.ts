import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  loadAdvisoryDates,
  loadPostStories,
  loadSpokeStories,
  loadWireStories,
  spokeIndexItems,
} from './sitemapData'

const roots: string[] = []

const fixtureRoot = (): string => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sitemap-data-'))
  roots.push(dir)
  return dir
}

const write = (root: string, rel: string, content: string): void => {
  const target = path.join(root, rel)
  mkdirSync(path.dirname(target), { recursive: true })
  writeFileSync(target, content)
}

afterEach(() => {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('spokeIndexItems', () => {
  it('reads date, slug and withdrawal from each newsItem', () => {
    const xml = `<?xml version="1.0"?>
<newsMessage>
  <itemSet>
    <newsItem guid="urn:ribose:news:2026-12-25:arrolio:introducing-arrolio" version="1">
      <itemMeta/>
    </newsItem>
    <newsItem guid="urn:ribose:news:2026-11-01:arrolio:retracted" pubStatus="withdrawn" version="2"/>
  </itemSet>
</newsMessage>`
    expect(spokeIndexItems(xml)).toEqual([
      { date: '2026-12-25', slug: 'introducing-arrolio', withdrawn: false },
      { date: '2026-11-01', slug: 'retracted', withdrawn: true },
    ])
  })

  it('skips items without a usable guid', () => {
    expect(spokeIndexItems('<newsItem version="1"/>')).toEqual([])
    expect(spokeIndexItems('<newsItem guid="urn:ribose:news:2026-01-01:x" version="1"/>')).toEqual([])
  })
})

describe('loadPostStories', () => {
  it('dates posts from the filename and marks archived frontmatter', () => {
    const root = fixtureRoot()
    write(root, 'src/content/posts/2026-01-02-alpha.adoc', '---\ntitle: Alpha\n---\n\nBody\n')
    write(root, 'src/content/posts/2012-05-28-old.adoc', '---\narchived: true\n---\n\nOld\n')
    write(root, 'src/content/posts-zh-hant/2026-01-02-alpha.adoc', '---\ntitle: Alpha\n---\n')
    write(root, 'src/content/posts/README.md', 'not a post')
    const stories = loadPostStories(root)
    expect(stories).toHaveLength(3)
    expect(stories).toContainEqual({ date: '2026-01-02', origin: 'ribose.com' })
    expect(stories).toContainEqual({ date: '2012-05-28', origin: 'ribose.com', archived: true })
    expect(stories.filter((s) => s.archived)).toHaveLength(1)
  })
})

describe('loadWireStories', () => {
  it('takes the newest version of each story and maps the origin site', () => {
    const root = fixtureRoot()
    const index = {
      articles: [
        { id: 'urn:ribose:news:2026-09-02:x', version: 1, originSite: 'ribose-com', published: '2026-09-01T10:00:00+08:00' },
        { id: 'urn:ribose:news:2026-09-02:x', version: 2, originSite: 'ribose-com', published: '2026-09-02T14:00:00+08:00' },
        { id: 'urn:ribose:news:2026-09-03:y', version: 1, originSite: 'metanorma-org', published: null },
      ],
    }
    write(root, 'node_modules/@riboseinc/wire/publish/index-full.json', JSON.stringify(index))
    expect(loadWireStories(root)).toEqual([
      { date: '2026-09-02', origin: 'ribose.com' },
    ])
  })

  it('returns nothing without the wire package', () => {
    expect(loadWireStories(fixtureRoot())).toEqual([])
  })
})

describe('loadSpokeStories', () => {
  it('imports indexed items whose article package has a body, under the site name', () => {
    const root = fixtureRoot()
    write(root, 'node_modules/@riboseinc/wire/registries/sites.yaml', `sites:
  - id: arrolio-org
    name: Arrolio
    url: https://www.arrolio.org
    newsml: https://www.arrolio.org/news-data/newsml.xml
  - id: nofeed
    name: NoFeed
    url: https://example.org
`)
    write(root, '.wire-cache/newsml/arrolio-org/newsml.xml', `<newsMessage><itemSet>
<newsItem guid="urn:ribose:news:2026-12-25:arrolio:introducing-arrolio" version="1"/>
<newsItem guid="urn:ribose:news:2026-10-01:arrolio:no-body" version="1"/>
<newsItem guid="urn:ribose:news:2026-09-01:arrolio:gone" version="1"/>
<newsItem guid="urn:ribose:news:2026-08-01:arrolio:withdrawn" pubStatus="withdrawn" version="1"/>
</itemSet></newsMessage>`)
    write(root, '.wire-cache/newsml/arrolio-org/articles/2026-12-25-introducing-arrolio/newsml.xml',
      '<newsItem><contentSet><inlineXML><html><p>Body</p></html></inlineXML></contentSet></newsItem>')
    write(root, '.wire-cache/newsml/arrolio-org/articles/2026-10-01-no-body/newsml.xml',
      '<newsItem><contentSet><inlineXML><html></html></inlineXML></contentSet></newsItem>')
    expect(loadSpokeStories(root)).toEqual([{ date: '2026-12-25', origin: 'Arrolio' }])
  })
})

describe('loadAdvisoryDates', () => {
  it('reads the frontmatter date and falls back to the slug date', () => {
    const root = fixtureRoot()
    write(root, 'src/content/advisories/ra-2026-01-02.adoc', '---\ndate: 2026-01-05\nid: RA-2026-01-02\n---\n')
    write(root, 'src/content/advisories/ra-2026-12-26.adoc', '---\ntitle: No date\n---\n')
    write(root, 'src/content/advisories/notes.md', 'ignore')
    expect(loadAdvisoryDates(root)).toEqual([
      { slug: 'ra-2026-01-02', date: '2026-01-05' },
      { slug: 'ra-2026-12-26', date: '2026-12-26' },
    ])
  })
})
