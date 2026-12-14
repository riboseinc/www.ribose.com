# 03 — Spoke publishing contract v1 (static NewsML-G2)

Every spoke exposes the same static tree under its own origin:

    /news-data/newsml.xml                        NewsMessage index (all items)
    /news-data/articles/<YYYY-MM-DD>-<slug>/
        newsml.xml                              full NewsItem
        body.adoc                               AsciiDoc rendition (source)
        body.html                               XHTML rendition (optional convenience)
        media/<...>                              images referenced by renditions

## Index (`newsml.xml`)

A `NewsMessage` whose `itemSet` carries one `NewsItem` per article with
full metadata but **body-less** (metadata-only envelope). The hub uses it
to discover items and decide what to import (guid, versionCreated, title,
provider). A `link` to the item's full `newsml.xml` rides in `itemMeta`
(`altId` or `derivedFrom` per final codec choice — fixed by 02).

## Item (`articles/<id>/newsml.xml`)

- `guid`: `urn:ribose:news:YYYY-MM-DD:<spoke>:<slug>` — note the spoke
  segment, keeping IDs globally unique across the network and date-full
  (matches the wire's `IdFormatCheck` convention).
- `itemMeta`: itemClass `ninat:text`, provider `nprov:<spoke>`,
  `versionCreated`, ` embargo` if needed.
- `contentMeta`: headline, slugline, description, by (authors),
  located (dateline), subjects (`ribose:`-scheme topics once /news topics
  land), `contentCreated`.
- `contentSet`:
  - `inlineXML` — the body as XHTML ( AsciiDoc → HTML conversion at spoke
    build; the exact same renderer the spoke uses for its own pages).
  - `remoteContent` renditions — `body.adoc` (mimetype `text/asciidoc`)
    and each media asset with `mediatype:picture` + `rendition` refs.
- Canonical URL: `itemMeta/link @rel="canonical"` → the spoke's own
  article page. The hub republishes with `canonicalHref` to the spoke.

## Versioning & lifecycle

- Corrections bump `version` on the same guid; the hub re-imports by
  comparing `versionCreated`/`version` (never edits history silently).
- Retractions: `itemMeta@pubstatus="withdrawn"` → hub de-lists, keeps a
  stub noting the retraction (same policy as the wire's `retracted`).

## Guarantees

- Static, cacheable (`ETag`/`Last-Modified` honored by the host CDN).
- Deterministic byte-stable output per commit (pretty, canonical XML —
  same serialization rules as the Ruby gem) so diffs and caching behave.
- No secrets, no dynamic endpoints; any static host works.

## Notify the hub on publish

After a spoke deploy completes, notify the hub so it rebuilds and imports the
new article via `repository_dispatch`:

- **Read the site ID dynamically from `spoke.yaml`** — never hardcode the site
  ID in `build.yml`. The dispatched `client_payload.site` must match the site's
  `id` in `@riboseinc/wire/registries/sites.yaml` (the hub's `dispatch-guard.mjs`
  rejects unknown IDs). If `spoke.yaml`'s local `id` differs from the wire
  registry `id` (for example, `id: fontist` locally vs `fontist-org` in the
  registry), set `siteId: fontist-org` (or `hubSiteId: fontist-org`) in
  `spoke.yaml`; the dispatch helper prefers `hubSiteId` / `siteId` over `id`.
- **Honest, non-blocking failure handling** — a failed dispatch (missing
  `HUB_DISPATCH_TOKEN`, HTTP 4xx/5xx, or network error) must **not** fail the
  spoke's Pages deploy, nor fail silently. Emit a `::warning::` GitHub Actions
  annotation and append a visible status line to `$GITHUB_STEP_SUMMARY` naming
  the spoke ID and failure reason.

In `riboseinc/site-template/.github/workflows/build.yml`, add a `notify-hub`
job after the Pages deploy job (or use `scripts/spoke-dispatch.mjs` directly
when available):

```yaml
  notify-hub:
    needs: deploy
    if: github.ref == 'refs/heads/main' && always() && needs.deploy.result == 'success'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Trigger hub rebuild
        env:
          HUB_DISPATCH_TOKEN: ${{ secrets.HUB_DISPATCH_TOKEN }}
        run: |
          SITE_ID=$(ruby -ryaml -e 'd = YAML.load_file("spoke.yaml"); puts(d["hubSiteId"] || d["siteId"] || d["id"])' 2>/dev/null || true)
          if [ -z "$SITE_ID" ]; then
            echo "::warning title=Hub dispatch skipped::Could not read site id from spoke.yaml."
            echo "- **Hub dispatch**: SKIPPED (could not read site id from \`spoke.yaml\`)." >> "$GITHUB_STEP_SUMMARY"
            exit 0
          fi
          if [ -z "$HUB_DISPATCH_TOKEN" ]; then
            echo "::warning title=Hub dispatch skipped::HUB_DISPATCH_TOKEN is not set for spoke \"$SITE_ID\"."
            echo "- **Hub dispatch (\`$SITE_ID\`)**: FAILED (HUB_DISPATCH_TOKEN is not set)." >> "$GITHUB_STEP_SUMMARY"
            exit 0
          fi
          BODY_FILE=$(mktemp)
          STATUS=$(curl -sS -o "$BODY_FILE" -w "%{http_code}" -X POST \
            -H "Authorization: Bearer $HUB_DISPATCH_TOKEN" \
            -H "Accept: application/vnd.github+json" \
            -H "X-GitHub-Api-Version: 2022-11-28" \
            https://api.github.com/repos/riboseinc/www.ribose.com/dispatches \
            -d "{\"event_type\":\"spoke-published\",\"client_payload\":{\"site\":\"$SITE_ID\"}}" || true)
          STATUS="${STATUS:-000}"
          if [ "$STATUS" -ge 200 ] && [ "$STATUS" -lt 300 ]; then
            echo "- **Hub dispatch (\`$SITE_ID\`)**: Triggered \`riboseinc/www.ribose.com\` rebuild (HTTP $STATUS)." >> "$GITHUB_STEP_SUMMARY"
          else
            MSG=$(tr '\n' ' ' < "$BODY_FILE" | head -c 200)
            echo "::warning title=Hub dispatch failed::Failed to trigger riboseinc/www.ribose.com rebuild for spoke \"$SITE_ID\" (HTTP $STATUS: $MSG)."
            echo "- **Hub dispatch (\`$SITE_ID\`)**: FAILED to trigger \`riboseinc/www.ribose.com\` rebuild (HTTP $STATUS: $MSG)." >> "$GITHUB_STEP_SUMMARY"
          fi
          rm -f "$BODY_FILE"
```

- `HUB_DISPATCH_TOKEN`: a fine-grained PAT (or GitHub App) with `contents: write`
  on `riboseinc/www.ribose.com` only. Spokes live in their own GitHub
  organizations (`metanorma`, `pubid`, `leptris`, `konneal`, `fontist`), so a
  `riboseinc` organization secret can never reach them — store the same value
  as a **repository secret** in each spoke's deploy repo (one value, one copy
  per spoke; rotate in all of them).
- `client_payload.site` must be the site's `id` in the wire sites registry
  (the hub rejects unknown ids).
- Per-spoke adoption is tracked in issue #211; spoke-side contract helper and
  acceptance tests are tracked in issue #242.
