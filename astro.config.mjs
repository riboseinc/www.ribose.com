import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'astro/config'
import vue from '@astrojs/vue'
import sitemap from '@astrojs/sitemap'
import tailwindcss from '@tailwindcss/vite'
import { buildSitemapDates, lastmodForPath } from './src/lib/sitemapDates'
import { loadSitemapDatesInput } from './src/lib/sitemapData'
import { buildMergedPostRedirects } from './src/lib/mergedPosts'

const root = path.dirname(fileURLToPath(import.meta.url))

// Sitemap lastmod (#300): articles and advisories carry their date in the
// slug; origin hubs, domain hubs, and monthly digests take the date of their
// newest included story. The inputs are read lazily on the first serialize
// call — @astrojs/sitemap runs serialize at astro:build:done, after every
// route has rendered and populated the spoke cache in .wire-cache.
let sitemapDates
const sitemapLastmod = (item) => {
  sitemapDates ??= buildSitemapDates(loadSitemapDatesInput(root))
  const lastmod = lastmodForPath(new URL(item.url).pathname, sitemapDates)
  return lastmod ? { ...item, lastmod } : item
}

// Pagefind writes its index into dist/ after `astro build`. The dev server
// doesn't serve dist/, so /pagefind/* 404s and search dies in dev — proxy
// those requests to the last built index.
const pagefindDevProxy = () => ({
  name: 'pagefind-dev-proxy',
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      if (!req.url || !req.url.startsWith('/pagefind/')) return next()
      const dist = path.join(root, 'dist')
      const file = path.join(dist, path.normalize(req.url.split('?')[0]))
      if (file.startsWith(dist) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        const ext = file.split('.').pop()
        res.setHeader('Content-Type', { js: 'text/javascript', css: 'text/css', json: 'application/json', wasm: 'application/wasm' }[ext] ?? 'application/octet-stream')
        fs.createReadStream(file).pipe(res)
        return
      }
      next()
    })
  },
})

// Legacy URL equity: Jekyll-era links keep working. Post redirects are
// generated from the migrated filenames themselves (no hand-typed slugs).
// Old www.ribose.com paths verified via archive.org (CDX). Blog posts were
// /blog/YYYY/slug; sections map to their new homes.
const legacyBlog = JSON.parse(fs.readFileSync(path.join(root, 'data/legacy-blog-redirects.json'), 'utf8'))
const legacySections = {
  '/software': '/technologies',
  '/projects': '/technologies',
}
// Jekyll emitted one page per project at /projects/<name>/index/ (the
// collection's :path permalink). All 16 carried over to same-id suites in
// the registry; the trailing-slash form is handled by the static host's
// directory normalisation.
const projectRedirects = {
  '/projects/capsium/index': '/technologies/capsium',
  '/projects/confium/index': '/technologies/confium',
  '/projects/cryptode/index': '/technologies/cryptode',
  '/projects/fontist/index': '/technologies/fontist',
  '/projects/glossarist/index': '/technologies/glossarist',
  '/projects/interscript/index': '/technologies/interscript',
  '/projects/lutaml/index': '/technologies/lutaml',
  '/projects/metanorma/index': '/technologies/metanorma',
  '/projects/nereon/index': '/technologies/nereon',
  '/projects/paneron/index': '/technologies/paneron',
  '/projects/parsanol/index': '/technologies/parsanol',
  '/projects/plurimath/index': '/technologies/plurimath',
  '/projects/relaton/index': '/technologies/relaton',
  '/projects/riffol/index': '/technologies/riffol',
  '/projects/rnp/index': '/technologies/rnp',
  '/projects/tebako/index': '/technologies/tebako',
}
// The generated /blog/<date>/<slug> redirects use the filename date, but
// these five posts were published under their frontmatter date (and Jekyll
// slugified the colon in the BS 202000:2022 slug to a hyphen). Keep the
// date each post actually shipped with pointing at its Astro URL.
const frontmatterDatedPosts = {
  '/blog/2015-05-19/ribose-update-new-poll-capp': '/news/2015-06-18-ribose-update-new-poll-capp',
  '/blog/2016-09-25/ribose-achieves-cloud-industry-s-first-kitemark-for-secure-digital-transactions': '/news/2016-10-04-ribose-achieves-cloud-industry-s-first-kitemark-for-secure-digital-transactions',
  '/blog/2016-09-28/ribose-named-best-new-collaboration-service-best-new-social-business-solution-and-best-social-coll': '/news/2016-10-04-ribose-named-best-new-collaboration-service-best-new-social-business-solution-and-best-social-coll',
  '/blog/2021-01-07/ribose-deployed-bibxml-service-in-aws-eks-fargate': '/news/2022-01-07-ribose-deployed-bibxml-service-in-aws-eks-fargate',
  '/blog/2022-12-13/ribose-achieves-continued-verified-compliance-to-bs-202000-2022-through-annual-assessment-program-with-bsi-pacific-limited': '/news/2022-12-13-ribose-achieves-continued-verified-compliance-to-bs-202000:2022-through-annual-assessment-program-with-bsi-pacific-limited',
}
const postRedirects = { ...legacyBlog, ...legacySections }
for (const [dir, prefix, targetPrefix] of [
  ['src/content/posts', '/blog', '/news'],
  ['src/content/posts-zh-hant', '/zh-hant/blog', '/news/zh-hant'],
]) {
  const dirPath = path.join(root, dir)
  if (!fs.existsSync(dirPath)) continue
  for (const file of fs.readdirSync(dirPath)) {
    const base = file.replace(/\.adoc$/, '')
    const date = base.slice(0, 10)
    const rest = base.slice(11)
    postRedirects[`${prefix}/${date}/${rest}`] = `${targetPrefix}/${date}-${rest}`
    postRedirects[`/news/${date}/${rest}`] = `/news/${date}-${rest}`
    if (dir === 'src/content/posts-zh-hant') {
      postRedirects[`/news/zh-hant/${date}/${rest}`] = `/news/zh-hant/${date}-${rest}`
    }
  }
}

