import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { test, expect } from './fixtures'

/** Every class with a rule in a minified stylesheet, still escaped. */
const classesIn = (path: string) =>
  new Set(readFileSync(path, 'utf8').match(/(?<=\.)-?(?:[_a-z]|\\.)(?:[\w-]|\\.)*/gi))

// A class missing from the committed file does nothing in the preview, and
// nothing else notices. Only missing classes fail: a rule that is no longer
// used is harmless, and so is what a new Tailwind version writes differently.
test('component.css has a rule for every class in the examples', { tag: '@no-browser' }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'component-css-'))
  const compiled = join(directory, 'component.css')

  try {
    execFileSync(
      'pnpm',
      ['exec', 'tailwindcss', '-i', 'src/styles/component.css', '-o', compiled, '-m'],
      { stdio: 'pipe' },
    )

    const committed = classesIn('public/component.css')
    const missing = [...classesIn(compiled)].filter((name) => !committed.has(name))

    expect(missing, 'Run pnpm css and commit public/component.css').toEqual([])
  } finally {
    rmSync(directory, { recursive: true })
  }
})
