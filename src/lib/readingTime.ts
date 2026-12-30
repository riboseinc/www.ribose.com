// Prose reading time for articles and news cards: strip markup, count
// words, divide by an average reading speed, round up with a floor of
// one minute.
import { htmlToText } from './htmlText'

export const WORDS_PER_MINUTE = 200

// Han, kana and Hangul are written without inter-word spaces; counting
// each character as a word keeps CJK editions from reading as "1 min".
const CJK_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/g
const WORD_RE = /[\p{L}\p{N}\p{M}]+/gu

/** Words in plain text: whitespace-free runs plus one per CJK character. */
export const countWords = (text: string): number => {
  const cjk = (text.match(CJK_RE) ?? []).length
  const rest = text.replace(CJK_RE, ' ')
  const words = (rest.match(WORD_RE) ?? []).length
  return cjk + words
}

/** Whole minutes for a word count (~200 wpm), never less than 1. */
export const minutesForWords = (words: number, wpm: number = WORDS_PER_MINUTE): number =>
  Math.max(1, Math.ceil(words / wpm))

/** Reading time of rendered article HTML, in whole minutes (min 1). */
export const readingMinutes = (html: string, wpm: number = WORDS_PER_MINUTE): number =>
  minutesForWords(countWords(htmlToText(html)), wpm)

/** "N min read" as displayed on articles and news cards. */
export const readingTimeLabel = (minutes: number): string => `${minutes} min read`

/** Reading time of rendered article HTML as the display label. */
export const readingTime = (html: string, wpm: number = WORDS_PER_MINUTE): string =>
  readingTimeLabel(readingMinutes(html, wpm))
