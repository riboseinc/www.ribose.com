// Hamburger e2e: the menu button exists and works on narrow screens; on
// desktop the inline primary nav shows and the hamburger stays hidden.
import { chromium } from 'playwright'

const BASE = process.env.E2E_BASE || 'http://localhost:4321'
const browser = await chromium.launch()
let failures = 0

// narrow screens: the hamburger is the nav
for (const viewport of [{ width: 375, height: 720 }, { width: 700, height: 900 }]) {
  const page = await browser.newPage({ viewport })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(BASE + '/news/', { waitUntil: 'networkidle' })

  const before = await page.evaluate(() => {
    const b = document.getElementById('menu-toggle')
    return b ? getComputedStyle(b).display : 'MISSING'
  })
  await page.click('#menu-toggle')
  await page.waitForTimeout(250)
  const open = await page.evaluate(() => {
    const n = document.getElementById('mobile-nav')
    return n && !n.classList.contains('hidden') && getComputedStyle(n).display !== 'none'
  })
  await page.click('#menu-toggle')
  await page.waitForTimeout(250)
  const closed = await page.evaluate(() => {
    const n = document.getElementById('mobile-nav')
    return n && n.classList.contains('hidden')
  })

  const ok = before !== 'none' && before !== 'MISSING' && open && closed && errors.length === 0
  console.log(`${viewport.width}px: button display=${before} open=${open} close=${closed} errors=${errors.length} → ${ok ? 'PASS' : 'FAIL'}`)
  if (!ok) failures++
  await page.close()
}

// desktop: inline nav visible, hamburger hidden
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  await page.goto(BASE + '/news/', { waitUntil: 'networkidle' })
  const v = await page.evaluate(() => ({
    burger: getComputedStyle(document.getElementById('menu-toggle')).display,
    inline: getComputedStyle(document.querySelector('nav[aria-label="Primary"]')).display,
  }))
  const ok = v.burger === 'none' && v.inline !== 'none'
  console.log(`1280px: burger=${v.burger} inline-nav=${v.inline} → ${ok ? 'PASS' : 'FAIL'}`)
  if (!ok) failures++
  await page.close()
}

await browser.close()
process.exit(failures ? 1 : 0)
