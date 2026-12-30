// XML serialisation helpers shared by the Atom and NewsML-G2 feed builders.

export const escapeXml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Normalise an ISO date (YYYY-MM-DD) or datetime to an RFC 3339 UTC stamp.
 * Feed timestamps must carry a time offset; day-granular dates become
 * midnight UTC so repeated builds over the same index stay byte-identical. */
export const xmlDate = (date: string): string => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) return `${date}T00:00:00Z`
  const ms = Date.parse(date)
  return Number.isNaN(ms) ? date : new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
}
