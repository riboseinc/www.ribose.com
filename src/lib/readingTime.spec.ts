import { describe, expect, it } from 'vitest'
import { countWords, minutesForWords, readingMinutes, readingTime, readingTimeLabel } from './readingTime'

describe('countWords', () => {
  it('counts plain words', () => {
    expect(countWords('Ribose builds open infrastructure for the standards world')).toBe(8)
  })

  it('counts each CJK character as a word and ignores punctuation', () => {
    expect(countWords('擎威 Ribose 現已進入私人測試階段。')).toBe(2 + 11)
  })
})

describe('readingMinutes', () => {
  it('strips markup before counting', () => {
    const html = `<div class="paragraph"><p>${'word '.repeat(200)}</p></div>`
    expect(readingMinutes(html)).toBe(1)
  })

  it('rounds up and never drops below one minute', () => {
    expect(readingMinutes('<p>Short note.</p>')).toBe(1)
    expect(readingMinutes(`<p>${'word '.repeat(201)}</p>`)).toBe(2)
    expect(readingMinutes(`<p>${'word '.repeat(600)}</p>`)).toBe(3)
    expect(readingMinutes('')).toBe(1)
  })

  it('ignores scripts, styles and comments', () => {
    expect(readingMinutes(`<p>${'word '.repeat(100)}</p><script>${'word '.repeat(5000)}</script>`)).toBe(1)
  })
})

describe('minutesForWords', () => {
  it('accepts a custom reading speed', () => {
    expect(minutesForWords(300, 100)).toBe(3)
    expect(minutesForWords(0)).toBe(1)
  })
})

describe('readingTimeLabel', () => {
  it('formats the display label', () => {
    expect(readingTimeLabel(4)).toBe('4 min read')
    expect(readingTime('<p>Short note.</p>')).toBe('1 min read')
  })
})
