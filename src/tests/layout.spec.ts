import { test, expect, type Locator } from './fixtures'

test.describe('Skip to content link', () => {
  let skipToContentLink: Locator

  test.beforeEach(async ({ page }) => {
    await page.goto('')

    skipToContentLink = page.getByRole('link', { name: 'Skip to content' })
  })

  test('in viewport when focused', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'WebKit does not handle focus correctly in this case')

    await page.keyboard.press('Tab')

    await expect(skipToContentLink).toBeFocused()
    await expect(skipToContentLink).toBeInViewport()
  })

  test('not in viewport when not focused', async () => {
    await expect(skipToContentLink).toBeAttached()
    await expect(skipToContentLink).not.toBeFocused()
    await expect(skipToContentLink).not.toBeInViewport()
  })
})

test('the mobile menu closes on Escape and on a click outside', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('')

  const toggle = page.locator('dropdown-button button')
  const menu = page.getByRole('navigation', { name: 'Main' })

  await expect(menu).toBeHidden()

  await toggle.click()
  await expect(menu).toBeVisible()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')

  await menu.getByRole('link', { name: 'Marketing' }).focus()
  await page.keyboard.press('Escape')

  await expect(menu).toBeHidden()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(toggle).toBeFocused()

  await toggle.click()
  await expect(menu).toBeVisible()

  // The heading's start, as the open menu covers the rest of it.
  await page.locator('h1').click({ position: { x: 5, y: 5 } })
  await expect(menu).toBeHidden()
})

test('tests never load ads or analytics', async ({ page }) => {
  const blocked: string[] = []
  const loaded: string[] = []
  const isThirdParty = (url: string) => /ethicalads\.io|cloudflareinsights\.com/.test(url)

  page.on('requestfailed', (request) => {
    if (isThirdParty(request.url())) {
      blocked.push(request.url())
    }
  })
  page.on('response', (response) => {
    if (isThirdParty(response.url())) {
      loaded.push(response.url())
    }
  })

  await page.goto('')

  // The page did ask for them, so the block is what kept them out.
  await expect.poll(() => blocked).toContainEqual(expect.stringContaining('ethicalads.io'))
  expect(loaded).toEqual([])
})
