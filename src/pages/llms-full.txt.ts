// /llms-full.txt — the site in depth, as one plain-text document.
import { llmsFullTxt } from '../lib/llmsTxt'
import type { APIRoute } from 'astro'

export const GET: APIRoute = () =>
  new Response(llmsFullTxt(), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
