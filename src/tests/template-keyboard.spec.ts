import { readdirSync } from 'node:fs'
import { join } from 'node:path'

import { test, expect, type Page } from './fixtures'

const TEMPLATES_DIR = 'public/examples/templates'

const templateFiles = readdirSync(TEMPLATES_DIR).flatMap((slug) =>
  readdirSync(join(TEMPLATES_DIR, slug))
    .filter((file) => file.endsWith('.html'))
    .sort()
    .map((file) => `${slug}/${file}`),
)

/** Presses Tab until focus leaves the page, or comes back to where it began. */
async function tabThrough(page: Page) {
  // A focus style that fades in would be read before it shows.
  await page.addStyleTag({ content: '* { transition: none !important }' })

  const tabbing = await page.evaluateHandle(() => {
    const nameOf = (element: Element) => {
      const label = element.getAttribute('aria-label') ?? element.textContent ?? ''

      return `${element.tagName.toLowerCase()} "${label.trim().replaceAll(/\s+/g, ' ').slice(0, 40)}"`
    }

    const styleOf = (element: Element) => {
      const { boxShadow, outlineColor, outlineStyle, outlineWidth } = getComputedStyle(element)
      const isOutlined =
        outlineStyle !== 'none' &&
        parseFloat(outlineWidth) > 0 &&
        outlineColor !== 'rgba(0, 0, 0, 0)'

      return {
        outline: isOutlined ? `${outlineWidth} ${outlineStyle} ${outlineColor}` : 'none',
        shadow: boxShadow,
      }
    }

    // Tab stops once in a group of radio buttons: at the checked one, or the first.
    const isSkippedRadio = (element: HTMLElement) => {
      if (!(element instanceof HTMLInputElement) || element.type !== 'radio' || !element.name) {
        return false
      }

      const group = [
        ...document.querySelectorAll<HTMLInputElement>(
          `input[type="radio"][name="${CSS.escape(element.name)}"]`,
        ),
      ].filter((radio) => radio.form === element.form)

      return element !== (group.find((radio) => radio.checked) ?? group[0])
    }

    const controls = [
      ...document.querySelectorAll<HTMLElement>(
        'a[href], button, input, select, textarea, summary, [tabindex]',
      ),
    ].filter(
      (element) =>
        element.tabIndex >= 0 &&
        !element.matches(':disabled') &&
        !element.closest('[inert]') &&
        element.checkVisibility({ visibilityProperty: true }) &&
        !isSkippedRadio(element),
    )

    // Read before anything has focus, as a shadow a control always has is not a
    // focus indicator.
    const restingStyles = new Map([...document.querySelectorAll('*')].map((e) => [e, styleOf(e)]))

    const looksFocused = (element: Element) => {
      const resting = restingStyles.get(element)
      const { outline, shadow } = styleOf(element)

      return (
        (outline !== 'none' && outline !== resting?.outline) ||
        (shadow !== 'none' && shadow !== resting?.shadow)
      )
    }

    // A card can show the focus of the link inside it, if nothing else in the
    // card takes focus.
    const isMarked = (control: Element) => {
      const holdsAnother = (element: Element) =>
        controls.some((other) => other !== control && element.contains(other))

      let element: Element | null = control

      while (element && !looksFocused(element)) {
        element = element.parentElement

        if (element && holdsAnother(element)) {
          return false
        }
      }

      return element !== null
    }

    const stops: Element[] = []
    const unmarked: string[] = []
    let stuckOn: string | null = null

    return {
      /** Records where Tab landed. Returns false once there is nowhere new to go. */
      record() {
        const element = document.activeElement

        if (!element || element === document.body) {
          return false
        }

        if (stops.includes(element)) {
          stuckOn = element === stops[0] ? null : nameOf(element)

          return false
        }

        stops.push(element)

        if (!isMarked(element)) {
          unmarked.push(nameOf(element))
        }

        return true
      },
      result: () => ({
        controls: controls.length,
        missed: controls.filter((control) => !stops.includes(control)).map(nameOf),
        stuckOn,
        unmarked,
      }),
    }
  })

  do {
    await page.keyboard.press('Tab')
  } while (await tabbing.evaluate(({ record }) => record()))

  return tabbing.evaluate(({ result }) => result())
}

// Backs the "Keyboard tested" check on template pages: Tab reaches every
// control, each one looks different with focus, and focus never gets stuck.
test.describe('Templates keyboard pass', { tag: '@chromium' }, () => {
  for (const file of templateFiles) {
    test(file, async ({ page }) => {
      await page.goto(`/examples/templates/${file}`)

      const { controls, missed, stuckOn, unmarked } = await tabThrough(page)

      expect(controls, 'The template should have controls').toBeGreaterThan(0)
      expect(stuckOn, 'Focus should never get stuck').toBeNull()
      expect(missed, 'Tab should reach every control').toEqual([])
      expect(unmarked, 'Every control should show a focus indicator').toEqual([])
    })
  }
})
