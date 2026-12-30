#!/usr/bin/env node
// Post-build emitter for the CSAF 2.0 distribution tree (issue #267).
// Reads src/content/advisories/*.adoc and writes into dist/.well-known/csaf/:
//
//   provider-metadata.json          CSAF 2.0 provider metadata
//   feed-tlp-white.json             ROLIE feed listing every advisory
//   index.txt, changes.csv          directory-distribution indexes
//   <YYYY>/<ra-id>.json             one CSAF document per advisory
//   index.html, <YYYY>/index.html   directory listings (Cloudflare Pages has
//                                   no autoindex; CSAF 2.0 req. 14)
//
// Chained after `astro build` in package.json so new advisories appear
// automatically and the documents are part of the deployed dist/.

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CSAF_PATH, ROLIE_FEED_FILE, buildCsafBundle, parseAdvisory } from './csaf.mjs'

export function loadAdvisories(advisoriesDir) {
  return readdirSync(advisoriesDir)
    .filter((name) => name.endsWith('.adoc'))
    .sort()
    .map((name) =>
      parseAdvisory(readFileSync(join(advisoriesDir, name), 'utf8'), name.replace(/\.adoc$/, '')),
    )
}

export function emitCsaf({ root = process.cwd() } = {}) {
  const advisoriesDir = join(root, 'src', 'content', 'advisories')
  const distDir = resolve(root, 'dist')
  const outDir = join(distDir, CSAF_PATH.replace(/^\//, ''))
  const advisories = loadAdvisories(advisoriesDir)
  const bundle = buildCsafBundle(advisories)
  const written = []
  const write = (rel, content) => {
    const target = join(outDir, rel)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, content)
    written.push(rel)
  }

  for (const doc of bundle.documents) {
    write(doc.path, JSON.stringify(doc.document, null, 2) + '\n')
  }
  write('provider-metadata.json', JSON.stringify(bundle.providerMetadata, null, 2) + '\n')
  write(ROLIE_FEED_FILE, JSON.stringify(bundle.rolieFeed, null, 2) + '\n')
  write('index.txt', bundle.indexTxt)
  write('changes.csv', bundle.changesCsv)
  write('index.html', bundle.directoryIndexHtml)
  for (const [year, html] of Object.entries(bundle.yearIndexHtml)) {
    write(`${year}/index.html`, html)
  }
  return written
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const written = emitCsaf()
  console.log(`csaf emitted: ${written.length} files`)
}