// Duplicate posts merged into a single surviving story (see
// data/merged-post-redirects.json): the retired post's URL, its date-form
// URL, its old /blog/ URL and any earlier legacy redirect that pointed at
// it all resolve to the survivor.
const mergedPosts = buildMergedPostRedirects(
  JSON.parse(fs.readFileSync(path.join(root, 'data/merged-post-redirects.json'), 'utf8')),
)
const mergedPostRedirects = mergedPosts.redirects
for (const map of [postRedirects, frontmatterDatedPosts]) {
  for (const [from, to] of Object.entries(map)) {
    const survivor = mergedPosts.targets.get(to)
    if (survivor) map[from] = survivor
  }
}

// Wire article media lives inside the published bundle next to each item;
// the hub serves that artifact tree under /news-data so wire pages resolve
// the /news-data/articles/... media hrefs (see LocalWireReader).
const wireArticleAssets = () => ({
  name: 'wire-article-assets',
  hooks: {
    'astro:build:done': ({ dir }) => {
      const src = path.join(root, 'node_modules/@riboseinc/wire/publish/articles')
      if (!fs.existsSync(src)) return
      const dest = path.join(fileURLToPath(dir), 'news-data/articles')
      fs.mkdirSync(path.dirname(dest), { recursive: true })
      fs.cpSync(src, dest, { recursive: true })
    },
  },
})

export default defineConfig({
  site: 'https://www.ribose.com',
  prefetch: { prefetchAll: true, defaultStrategy: 'viewport' },
  output: 'static',
  trailingSlash: 'never',
  integrations: [vue(), sitemap({ serialize: sitemapLastmod }), wireArticleAssets()],
  i18n: {
    defaultLocale: 'en',
    locales: ['en', 'fr', 'ja', 'zh-hant', 'zh-hans'],
    routing: { prefixDefaultLocale: false },
  },
  redirects: {
    '/security/feedback': '/security',
    '/about': '/company',
    '/public_feedback': '/feedback',
    '/advisories': '/security/advisories',
    '/advisories/ra-2021-05-30': '/security/advisories/ra-2021-05-30',
    '/advisories/ra-2023-04-11': '/security/advisories/ra-2023-04-11',
    '/advisories/ra-2025-11-20': '/security/advisories/ra-2025-11-20',
    '/careers': '/company',
    '/people': '/company',
    '/commitments': '/company',
    '/features': '/technologies',
    '/developers': '/technologies',
    // The Jekyll specs collection was never populated in this repo (its
    // documents lived in _projects/**/_specs, excluded from the hub tree);
    // the current home for the standards work is the technologies directory.
    '/specs': '/technologies',
    '/security/hall_of_fame': '/security/hall-of-fame',
    '/terms': '/tos',
    '/blog': '/news',
    ...postRedirects,
    ...projectRedirects,
    ...frontmatterDatedPosts,
    ...mergedPostRedirects,
  },
  // Hash-based CSP (issue #296). Astro emits a per-page
  // <meta http-equiv="content-security-policy"> carrying SHA-256 hashes for
  // the scripts and styles it renders. Note that Astro does not hash
  // `is:inline` scripts, so the site ships no inline scripts: the theme
  // bootstrap is an external same-origin classic script
  // (public/js/theme-init.js) and every other script is a processed module
  // that Astro hashes. public/_headers deliberately carries no
  // default-src/script-src/style-src because multiple policies intersect and
  // the header policy would block the hashed inline scripts. frame-ancestors
  // is ignored in meta CSP, so the header carries it (alongside the
  // non-hashed directives below).
  security: {
    csp: {
      algorithm: 'SHA-256',
      directives: [
        "default-src 'self'",
        "img-src 'self' data: https:",
        "font-src 'self'",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        'upgrade-insecure-requests',
      ],
      // 'wasm-unsafe-eval' is required by Pagefind's WebAssembly search runtime.
      scriptDirective: {
        resources: ["'self'", "'wasm-unsafe-eval'"],
      },
      // Documented inline-style exception: inline style="..." attributes
      // (syntax-highlighting colour variables, AsciiDoc table alignment) and
      // the ClientRouter transition <style> elements Astro emits without a
      // hash cannot be covered by hashes, so style-src keeps 'unsafe-inline'.
      styleDirective: {
        resources: ["'self'", "'unsafe-inline'"],
      },
    },
  },
  vite: {
    plugins: [tailwindcss(), pagefindDevProxy()],
    // Keep every Astro-compiled <script> as an external /_astro/*.js module.
    // Inlined module scripts make ClientRouter insert a data: module probe,
    // which the script-src policy (script-src 'self' + hashes) blocks and
    // logs as a violation on every client-side navigation.
    build: { assetsInlineLimit: 0 },
  },
})
