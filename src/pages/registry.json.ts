// /registry.json — machine-readable snapshot of suites, platforms, and domains.
import { registryJson } from '../lib/registrySnapshot'
import type { APIRoute } from 'astro'

export const GET: APIRoute = () =>
  new Response(registryJson(), {
    headers: { 'Content-Type': 'application/json' },
  })
