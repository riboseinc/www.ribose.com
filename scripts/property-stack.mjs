// Shared data for the property-site stack alignment (issue #217):
// the uniform core versions every Astro property site must declare, and the
// sites themselves. `repo` is where the core versions are *declared* — for
// geolexica that is the shared builder package, not the site repo, because
// geolexica.github.io has no core deps of its own (it builds via
// @glossarist/concept-browser).
import { execFileSync } from 'node:child_process'

export const TARGETS = {
  astro: '^7.4.14',
  vite: '^8.4',
  tailwindcss: '^4.3.5',
  vue: '^3.5.47',
}

export const SITES = [
  { name: 'lutaml', repo: 'lutaml/lutaml.github.io' },
  { name: 'glossarist', repo: 'glossarist/glossarist.github.io' },
  { name: 'tebako', repo: 'tamatebako/tebako.org', note: 'org is now tamatebako' },
  { name: 'limnifs', repo: 'limnifs/limnifs.github.io' },
  { name: 'rnpgp', repo: 'rnpgp/rnpgp.github.io' },
  { name: 'confium', repo: 'confium/confium.github.io' },
  { name: 'claricle', repo: 'claricle/claricle.github.io' },
  { name: 'interscript', repo: 'interscript/interscript.github.io' },
  { name: 'relaton', repo: 'relaton/relaton.org' },
  { name: 'secryst', repo: 'secryst/secryst.github.io' },
  { name: 'serialbench', repo: 'serialbench/serialbench.github.io' },
  { name: 'engyon', repo: 'engyon/engyon.github.io' },
  { name: 'asciichem', repo: 'asciichem/asciichem.github.io' },
  { name: 'rhoella', repo: 'rhoella/rhoella.github.io' },
  { name: 'kaleidl', repo: 'kaleidl/kaleidl.github.io' },
  { name: 'logifos', repo: 'logifos/logifos.github.io' },
  { name: 'etassia', repo: 'etassia/etassia.github.io' },
  { name: 'ceradoc', repo: 'ceradoc/ceradoc.github.io' },
  { name: 'unidpp', repo: 'unidpp/unidpp.github.io' },
  { name: 'eikogram', repo: 'eikogram/eikogram.github.io' },
  { name: 'selagraph', repo: 'selagraph/selagraph.github.io' },
  { name: 'eikomatrix', repo: 'eikomatrix/eikomatrix.github.io' },
  { name: 'eikopixel', repo: 'eikopixel/eikopixel.github.io' },
  { name: 'moxml', repo: 'moxml/moxml.github.io' },
  { name: 'expressir', repo: 'expressir/expressir.github.io' },
  { name: 'precono', repo: 'precono/precono.github.io' },
  {
    name: 'geolexica',
    repo: 'glossarist/concept-browser',
    note: 'core versions live in the shared builder used by geolexica.github.io',
  },
  { name: 'kotoshu', repo: 'kotoshu/kotoshu.github.io' },
  { name: 'parsanol', repo: 'parsanol/parsanol.github.io' },
  { name: 'essenfont', repo: 'essenfont/essenfont.github.io' },
  { name: 'capsium', repo: 'capsiums/capsium.github.io', note: 'org is capsiums' },
  { name: 'site-template', repo: 'riboseinc/site-template', note: 'the conforming scaffold — kept aligned so new properties start aligned' },
  { name: 'ribose', repo: 'riboseinc/www.ribose.com', note: 'the hub site' },
  { name: 'metanorma', repo: 'metanorma/metanorma.org' },
  { name: 'pubid', repo: 'pubid/pubid.github.io' },
  { name: 'leptris', repo: 'leptris/leptris.github.io' },
  { name: 'konneal', repo: 'konneal/konneal.github.io' },
  { name: 'fontist', repo: 'fontist/fontist.github.io' },
  { name: 'chemomer', repo: 'chemomer/chemomer.github.io' },
  { name: 'plurimath', repo: 'plurimath/plurimath.github.io' },
  { name: 'atmospheris', repo: 'atmospheris/atmospheris.github.io' },
  { name: 'paneron', repo: 'paneron/paneron.github.io' },
  { name: 'omnizip', repo: 'omnizip/omnizip.github.io' },
  { name: 'metfont', repo: 'MetFont/metfont.github.io', pkgPath: 'site/package.json' },
  { name: 'ukiryu', repo: 'ukiryu/ukiryu.github.io' },
  { name: 'limnium', repo: 'limnium/limnium.github.io' },
  { name: 'semalume', repo: 'semalume/semalume.github.io' },
  { name: 'arrolio', repo: 'arrolio/arrolio.github.io' },
  { name: 'primmel', repo: 'primmel/primmel.github.io' },
  { name: 'conormis', repo: 'conormis/conormis.github.io' },
]

// Drift between a parsed package.json and TARGETS: one entry per core package
// whose declared range differs from the target. Only declared packages are
// checked (sites use subsets of the core four), except `astro` which every
// site must declare.
export function coreDrift(pkg) {
  const declared = { ...pkg.dependencies, ...pkg.devDependencies }
  const drift = []
  for (const [name, target] of Object.entries(TARGETS)) {
    const current = declared[name]
    if (current === undefined) {
      if (name === 'astro') drift.push({ name, current: '(not declared)', target })
      continue
    }
    if (current !== target) drift.push({ name, current, target })
  }
  return drift
}

// Resolves an optional comma-separated --only filter to site entries.
export function selectSites(only) {
  if (!only) return SITES
  const wanted = only
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  const unknown = wanted.filter((n) => !SITES.some((s) => s.name === n))
  if (unknown.length > 0) throw new Error(`unknown site name(s): ${unknown.join(', ')}`)
  return SITES.filter((s) => wanted.includes(s.name))
}

// Reads a repo's package.json from GitHub (no clone needed). Sites whose
// site lives in a subdirectory (metfont: site/) set pkgPath.
export function readRemotePkg(repo, pkgPath = 'package.json') {
  const content = execFileSync('gh', ['api', `repos/${repo}/contents/${pkgPath}`, '--jq', '.content'], {
    encoding: 'utf8',
  })
  return JSON.parse(Buffer.from(content, 'base64').toString('utf8'))
}
