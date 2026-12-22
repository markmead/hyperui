import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

import AxeBuilder from '@axe-core/playwright'
import { test, expect, type Page } from './fixtures'

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
const EXAMPLES_DIR = 'public/examples'

// Examples are scanned at a desktop and a phone width. Some rules, like
// `scrollable-region-focusable`, only fire once content overflows its box.
const EXAMPLE_WIDTHS = [1280, 390]

const SITE_PAGES = [
  '/',
  '/components/application',
  '/components/marketing',
  '/components/templates',
  '/components/marketing/footers',
  '/components/templates/storefront',
  '/faqs',
  '/ai',
  '/tailwind-plus-alternative',
]

/**
 * `pnpm test:a11y:diff` (and `pnpm test`) only checks what changed against
 * main: committed, staged, unstaged and untracked files. `pnpm test:a11y`
 * (A11Y_ALL=1) checks everything, and so does a change to the shared
 * component CSS.
 */
function changedFiles(): string[] | null {
  const git = (...args: string[]) =>
    execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      .split('\n')
      .filter(Boolean)

  for (const base of ['origin/main', 'main']) {
    try {
      const [mergeBase] = git('merge-base', 'HEAD', base)

      return [
        ...git('diff', '--name-only', mergeBase!),
        ...git('ls-files', '--others', '--exclude-standard'),
      ]
    } catch {
      continue
    }
  }

  return null
}

const changed = process.env.A11Y_ALL === '1' ? null : changedFiles()
const isFullSweep = changed === null || changed.includes('src/styles/component.css')

const isChecked = (path: string) => isFullSweep || changed!.includes(path)

// One test per component (category/slug), covering its light and dark files.
const exampleGroups = readdirSync(EXAMPLES_DIR)
  .flatMap((category) =>
    readdirSync(join(EXAMPLES_DIR, category)).map((slug) => ({
      name: `${category}/${slug}`,
      files: readdirSync(join(EXAMPLES_DIR, category, slug))
        .filter((file) => file.endsWith('.html'))
        .filter((file) => isChecked(join(EXAMPLES_DIR, category, slug, file)))
        .sort(),
    })),
  )
  .filter(({ files }) => files.length > 0)

// The site pages are checked when anything the site is built from has changed.
const isSiteChecked =
  isFullSweep ||
  changed!.some(
    (path) => path.startsWith('src/') && !path.startsWith('src/tests/') && existsSync(path),
  )

type Violation = { file: string; rule: string; nodes: string[] }

async function scan(page: Page, name: string, configure = (builder: AxeBuilder) => builder) {
  const { violations } = await configure(new AxeBuilder({ page })).withTags(WCAG_TAGS).analyze()

  return violations.map(({ id, nodes }) => ({
    file: name,
    rule: id,
    nodes: nodes.map(({ target }) => target.join(' ')),
  }))
}

// What a click opens: menus, dialogs, drawers, disclosures and tab panels.
const OPENERS = [
  '[aria-expanded="false"]',
  '[popovertarget]',
  '[commandfor]',
  '[data-modal-open]',
  '[role="tab"][aria-selected="false"]',
  'details:not([open]) > summary',
].join()

/** Transitions would leave axe reading the colours of something half faded in. */
const stopMotion = (page: Page) =>
  page.addStyleTag({
    content: `*, ::before, ::after, ::backdrop {
      transition: none !important;
      animation: none !important;
    }`,
  })

