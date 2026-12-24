import { play, plugInKeyboard } from '../fakeMidi'
import { expect, test } from '../fixtures'
import { majorScaleUp } from '../notes'

test.beforeEach(async ({ page }) => plugInKeyboard(page))

test('Scales hears a scale played up and ends in a Report', async ({
  page,
}) => {
  await page.goto('./')
  await page.getByRole('radio', { name: 'Scales' }).click()
  await page.getByRole('button', { name: 'Start practicing ▶' }).click()

  await play(page, [48])
  const name =
    (await page.getByRole('heading', { level: 2 }).textContent()) ?? ''
  for (const note of majorScaleUp(name)) await play(page, [note], 100)
  await expect(page.getByText('1 / 20', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'End' }).click()
  await expect(page.getByText('Session grade')).toBeVisible()
})
