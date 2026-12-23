import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => vi.unstubAllGlobals())

// DESIGN.md §5: the fonts are in the bundle, so a page is drawn without a network.
it('draws with the fonts it comes with, without a network', async () => {
  const outside: string[] = []
  vi.stubGlobal(
    'FontFace',
    class {
      private readonly source: string
      constructor(_family: string, source: string) {
        this.source = source
      }
      load(): Promise<unknown> {
        if (this.source.startsWith('url(data:')) return Promise.resolve(this)
        outside.push(this.source)
        return Promise.reject(new Error('NetworkError'))
      }
    },
  )
  vi.stubGlobal('document', {
    fonts: { add: () => {}, load: () => Promise.resolve([]) },
  })
  const { drawScore } = await import('./drawScore')
  const drawing = new Error('drawing')
  const host = {
    replaceChildren: () => {
      throw drawing
    },
  } as unknown as HTMLElement
  await expect(
    drawScore(host, {} as never, { minWidth: 0, barsPerSystem: 1 }),
  ).rejects.toBe(drawing)
  expect(outside).toEqual([])
})
