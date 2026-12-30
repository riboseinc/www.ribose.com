#!/usr/bin/env node
// Post-build Open Graph card generator (#281).
//
// The Astro build emits /og-manifest.json (src/pages/og-manifest.json.ts):
// one entry per page that gets its own 1200x630 card — news stories, origin
// hubs, suites, platforms and the standalone hub pages. This script renders
// each card with satori (HTML-like layout -> SVG) and resvg (SVG -> PNG),
// writes it under dist/og/, and removes the manifest so it never ships.
// Deterministic: the same manifest renders byte-identical cards.
//
// Chained into `npm run build` after `astro build`.

import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import satori from 'satori'
import { Resvg } from '@resvg/resvg-js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

export const OG_WIDTH = 1200
export const OG_HEIGHT = 630

const COLORS = {
  ink: '#0d1117',
  cyan: '#05c7df',
  paper: '#fcfcfa',
  body: '#b3bfcc',
  meta: '#d5dce4',
  muted: '#7d8b9c',
  panel: '#101b28',
}

// resvg loads the machine's system fonts for every Resvg instance by
// default (~300 ms each). Satori outlines all text as SVG paths, so the
// renderer needs no fonts at all — disabling that is the difference between
// a 4-minute and a ~20-second card run.
const RESVG_OPTIONS = {
  fitTo: { mode: 'width', value: OG_WIDTH },
  font: { loadSystemFonts: false },
}

const dataUri = (buf, mime) => `data:${mime};base64,${buf.toString('base64')}`

const MIME = {
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
}

