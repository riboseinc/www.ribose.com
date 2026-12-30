import { describe, expect, it } from 'vitest'
import { decodeEntities, htmlToText } from './htmlText'

describe('decodeEntities', () => {
  it('decodes named and numeric references', () => {
    expect(decodeEntities('Ribose&#8217;s &amp; &ldquo;RNP&rdquo;')).toBe('Ribose’s & “RNP”')
    expect(decodeEntities('&#x2014;&nbsp;&lt;tag&gt;')).toBe('— <tag>')
  })

  it('leaves unknown or malformed references untouched', () => {
    expect(decodeEntities('&notanentity; &#xZZ; & plain')).toBe('&notanentity; &#xZZ; & plain')
  })
})

describe('htmlToText', () => {
  it('strips tags, scripts, styles and comments and collapses whitespace', () => {
    expect(htmlToText('<p>Hello   <strong>world</strong></p>\n<script>alert(1)</script><style>p{}</style><!-- note -->')).toBe('Hello world')
  })
})
