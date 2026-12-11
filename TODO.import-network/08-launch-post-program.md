# 08 — Launch-post program and the network content standard

Status: COMPLETE (2026-12-11). This document records the network-wide
launch-post program, the display standard for feed links, and the audit
state, so the decisions survive outside the PR threads.

## The program

Every site in the wire registry carries dated news content. During the
ingestion flip (2026-12-09), stub posts were created on several spokes so
their feeds would not be empty. Those stubs were internal-matter content
— they announced feed plumbing ("joins the news network", "a NewsML-G2
feed is published at …") rather than the project itself, which is not
news. The launch-post program replaced every one of them with a full
project announcement: what the project is, the problem it answers, its
architecture, and its availability, written in the house register
(complete sentences, third person, facts over adjectives; see
`oimlsmart/branding/WRITING-STYLE.md`).

## Rewrites shipped (stub slug → announcement slug)

| Repo | Before | After | Words |
|---|---|---|---|
| MetFont/metfont.github.io | 2026-12-09-newsmlg2-feed | 2026-12-09-introducing-metfont | 2010 |
| secryst/secryst.github.io | 2026-12-09-newsmlg2-spoke-feed | 2026-12-09-introducing-secryst | 2031 |
| atmospheris/atmospheris.github.io | 2026-12-09-newsmlg2-spoke-feed | 2026-12-09-introducing-atmospheris | 2001 |
| capesiums/capsium.github.io | 2026-12-09-newsmlg2-spoke-feed | 2026-12-09-introducing-capsium | 2038 |
| essenfont/essenfont.github.io | 2026-12-09-newsmlg2-spoke-feed | 2026-12-09-introducing-essenfont | 2008 |
| ukiryu/ukiryu.github.io | 2026-12-09-newsmlg2-spoke-feed | 2026-12-09-introducing-ukiryu | 2008 |
| unidpp/unidpp.github.io | 2026-12-09-newsmlg2-feed | 2026-12-09-introducing-unidpp | 2011 |
| kaleidl/kaleidl.github.io | 2026-12-09-kaleidl-newsml-g2-feed | 2026-12-09-introducing-kaleidl | 2004 |
| asciichem/asciichem.github.io | 2026-12-09-newsmlg2-spoke-feed | 2026-12-09-introducing-asciichem | 2011 |
| chemomer/chemomer.github.io | 2026-12-09-newsml-g2-feed | 2026-12-09-introducing-chemomer | 2014 |
| etassia/etassia.github.io | 2026-12-09-newsmlg2-spoke-feed | 2026-12-09-introducing-etassia | 2012 |
| ceradoc/ceradoc.github.io | 2026-12-09-newsmlg2-spoke-feed | 2026-12-09-introducing-ceradoc | 2028 |
| logifos/logifos.github.io | 2026-12-09-newsml-g2-feed | 2026-12-09-introducing-logifos | 2003 |
| serialbench/serialbench.github.io | 2026-12-09-newsml-g2-feed | 2026-12-09-introducing-serialbench | 2015 |
| rhoella/rhoella.github.io | (kept slug) rewrite in place | 2026-12-09-rhoella-a-minimal-fluent-engine-for-metanorma | 2038 |
| geolexica/geolexica.github.io | news/2026-12-09-newsml-g2-feed | news/2026-12-09-introducing-geolexica | 2003 |
| eikogram/eikogram.github.io | (own launch post; stub deleted) | 2026-12-11-introducing-eikogram | — |

Corrections the research surfaced, now reflected in the posts: UniDPP is
the Digital Product Passport framework (its stub misattributed it to the
UN/TDED programme, which lives in the separate `untded` org); essenfont
ships OFL 1.1 plus the Full-Sung non-commercial grant for CJK ideographs,
and its coverage claim is grounded to the official Unicode 17.0 count
(159,801 characters); Chemomer's oracle corpus is 116,047 fixtures at
v0.3.72 (the stub's "5,627 at v0.3.41" was stale); AsciiChem is four
runtimes over one checksummed grammar; Atmospheris is maintained as a
service to ISO/TC 20/SC 6 and serves as the reference implementation used
in the ISO 2533 revision.

## The feed-link display standard

No site in the network displays feed plumbing as prose. The standard,
applied network-wide on 2026-12-11:

- A feed is rendered as an icon plus its name (the way an RSS link is
  displayed), linking to the feed URL. The words "feed", "machine-
  readable", and the feed path are not displayed as page prose.
- The blog/news index lede states what the reader gets ("Updates from
  X.") and carries the feed links as icon+name entries.
- The hub newsroom renders its three feeds (RSS, ninjs, NewsML-G2) as
  icon+name chips.
- Applied in: eikogram, MetFont, chemomer, essenfont, etassia, rhoella,
  unidpp blog pages; www.ribose.com newsroom.

## Hub build robustness

`src/lib/cachedFetch.ts` fetched with no timeout, so one stalled spoke
connection hung entire hub builds (two deploy runs hung 90+ minutes on
2026-12-11). The fix adds an abort signal (30 s default,
`WIRE_FETCH_TIMEOUT_MS` to override), which engages the existing
cache-fallback path. Spec-covered in `src/lib/cachedFetch.spec.ts`.

## Audit method and final state

The audit is two-pass and registry-driven: every `newsml:` URL in
`riboseinc/wire/registries/sites.yaml` is fetched; every article slug and
every article body is scanned for NewsML mentions. Slug matches indicate
stub posts; body matches indicate feed prose. The method caught three
stub sites (ceradoc, logifos, serialbench) that a body-only scan had
missed, because their stubs never said "NewsML" in visible text.

Final state (2026-12-11): zero NewsML announcements across the network.
Every registered feed's articles are project announcements or genuine
product news. One open editorial decision remains on rhoella: the site
carries both the announcement ("announcing-rhoella") and the in-depth
introduction ("rhoella-a-minimal-fluent-engine-for-metanorma"); whether
to consolidate them is the owner's call.
