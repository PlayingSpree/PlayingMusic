import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const read = (path: string) =>
  readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

// The built site is a copy of them, and their licenses ask to come along.
it('names every library the app ships in licenses.txt', () => {
  const { dependencies } = JSON.parse(read('package.json')) as {
    dependencies: Record<string, string>
  }
  const lines = read('public/licenses.txt').split(/[\n,]/)
  for (const name of Object.keys(dependencies)) {
    expect(
      lines.some((line) => line.trim() === name),
      name,
    ).toBe(true)
  }
})
