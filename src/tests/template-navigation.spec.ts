import { test, expect } from './fixtures'

const BASE = '/examples/templates/analytics-dashboard'

// The dashboard's pages link to each other, so each theme is one preview that
// moves between them. Nothing else checks that the switcher, the frame's own
// links, the code view and the copy count stay in step.
test.describe('Template navigation', () => {
  test('shows one light and one dark preview that move between pages', async ({ page }) => {
    await page.goto('/components/templates/analytics-dashboard')

    await expect(page.locator('component-preview')).toHaveCount(2)

    const light = page.locator('component-preview').first()
    const frame = light.locator('iframe')
    const pages = page.getByRole('navigation', { name: 'Pages' }).first()

    await expect(pages.getByRole('button', { name: 'Overview' })).toHaveAttribute(
      'aria-current',
      'page',
    )

    // The switcher moves the frame.
    await pages.getByRole('button', { name: 'Orders' }).click()

    await expect(light).toHaveAttribute('data-current-src', `${BASE}/3.html`)
    await expect(pages.getByRole('button', { name: 'Orders' })).toHaveAttribute(
      'aria-current',
      'page',
    )

    // So do the page's own links, with the mouse or the keyboard, and the
    // switcher follows. Placeholder links still do nothing.
    await frame.contentFrame().getByRole('link', { name: 'Billing' }).click()

    await expect(light).toHaveAttribute('data-current-src', `${BASE}/4.html`)
    await expect(pages.getByRole('button', { name: 'Billing' })).toHaveAttribute(
      'aria-current',
      'page',
    )

    await frame.contentFrame().getByRole('link', { name: 'Customers' }).focus()
    await page.keyboard.press('Enter')

    await expect(light).toHaveAttribute('data-current-src', `${BASE}/2.html`)

    await frame.contentFrame().getByRole('link', { name: 'Add customer' }).click()

    await expect(light).toHaveAttribute('data-current-src', `${BASE}/2.html`)
  })

  test('the dark preview stays dark and the code and copy follow the page', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'Clipboard permissions are only granted in Chromium')

    await page.goto('/components/templates/analytics-dashboard')

    const dark = page.locator('component-preview').nth(1)
    const card = dark.locator('xpath=ancestor::div[contains(@class, "rounded-lg")][1]')

    await dark.scrollIntoViewIfNeeded()
    await expect(
      dark.locator('iframe').contentFrame().getByRole('link', { name: 'Orders' }),
    ).toBeVisible()
    await dark.locator('iframe').contentFrame().getByRole('link', { name: 'Orders' }).click()

    await expect(dark).toHaveAttribute('data-current-src', `${BASE}/3-dark.html`)

    // The code view shows the page that is showing, with placeholder links.
    await card.getByRole('button', { name: 'Toggle preview mode' }).click()

    const code = dark.locator('pre[data-html]:not([hidden])')

    await expect(code).toHaveCount(1)
    await expect(code).toContainText('Orders vs monthly target')
    await expect(code).not.toContainText(/href="\d+(-dark)?\.html"/)

    // And the copy is counted against that page.
    const beacon = page.waitForRequest((request) => request.url().endsWith('/api/copy'))

    await card.locator('preview-copy').locator(':scope > button[data-copy]').click()

    expect(JSON.parse((await beacon).postData() ?? '')).toEqual({
      src: `${BASE}/3-dark.html`,
      kind: 'html',
    })
  })
})
