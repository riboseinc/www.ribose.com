import { describe, expect, it } from 'vitest'
import { navItems } from './nav'
import { locales, t } from './i18n'
import { legalPages } from './pages'

// Information architecture: Customers / Community / Company are distinct
// destinations, and every locale can name them.
describe('navigation', () => {
  it('orders the primary sections: platforms, open source, customers, community, news, company, security', () => {
    expect(navItems.map((n) => n.href)).toEqual([
      '/platforms', '/technologies', '/customers', '/community', '/news', '/company', '/security',
    ])
  })

  it('labels the open-source portfolio honestly', () => {
    expect(t('nav.technologies', 'en')).toBe('Open source')
  })

  it('every locale names Community without falling back to the key', () => {
    for (const locale of locales) {
      expect(t('nav.community', locale)).not.toBe('nav.community')
      expect(t('nav.community', locale).length).toBeGreaterThan(1)
    }
  })
})

describe('retired pages', () => {
  it('/about is folded into /company', () => {
    expect(legalPages().map((p) => p.slug)).not.toContain('about')
  })
})
