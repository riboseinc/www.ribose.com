// /llms.txt — the site index for LLM agents (llmstxt.org).
import { llmsTxt } from '../lib/llmsTxt'
import type { APIRoute } from 'astro'

export const GET: APIRoute = () =>
  new Response(llmsTxt(), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
