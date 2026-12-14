export interface ProvenanceRecord {
  status: 'signed' | 'unsigned' | 'unverifiable'
  signer?: string
  keyId?: string
  signedAt?: string
  reason?: string
}

export interface ProvenanceView {
  state: 'signed' | 'unsigned' | 'unverifiable'
  badge: string
  summary: string
  signer?: string
  keyId?: string
  detail?: string
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function formatProvenance(provenance?: ProvenanceRecord): ProvenanceView {
  if (!provenance || provenance.status === 'unsigned') {
    const reason = provenance?.reason?.trim() || undefined
    return {
      state: 'unsigned',
      badge: 'Unsigned',
      summary: 'Unsigned article',
      ...(reason ? { detail: reason } : {}),
    }
  }

  const signer = provenance.signer?.trim() || undefined
  const keyId = provenance.keyId?.trim() || undefined
  const signedAt = provenance.signedAt?.trim() || undefined
  const reason = provenance.reason?.trim() || undefined

  if (provenance.status === 'signed') {
    const parts: string[] = []
    if (keyId) parts.push(`Key ID: ${keyId}`)
    if (signedAt) parts.push(`Signed at ${signedAt}`)
    return {
      state: 'signed',
      badge: 'Signed',
      summary: signer ? `Signed by ${signer}` : 'Signed',
      ...(signer ? { signer } : {}),
      ...(keyId ? { keyId } : {}),
      ...(parts.length > 0 ? { detail: parts.join(' · ') } : {}),
    }
  }

  const parts: string[] = []
  if (signer) parts.push(`Signer: ${signer}`)
  if (keyId) parts.push(`Key ID: ${keyId}`)
  if (reason) parts.push(`Reason: ${reason}`)
  return {
    state: 'unverifiable',
    badge: 'Unverifiable',
    summary: 'Signature could not be verified',
    ...(signer ? { signer } : {}),
    ...(keyId ? { keyId } : {}),
    ...(parts.length > 0 ? { detail: parts.join(' · ') } : {}),
  }
}

const BADGE_CLASSES: Record<ProvenanceView['state'], string> = {
  signed: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  unverifiable: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  unsigned: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
}

export function renderProvenanceHtml(provenance?: ProvenanceRecord): string {
  const view = formatProvenance(provenance)
  const badgeClass = BADGE_CLASSES[view.state]
  const detailHtml = view.detail
    ? `<p class="mt-1.5 text-xs text-slate-600 dark:text-slate-400">${escapeHtml(view.detail)}</p>`
    : ''

  return `<aside class="mt-8 max-w-2xl rounded-2xl border border-line bg-white p-4 text-sm dark:border-slate-800 dark:bg-ink-2" aria-label="Article provenance" data-provenance="${escapeHtml(view.state)}" data-signer="${escapeHtml(view.signer ?? '')}"><div class="flex flex-wrap items-center gap-2.5"><span class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeClass}">${escapeHtml(view.badge)}</span><span class="font-medium text-ink dark:text-slate-100">${escapeHtml(view.summary)}</span></div>${detailHtml}</aside>`
}
