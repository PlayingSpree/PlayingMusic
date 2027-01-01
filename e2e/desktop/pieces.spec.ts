import { play, plugInKeyboard } from '../fakeMidi'
import { expect, test } from '../fixtures'

test.beforeEach(async ({ page }) => plugInKeyboard(page))

// A C major scale up and down, written for these tests (e2e/files).
const SCALE = [60, 62, 64, 65, 67, 65, 64, 62, 60]

test('Pieces adds a score, follows it to the end and keeps it', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('radio', { name: 'Pieces' }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '＋ Add a piece' }).click()
  await (await chooser).setFiles('e2e/files/scale.musicxml')

  const score = page.getByRole('img', { name: 'The score' })
  await expect(score.locator('svg')).toBeAttached()
  await expect(page.getByText('bar 1 / 3')).toBeVisible()

  // Waits for me: each right note moves it on.
  for (const note of SCALE) await play(page, [note], 100)
  await expect(page.getByText('3 of 3 bars')).toBeVisible()

  // The file is in IndexedDB: a reload still has it.
  await page.reload()
  await page.getByRole('radio', { name: 'Pieces' }).click()
  await expect(page.getByRole('button', { name: /scale/ })).toBeVisible()
})

test('Pieces loops from a pickup note, its ends dragged on the score', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('radio', { name: 'Pieces' }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '＋ Add a piece' }).click()
  await (await chooser).setFiles('e2e/files/scale.musicxml')
  await expect(page.getByText('bar 1 / 3')).toBeVisible()

  await page.getByRole('button', { name: 'Loop…' }).click()
  const second = page.getByRole('button', { name: 'Bar 2', exact: true })
  await second.click()
  await second.click()
  await expect(page.getByText('bar 2 / 3')).toBeVisible()

  // Dragged as far as it goes, and then a note at a time.
  const start = page.getByRole('slider', { name: 'Start of the loop' })
  await expect(start).toHaveAttribute('aria-valuetext', 'Bar 2')
  const grip = await start.boundingBox()
  if (grip === null) throw new Error('no grip')
  const [x, y] = [grip.x + grip.width / 2, grip.y + grip.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(0, y, { steps: 5 })
  await page.mouse.up()
  await expect(start).toHaveAttribute('aria-valuetext', 'Bar 1')
  for (let i = 0; i < 3; i++) await start.press('ArrowRight')
  await expect(
    page.getByRole('button', { name: 'Loop 1 beat 4 – 2' }),
  ).toBeVisible()

  // The last note of the first bar, the second bar, and around again.
  await expect(page.getByText('bar 1 / 3')).toBeVisible()
  for (const note of SCALE.slice(3, 8)) await play(page, [note], 100)
  await play(page, SCALE.slice(3, 4), 100)
  await expect(page.getByText('bar 2 / 3')).toBeVisible()
})

test('Pieces keeps a finger number put in at a tapped note', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('radio', { name: 'Pieces' }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '＋ Add a piece' }).click()
  await (await chooser).setFiles('e2e/files/scale.musicxml')
  await expect(page.getByText('bar 1 / 3')).toBeVisible()

  const numbers = page.locator('.osmd-fingering')
  await expect(numbers).toHaveCount(0)
  const head = await page.locator('.vf-notehead').nth(1).boundingBox()
  if (head === null) throw new Error('no note')
  await page.mouse.click(head.x + head.width / 2, head.y + head.height / 2)
  await expect(page.getByText('Bar 1 · 2nd note · D')).toBeVisible()
  await page.getByRole('button', { name: 'Finger 2' }).click()
  await expect(page.getByText('Bar 1 · 3rd note · E')).toBeVisible()
  await expect(numbers).toHaveText(['2'])

  // Nothing played counts until it is closed.
  for (const note of SCALE.slice(0, 5)) await play(page, [note], 50)
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByText('bar 1 / 3')).toBeVisible()

  await page.reload()
  await page.getByRole('radio', { name: 'Pieces' }).click()
  await page.getByRole('button', { name: 'Continue ▶' }).click()
  await expect(numbers).toHaveText(['2'])
})

test('Pieces shows the notes that go wrong often', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('radio', { name: 'Pieces' }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '＋ Add a piece' }).click()
  await (await chooser).setFiles('e2e/files/scale.musicxml')
  await expect(page.getByText('bar 1 / 3')).toBeVisible()

  // The second note wrong, three times over.
  for (let i = 0; i < 3; i++) {
    for (const note of [60, 61, 62]) await play(page, [note], 100)
    await page.getByRole('button', { name: 'Start over' }).click()
  }
  const patch = page.getByRole('img', { name: 'Goes wrong often, in bar 1' })
  await expect(patch).toHaveCount(0)
  await page.getByRole('button', { name: 'Trouble notes' }).click()
  await expect(patch).toHaveCount(1)
})
