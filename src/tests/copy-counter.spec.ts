import { test, expect, type Page } from './fixtures'

/** Copies one variant with the main button (`html`) or from the menu (`ai`). */
async function copy(page: Page, kind: 'html' | 'ai') {
  const previewCopy = page.locator('preview-copy').first()

  if (kind === 'html') {
    await previewCopy.locator(':scope > button[data-copy]').click()

    return
  }

  await previewCopy.locator('button[data-menu-toggle]').click()
  await previewCopy.locator('[role="menu"] [data-copy="ai"]').click()
}

/** The kind of every copy counted so far, in the order they were sent. */
function trackBeacons(page: Page) {
  const kinds: string[] = []

  page.on('request', (request) => {
    if (request.url().endsWith('/api/copy')) {
      kinds.push(JSON.parse(request.postData() ?? '{}').kind)
    }
  })

  return kinds
}

test.describe('Copy counter', () => {
  test('accepts a copy of a known example', { tag: '@no-browser' }, async ({ request }) => {
    const response = await request.post('/api/copy', {
      data: JSON.stringify({ src: '/examples/marketing/footers/3-dark.html', kind: 'ai' }),
    })

    expect(response.status()).toBe(204)
  })

  test('rejects a copy sent from another site', { tag: '@no-browser' }, async ({ request }) => {
    const response = await request.post('/api/copy', {
      data: JSON.stringify({ src: '/examples/marketing/footers/1.html', kind: 'html' }),
      headers: { 'Sec-Fetch-Site': 'cross-site' },
    })

    expect(response.status()).toBe(403)
  })

  test('accepts a same-origin copy', { tag: '@no-browser' }, async ({ request }) => {
    const response = await request.post('/api/copy', {
      data: JSON.stringify({ src: '/examples/marketing/footers/1.html', kind: 'html' }),
      headers: { 'Sec-Fetch-Site': 'same-origin' },
    })

    expect(response.status()).toBe(204)
  })

  for (const [name, body] of [
    ['an unknown path', JSON.stringify({ src: '/etc/passwd', kind: 'html' })],
    ['an unknown kind', JSON.stringify({ src: '/examples/marketing/footers/3.html', kind: 'x' })],
    ['a body that is not JSON', 'nope'],
    [
      'an example that does not exist',
      JSON.stringify({ src: '/examples/marketing/does-not-exist/999.html', kind: 'html' }),
    ],
    [
      'a dark variant that does not exist',
      JSON.stringify({ src: '/examples/application/accordions/999-dark.html', kind: 'html' }),
    ],
  ]) {
    test(`rejects ${name}`, { tag: '@no-browser' }, async ({ request }) => {
      const response = await request.post('/api/copy', { data: body })

      expect(response.status()).toBe(400)
    })
  }

  for (const kind of ['html', 'ai'] as const) {
    test(`a copy of kind ${kind} sends a beacon for the copied variant`, async ({ page }) => {
      await page.goto('/components/marketing/footers')

      const beacon = page.waitForRequest((request) => request.url().endsWith('/api/copy'))

      await copy(page, kind)

      expect(JSON.parse((await beacon).postData() ?? '')).toEqual({
        src: '/examples/marketing/footers/1.html',
        kind,
      })
    })
  }

  for (const isMissing of [false, true]) {
    const name = isMissing ? 'does not exist' : 'is blocked'

    test(`a copy is not counted when the clipboard ${name}, and can be retried`, async ({
      page,
    }) => {
      const kinds = trackBeacons(page)

      await page.goto('/components/marketing/footers')
      await page.evaluate((throws) => {
        Object.defineProperty(navigator.clipboard, 'writeText', {
          configurable: true,
          value: () => {
            if (throws) {
              throw new TypeError('Clipboard unavailable')
            }

            return Promise.reject(new Error('Clipboard blocked'))
          },
        })
      }, isMissing)

      await copy(page, 'html')
      await page.evaluate(() => Reflect.deleteProperty(navigator.clipboard, 'writeText'))

      // Beacons arrive in order, so once this one is here, one sent by the
      // failed copy would be too.
      await copy(page, 'ai')
      await expect.poll(() => kinds).toContain('ai')
      expect(kinds).toEqual(['ai'])

      await copy(page, 'html')
      await expect.poll(() => kinds).toEqual(['ai', 'html'])
    })
  }
})
