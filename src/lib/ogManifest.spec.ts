import { describe, expect, it } from 'vitest'
import { formatOgDate, plainText } from './ogManifest'

describe('plainText', () => {
  it('strips markup and decodes entities once', () => {
    expect(plainText('<p>Hello <b>world</b></p>')).toBe('Hello world')
    expect(plainText('R&amp;D &mdash; &quot;quoted&quot;')).toBe('R&D &mdash; "quoted"')
    expect(plainText('&amp;lt; stays literal')).toBe('&lt; stays literal')
    expect(plainText('  spaced\n\ttext  ')).toBe('spaced text')
  })
})

describe('formatOgDate', () => {
  it('formats an ISO date for the card footer', () => {
    expect(formatOgDate('2026-12-31')).toBe('31 December 2026')
    expect(formatOgDate('2026-01-05')).toBe('5 January 2026')
  })

  it('returns the input when the date is malformed', () => {
    expect(formatOgDate('not-a-date')).toBe('not-a-date')
  })
})
