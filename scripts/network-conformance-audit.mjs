#!/usr/bin/env node
// Network-wide URL conformance audit CLI (issue #241).
// Runs scripts/site-conformance-check.mjs against every site in
// @riboseinc/wire/sites with bounded concurrency and emits JSON/Markdown reports.
//
// usage: node scripts/network-conformance-audit.mjs [options]
import { execFile } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { parseArgs } from 'node:util'
import {
  formatMarkdownReport,
  loadAuditSites,
  parseCheckerResult,
  selectAuditSites,
  summarizeAudit,
} from './conformance-audit.mjs'

function parsePositiveInt(raw, name) {
  if (!/^\d+$/.test(String(raw))) {
    throw new Error(`--${name} must be a positive integer, got: ${raw}`)
  }
  const n = Number(raw)
  if (!Number.isSafeInteger(n) || n < 1) {
    throw new Error(`--${name} must be a positive integer, got: ${raw}`)
  }
  return n
}

let values
try {
  ;({ values } = parseArgs({
    options: {
      only: { type: 'string' },
      checker: { type: 'string', default: 'scripts/site-conformance-check.mjs' },
      concurrency: { type: 'string', default: '4' },
      timeout: { type: 'string', default: '10000' },
      'max-pages': { type: 'string', default: '100' },
      json: { type: 'boolean', default: false },
      'json-out': { type: 'string' },
      'markdown-out': { type: 'string' },
      'no-fail': { type: 'boolean', default: false },
    },
  }))
} catch (err) {
  console.error(err.message)
  process.exit(2)
}

let concurrency
let timeout
let maxPages
let sites
try {
  concurrency = parsePositiveInt(values.concurrency, 'concurrency')
  timeout = parsePositiveInt(values.timeout, 'timeout')
  maxPages = parsePositiveInt(values['max-pages'], 'max-pages')
  sites = selectAuditSites(loadAuditSites(), values.only)
} catch (err) {
  console.error(err.message)
  process.exit(2)
}

function runChecker(site) {
  const args = [
    values.checker,
    '--url',
    site.url,
    '--json',
    '--timeout',
    String(timeout),
    '--max-pages',
    String(maxPages),
  ]

  return new Promise((resolve) => {
    execFile(
      process.execPath,
      args,
      { maxBuffer: 10 * 1024 * 1024 },
      (error, stdout, stderr) => {
        const exitCode = error == null ? 0 : typeof error.code === 'number' ? error.code : null
        resolve(
          parseCheckerResult(site, {
            exitCode,
            stdout: stdout ?? '',
            stderr: stderr ?? '',
            error,
          }),
        )
      },
    )
  })
}

async function runWithConcurrency(items, limit, worker) {
  const results = new Array(items.length)
  let nextIndex = 0

  async function runWorker() {
    while (nextIndex < items.length) {
      const idx = nextIndex++
      results[idx] = await worker(items[idx])
    }
  }

  const workerCount = Math.min(limit, Math.max(1, items.length))
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()))
  return results
}

const results = await runWithConcurrency(sites, concurrency, runChecker)
const generatedAt = new Date().toISOString()
const summary = summarizeAudit(results)
const report = {
  generatedAt,
  summary,
  results,
}

if (values['json-out']) {
  mkdirSync(dirname(values['json-out']), { recursive: true })
  writeFileSync(values['json-out'], JSON.stringify(report, null, 2) + '\n', 'utf8')
}

if (values['markdown-out']) {
  mkdirSync(dirname(values['markdown-out']), { recursive: true })
  writeFileSync(values['markdown-out'], formatMarkdownReport(results, { generatedAt }), 'utf8')
}

if (values.json) {
  console.log(JSON.stringify(report, null, 2))
} else {
  for (const r of results) {
    const tag = r.status === 'passed' ? 'pass  ' : r.status === 'errored' ? 'error ' : 'fail  '
    console.log(`${tag} ${r.id} (${r.url}): ${r.summary}`)
  }
  console.log(
    `\n${summary.passed}/${summary.total} sites passed (${summary.failed} failed, ${summary.errored} errored)`,
  )
}

process.exit(values['no-fail'] || summary.ok ? 0 : 1)
