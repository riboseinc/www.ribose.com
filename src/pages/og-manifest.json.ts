// /og-manifest.json — build-time input for the Open Graph image generator
// (scripts/emit-og.mjs). Astro writes it into dist/ during the static build;
// the generator consumes it and deletes it before deploy, so it never ships.
import type { APIRoute } from 'astro'
import { ogManifest } from '../lib/ogManifest'

export const GET: APIRoute = async () =>
  new Response(JSON.stringify(await ogManifest(), null, 2) + '\n', {
    headers: { 'Content-Type': 'application/json' },
  })
