import { plugInKeyboard } from '../fakeMidi'
import { expect, test } from '../fixtures'

test.beforeEach(async ({ page }) => plugInKeyboard(page))

// A backup taken in one browser restores in another (DESIGN.md §4), the
// pieces' files included.
test('A backup restores into a fresh browser', async ({
  page,
  browser,
}, testInfo) => {
  await page.goto('./')
  await page.getByRole('radio', { name: 'Pieces' }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: '＋ Add a piece' }).click()
  await (await chooser).setFiles('e2e/files/scale.musicxml')
  await expect(page.getByRole('img', { name: 'The score' })).toBeVisible()
  await page.getByRole('button', { name: 'End' }).click()

  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Increase daily goal' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Back up everything' }).click()
  const file = testInfo.outputPath('backup.json')
  await (await download).saveAs(file)

  const fresh = await browser.newContext()
  try {
    const other = await fresh.newPage()
    await other.goto('./')
    await other.getByRole('button', { name: 'Settings' }).click()
    const restore = other.waitForEvent('filechooser')
    await other.getByRole('button', { name: 'Restore backup…' }).click()
    await (await restore).setFiles(file)
    await expect(other.getByText('pieces: 1')).toBeVisible()
    await other.getByRole('button', { name: 'Replace & reload' }).click()

    await expect(other.getByText('0 / 15 min today')).toBeVisible()
    await other.getByRole('radio', { name: 'Pieces' }).click()
    await expect(other.getByRole('button', { name: /scale/ })).toBeVisible()
  } finally {
    await fresh.close()
  }
})
