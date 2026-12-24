import { expect, test } from '../fixtures'

// iPhone Safari is first-class for Melodies (MELODIES.md): a phone with no
// MIDI opens on it, plays a prompt over the drone and takes taps.
test('Melodies plays, takes taps and ends in a Report', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('radio', { name: 'Melodies' })).toBeChecked()

  await page.getByRole('button', { name: /^Major/ }).click()
  await page.getByRole('button', { name: '10', exact: true }).click()
  await page.getByRole('button', { name: 'Start Notes' }).click()

  for (const count of ['1 / 10', '2 / 10']) {
    await expect(page.getByText('Which degree?')).toBeVisible({
      timeout: 10_000,
    })
    await page.getByRole('button', { name: 'Degree 1' }).tap()
    await expect(page.getByText(count, { exact: true })).toBeVisible()
  }

  await page.getByRole('button', { name: 'Quit' }).tap()
  await expect(
    page.getByRole('heading', { name: 'Major · Notes' }),
  ).toBeVisible()
  await expect(page.getByText('2 answered')).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).tap()
  await expect(page.getByRole('radio', { name: 'Melodies' })).toBeChecked()
})
