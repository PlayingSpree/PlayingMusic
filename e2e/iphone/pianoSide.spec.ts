import { expect, test } from '../fixtures'

// Safari has no Web MIDI, and the piano side has no mouse fallback (PIANO.md
// §6.1): it says so and points back to Melodies rather than breaking.
test('The piano side explains it needs MIDI', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('radio', { name: 'Chords' }).click()
  await expect(page.getByText('No device')).toBeVisible()
  // Nor is there a practice routine, most of which it couldn't open.
  await expect(page.getByRole('region', { name: 'Today' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Start practicing ▶' }).tap()
  await expect(page.getByRole('heading', { name: /need MIDI/ })).toBeVisible()
  await page.getByRole('button', { name: '← Home' }).tap()
  await expect(page.getByRole('radio', { name: 'Chords' })).toBeChecked()
})
