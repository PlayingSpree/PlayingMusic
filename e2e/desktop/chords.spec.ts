import { play, plugInKeyboard } from '../fakeMidi'
import { expect, test } from '../fixtures'
import { majorTriad } from '../notes'

test.beforeEach(async ({ page }) => plugInKeyboard(page))

test('Chords asks, hears the right chord and ends in a Report', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('radio', { name: 'Chords' }).click()
  await page.getByRole('button', { name: 'Start practicing ▶' }).click()

  // Any key starts the clock and shows the first chord.
  await play(page, [48])
  const asked = page.getByRole('heading', { level: 2 })
  for (const count of ['1 / 20', '2 / 20']) {
    const name = (await asked.textContent()) ?? ''
    await play(page, majorTriad(name), 300)
    await expect(page.getByText(count, { exact: true })).toBeVisible()
    // The next chord shows after the auto-advance delay.
    await expect(asked).not.toHaveText(name)
  }

  await page.getByRole('button', { name: 'End' }).click()
  await expect(page.getByText('Session grade')).toBeVisible()
  await page.getByRole('button', { name: 'Home' }).click()
  await expect(page.getByRole('radio', { name: 'Chords' })).toBeChecked()
})