const svgAspect = (text) => {
  const viewBox = text.match(/viewBox\s*=\s*["']\s*[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)\s*["']/)
  if (viewBox) {
    const w = Number(viewBox[1])
    const h = Number(viewBox[2])
    if (w > 0 && h > 0) return w / h
  }
  const width = text.match(/\bwidth\s*=\s*["']([\d.]+)/)
  const height = text.match(/\bheight\s*=\s*["']([\d.]+)/)
  if (width && height) {
    const w = Number(width[1])
    const h = Number(height[1])
    if (w > 0 && h > 0) return w / h
  }
  return 1
}

const loadFonts = (dir) => {
  const defs = [
    { file: 'SourceSans3-Regular.ttf', weight: 400 },
    { file: 'SourceSans3-Semibold.ttf', weight: 600 },
    { file: 'SourceSans3-Bold.ttf', weight: 700 },
  ]
  return defs.map(({ file, weight }) => ({
    name: 'Source Sans 3',
    data: readFileSync(join(dir, file)),
    weight,
    style: 'normal',
  }))
}

/** Title size and line budget so long headlines stay inside the card. */
export const titleMetrics = (title) => {
  const n = title.length
  if (n <= 30) return { size: 84, lines: 2 }
  if (n <= 55) return { size: 70, lines: 3 }
  if (n <= 95) return { size: 58, lines: 3 }
  if (n <= 140) return { size: 48, lines: 4 }
  return { size: 40, lines: 4 }
}

const initialOf = (text) => (text.trim().match(/[A-Za-z0-9]/)?.[0] ?? '#').toUpperCase()

const createAssetCache = (publicDir, fontFiles) => {
  const cache = new Map()
  const rasterOptions = {
    font: {
      loadSystemFonts: false,
      fontFiles,
      defaultFontFamily: 'Source Sans 3',
    },
  }
  return (publicPath) => {
    if (!publicPath || !publicPath.startsWith('/') || publicPath.includes('..')) return null
    if (cache.has(publicPath)) return cache.get(publicPath)
    const abs = join(publicDir, publicPath)
    if (!existsSync(abs)) {
      cache.set(publicPath, null)
      return null
    }
    const ext = publicPath.slice(publicPath.lastIndexOf('.')).toLowerCase()
    const mime = MIME[ext]
    if (!mime) {
      cache.set(publicPath, null)
      return null
    }
    const buf = readFileSync(abs)
    let asset
    if (ext === '.svg') {
      const text = buf.toString('utf8')
      const aspect = svgAspect(text)
      // resvg does not pass its font database down to SVG images embedded
      // in an outer SVG, so marks whose letters are <text> elements would
      // lose them; rasterize those once here (with the fonts loaded) and
      // embed the PNG instead. Pure-path marks stay vector.
      if (/<text[\s>]/.test(text)) {
        const png = new Resvg(text, {
          ...rasterOptions,
          fitTo: { mode: 'width', value: Math.max(160, Math.round(160 * Math.max(1, aspect))) },
        }).render().asPng()
        asset = { src: dataUri(png, 'image/png'), aspect }
      } else {
        asset = { src: dataUri(buf, mime), aspect }
      }
    } else {
      asset = { src: dataUri(buf, mime), aspect: 1 }
    }
    cache.set(publicPath, asset)
    return asset
  }
}

const markTile = (card, assetOf, size) => {
  const asset = assetOf(card.mark)
  if (asset) {
    const box = Math.round(size * 0.68)
    const wide = asset.aspect >= 1
    const width = Math.round(wide ? box : box * asset.aspect)
    const height = Math.round(wide ? box / asset.aspect : box)
    return {
      type: 'div',
      props: {
        style: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: `${size}px`,
          height: `${size}px`,
          flexShrink: 0,
          borderRadius: `${Math.round(size * 0.24)}px`,
          background: COLORS.paper,
        },
        children: [
          { type: 'img', props: { src: asset.src, width, height } },
        ],
      },
    }
  }
  return {
    type: 'div',
    props: {
      style: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: `${size}px`,
        height: `${size}px`,
        flexShrink: 0,
        borderRadius: `${Math.round(size * 0.24)}px`,
        background: COLORS.paper,
        color: COLORS.ink,
        fontSize: `${Math.round(size * 0.44)}px`,
        fontWeight: 700,
      },
      children: initialOf(card.kicker || card.title),
    },
  }
}

const clamped = {
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
}

/** Build the satori element tree for one manifest card. */
export const cardTree = (card, assets) => {
  const title = card.title
  const { size: titleSize, lines: titleLines } = titleMetrics(title)
  const showSubtitle = Boolean(card.subtitle) && title.length <= 120
  const subtitleLines = title.length > 70 || (card.subtitle?.length ?? 0) > 120 ? 1 : 2
  const mark = markTile(card, assets.assetOf, card.kind === 'suite' || card.kind === 'platform' ? 64 : 56)

  const kicker = {
    type: 'div',
    props: {
      style: { display: 'flex', alignItems: 'center', gap: '18px' },
      children: [
        mark,
        {
          type: 'div',
          props: {
            style: {
              fontSize: '28px',
              fontWeight: 600,
              letterSpacing: '0.01em',
              color: COLORS.cyan,
              ...clamped,
              WebkitLineClamp: 1,
            },
            children: card.kicker,
          },
        },
      ],
    },
  }

  const titleEl = {
    type: 'div',
    props: {
      style: {
        fontSize: `${titleSize}px`,
        fontWeight: 700,
        lineHeight: 1.08,
        letterSpacing: '-0.015em',
        color: COLORS.paper,
        marginTop: '26px',
        ...clamped,
        WebkitLineClamp: titleLines,
      },
      children: title,
    },
  }

  const bodyChildren = [kicker, titleEl]
  if (showSubtitle) {
    bodyChildren.push({
      type: 'div',
      props: {
        style: {
          fontSize: '29px',
          fontWeight: 400,
          lineHeight: 1.35,
          color: COLORS.body,
          marginTop: '20px',
          ...clamped,
          WebkitLineClamp: subtitleLines,
        },
        children: card.subtitle,
      },
    })
  }

  const footerChildren = [
    {
      type: 'div',
      props: { style: { width: '64px', height: '4px', borderRadius: '2px', background: COLORS.cyan, flexShrink: 0 } },
    },
  ]
  if (card.meta) {
    footerChildren.push({
      type: 'div',
      props: {
        style: { fontSize: '24px', fontWeight: 600, color: COLORS.meta, ...clamped, WebkitLineClamp: 1 },
        children: card.meta,
      },
    })
  }
  footerChildren.push({
    type: 'div',
    props: {
      style: { marginLeft: 'auto', fontSize: '22px', fontWeight: 400, color: COLORS.muted, flexShrink: 0 },
      children: 'www.ribose.com',
    },
  })

  return {
    type: 'div',
    props: {
      style: {
        position: 'relative',
        display: 'flex',
        width: `${OG_WIDTH}px`,
        height: `${OG_HEIGHT}px`,
        background: COLORS.ink,
        fontFamily: 'Source Sans 3',
        color: COLORS.paper,
      },
      children: [
        {
          type: 'div',
          props: {
            style: {
              position: 'absolute',
              top: 0,
              left: 0,
              width: '10px',
              height: `${OG_HEIGHT}px`,
              background: COLORS.cyan,
            },
          },
        },
        {
          type: 'div',
          props: {
            style: {
              position: 'absolute',
              right: 0,
              bottom: 0,
              width: '390px',
              height: '210px',
              background: COLORS.panel,
            },
          },
        },
        {
          type: 'div',
          props: {
            style: {
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              width: '100%',
              height: '100%',
              padding: '56px 72px',
              boxSizing: 'border-box',
            },
            children: [
              {
                type: 'div',
                props: {
                  style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
                  children: [
                    { type: 'img', props: { src: assets.logo, width: 172, height: 43 } },
                    {
                      type: 'div',
                      props: {
                        style: {
                          fontSize: '20px',
                          fontWeight: 600,
                          letterSpacing: '0.14em',
                          textTransform: 'uppercase',
                          color: COLORS.muted,
                          border: '1px solid rgba(255,255,255,0.18)',
                          borderRadius: '999px',
                          padding: '9px 22px',
                          flexShrink: 0,
                        },
                        children: card.badge,
                      },
                    },
                  ],
                },
              },
              {
                type: 'div',
                props: {
                  style: {
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'center',
                    flex: 1,
                    minHeight: 0,
                    paddingBottom: '8px',
                  },
                  children: bodyChildren,
                },
              },
              {
                type: 'div',
                props: {
                  style: { display: 'flex', alignItems: 'center', gap: '18px' },
                  children: footerChildren,
                },
              },
            ],
          },
        },
      ],
    },
  }
}

export const renderCard = async (card, assets, fonts) => {
  const svg = await satori(cardTree(card, assets), {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    fonts,
  })
  return new Resvg(svg, RESVG_OPTIONS).render().asPng()
}

export const emitOg = async ({ root = ROOT } = {}) => {
  const distDir = join(root, 'dist')
  const manifestPath = join(distDir, 'og-manifest.json')
  if (!existsSync(manifestPath)) {
    throw new Error(`emit-og: no manifest at ${manifestPath} (run astro build first)`)
  }
  const started = Date.now()
  const { cards } = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const fontDir = join(root, 'assets', 'fonts')
  const fonts = loadFonts(fontDir)
  const fontFiles = ['Regular', 'Semibold', 'Bold'].map((w) => join(fontDir, `SourceSans3-${w}.ttf`))
  const assetOf = createAssetCache(join(root, 'public'), fontFiles)
  const logo = assetOf('/brand/ribose-logo-white.svg')
  if (!logo) throw new Error('emit-og: missing /brand/ribose-logo-white.svg')
  const assets = {
    assetOf,
    logo: logo.src,
  }

  let bytes = 0
  for (const card of cards) {
    if (!card.image.startsWith('/og/') || card.image.includes('..')) {
      throw new Error(`emit-og: refusing to write outside /og/: ${card.image}`)
    }
    const png = await renderCard(card, assets, fonts)
    const target = join(distDir, card.image)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, png)
    bytes += png.length
  }

  unlinkSync(manifestPath)
  const seconds = ((Date.now() - started) / 1000).toFixed(1)
  const mb = (bytes / (1024 * 1024)).toFixed(1)
  console.log(`[og] rendered ${cards.length} cards (${mb} MiB) in ${seconds}s`)
  return { count: cards.length, bytes, seconds: Number(seconds) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(isAbsolute(process.argv[1]) ? process.argv[1] : resolve(process.argv[1])).href) {
  emitOg().catch((err) => {
    console.error(err.message ?? err)
    process.exit(1)
  })
}