/** Opens what a scan of the page as it loads can't see, one thing at a time. */
async function scanOpened(page: Page, url: string, name: string) {
  const violations: Violation[] = []

  // Numbered on load, as opening something changes what `OPENERS` matches.
  const numberOpeners = () =>
    page.locator(OPENERS).evaluateAll((openers) => {
      for (const [index, opener] of openers.entries()) {
        opener.setAttribute('data-opener', String(index))
      }
    })

  const visibleOpeners = () =>
    page
      .locator('[data-opener]')
      .evaluateAll((openers) =>
        openers
          .filter((opener) => opener.checkVisibility({ visibilityProperty: true }))
          .map((opener) => opener.getAttribute('data-opener')!),
      )

  await numberOpeners()

  const found = new Set(await visibleOpeners())
  // The clicks that reach each state. It grows during the loop, as opening one
  // thing can show the openers of others inside it.
  const paths = [...found].map((opener) => [opener])

  for (const path of paths) {
    const labels: string[] = []

    await page.goto(url)
    await stopMotion(page)
    await numberOpeners()

    for (const index of path) {
      const opener = page.locator(`[data-opener="${index}"]`)

      labels.push(
        await opener.evaluate((element) =>
          (element.ariaLabel ?? element.textContent ?? '').trim().replaceAll(/\s+/g, ' '),
        ),
      )
      await opener.click()
    }

    violations.push(...(await scan(page, `${name}, after clicking "${labels.join('", "')}"`)))

    for (const opener of await visibleOpeners()) {
      if (!found.has(opener)) {
        found.add(opener)
        paths.push([...path, opener])
      }
    }
  }

  return violations
}

// axe gives the same results in every engine, so one browser keeps the suite fast.
test.describe('Examples have no WCAG 2.1 AA violations', { tag: '@chromium' }, () => {
  // A full sweep scans some collections over a hundred times.
  test.describe.configure({ timeout: 180_000 })

  test.beforeEach(async ({ context }) => {
    // Keep the scan offline and deterministic: block remote images and scripts,
    // and stand in for Chart.js so chart templates still run their scripts.
    await context.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => route.abort())

    await context.addInitScript(() => {
      // @ts-expect-error - a minimal Chart.js stand-in
      window.Chart = class {
        data = { labels: [], datasets: [{ data: [] }] }
        update() {}
      }
    })
  })

  if (exampleGroups.length === 0) {
    test('changed examples', () => {
      test.skip(true, 'No examples changed. Run pnpm test:a11y to check them all')
    })
  }

  for (const { name, files } of exampleGroups) {
    test(name, async ({ page }) => {
      const violations: Violation[] = []

      for (const width of EXAMPLE_WIDTHS) {
        await page.setViewportSize({ width, height: 900 })

        for (const file of files) {
          const url = `/examples/${name}/${file}`

          await page.goto(url)
          violations.push(...(await scan(page, `${url} at ${width}px`)))
          violations.push(...(await scanOpened(page, url, `${url} at ${width}px`)))
        }
      }

      expect(violations).toEqual([])
    })
  }
})

test.describe('Site pages have no WCAG 2.1 AA violations', { tag: '@chromium' }, () => {
  test.skip(!isSiteChecked, 'No site files changed. Run pnpm test:a11y to check them all')

  // Previews are covered by the example tests above. The dev toolbar only exists in dev.
  const siteOnly = (builder: AxeBuilder) =>
    builder.exclude('astro-dev-toolbar').options({ iframes: false })

  for (const width of [390, 1280]) {
    for (const path of SITE_PAGES) {
      test(`${path} at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 })
        await page.goto(path)

        expect(await scan(page, path, siteOnly)).toEqual([])
      })
    }
  }

  // What the scans above see closed. Below 768px the preview's toolbar is hidden.
  const opened: [name: string, width: number, open: (page: Page) => Promise<void>][] = [
    [
      'the mobile menu',
      390,
      async (page) => {
        await page.getByRole('button', { name: 'Open navigation' }).click()
        await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
      },
    ],
    [
      'search results',
      1280,
      async (page) => {
        await page.getByRole('button', { name: 'Search' }).click()
        await page.getByRole('combobox').fill('product')
        await expect(page.getByRole('option').first()).toContainText('Product')
      },
    ],
    [
      'the copy menu',
      1280,
      async (page) => {
        await page.getByRole('button', { name: 'More copy options' }).first().click()
        await expect(page.getByRole('menu', { name: 'Copy options' })).toBeVisible()
      },
    ],
    [
      'the code view',
      1280,
      async (page) => {
        await page.getByRole('button', { name: 'View: Preview' }).first().click()
        await expect(page.locator('pre[data-html]').first()).toBeVisible()
      },
    ],
  ]

  for (const [name, width, open] of opened) {
    test(`${name}, open`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/components/application/accordions')
      await stopMotion(page)
      await open(page)

      expect(await scan(page, name, siteOnly)).toEqual([])
    })
  }
})
