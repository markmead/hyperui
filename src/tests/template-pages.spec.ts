import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { test, expect } from './fixtures'

const TEMPLATES_DIR = 'public/examples/templates'

test.describe('Template pages', () => {
  test('show the checks every template passes', async ({ page }) => {
    await page.goto('/components/templates/saas-landing-page')

    await expect(page.getByRole('list', { name: 'Checks' }).getByRole('listitem')).toHaveText([
      'WCAG 2.1 AA checked',
      'Keyboard tested',
      'Right-to-left ready',
    ])
  })

  test('template cards count pages, and cards in a row line up', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/components/templates')

    const cards = page.locator('a[href^="/components/templates/"]:has(img)')

    await expect(cards.filter({ hasText: 'Analytics Dashboard' })).toContainText('5 pages')
    await expect(cards.filter({ hasText: 'Developer Tool Landing Page' })).toContainText('1 page')
    await expect(cards.filter({ hasText: 'components' })).toHaveCount(0)

    const heightsByRow = new Map<number, Set<number>>()

    for (const card of await cards.all()) {
      const box = await card.boundingBox()

      if (box) {
        const row = heightsByRow.get(Math.round(box.y)) ?? new Set()

        heightsByRow.set(Math.round(box.y), row.add(Math.round(box.height)))
      }
    }

    for (const heights of heightsByRow.values()) {
      expect(heights.size).toBe(1)
    }
  })

  test('component pages do not show the template checks', async ({ page }) => {
    await page.goto('/components/marketing/pricing')

    await expect(page.getByRole('list', { name: 'Checks' })).toHaveCount(0)
  })

  test('Copy for AI tells agents what to wire up and what to keep', async ({ page }) => {
    await page.goto('/components/templates/developer-tool')

    const header = await page.locator('preview-copy').first().getAttribute('data-ai-header')

    expect(header).toContain('Links, buttons and forms are placeholders')
    expect(header).toContain('the skip link and the keyboard handling')
    expect(header).toContain('logical utilities')
  })

  test('Copy for AI on components leaves the template notes out', async ({ page }) => {
    await page.goto('/components/marketing/pricing')

    const header = await page.locator('preview-copy').first().getAttribute('data-ai-header')

    expect(header).toContain('Tailwind CSS v4')
    expect(header).not.toContain('placeholders')
  })

  test('Copy for AI on components asks agents to keep accessibility and RTL', async ({ page }) => {
    await page.goto('/components/marketing/pricing')

    const header = await page.locator('preview-copy').first().getAttribute('data-ai-header')

    expect(header).toContain('Keep the accessibility behaviour')
    expect(header).toContain('logical utilities')
    // Pricing has dark files, so there's no note about adding dark mode.
    expect(header).not.toContain('There is no dark version')
  })

  test('Copy for AI says when a component has no dark version', async ({ page }) => {
    await page.goto('/components/application/grids')

    const header = await page.locator('preview-copy').first().getAttribute('data-ai-header')

    expect(header).toContain('There is no dark version of this component')
  })
})

// "Right-to-left ready" holds only while templates avoid physical left and
// right utilities. Runs in Node, so one browser is enough.
test('templates use logical utilities, not left and right ones', ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'Node-only check')

  const physical =
    /(?<![\w:./-])(?:[a-z*-]+:)*-?(?:pl|pr|ml|mr|left|right|border-l|border-r|rounded-l|rounded-r|rounded-tl|rounded-tr|rounded-bl|rounded-br)-[\w./[\]]+|(?<![\w:./-])(?:[a-z*-]+:)*(?:text-left|text-right|border-l|border-r)(?![\w./-])/g

  const findings: string[] = []

  for (const slug of readdirSync(TEMPLATES_DIR)) {
    for (const file of readdirSync(join(TEMPLATES_DIR, slug))) {
      const html = readFileSync(join(TEMPLATES_DIR, slug, file), 'utf8')

      for (const [, classes = ''] of html.matchAll(/class="([^"]*)"/g)) {
        for (const match of classes.matchAll(physical)) {
          // ltr: and rtl: variants are direction-aware already.
          if (!/(^|:)(ltr|rtl):/.test(match[0])) {
            findings.push(`${slug}/${file}: ${match[0]}`)
          }
        }
      }
    }
  }

  expect(findings).toEqual([])
})

// WCAG 1.4.10 Reflow: at 320px wide (400% zoom) a page must not scroll
// sideways. Code blocks and tables scroll inside their own region instead.
test.describe('Templates reflow at 320px', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Reflow check runs in Chromium')

  const files = readdirSync(TEMPLATES_DIR).flatMap((slug) =>
    readdirSync(join(TEMPLATES_DIR, slug)).map((file) => `${slug}/${file}`),
  )

  for (const file of files) {
    test(file, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 800 })
      await page.goto(`/examples/templates/${file}`)

      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
    })
  }
})
