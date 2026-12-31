import { play, plugInKeyboard } from '../fakeMidi'
import { expect, test } from '../fixtures'
import { majorTriad } from '../notes'

test.beforeEach(async ({ page }) => {
  await plugInKeyboard(page)
  // Three chords passed, so the easy start is Known chords.
  await page.addInitScript(() => {
    localStorage.setItem(
      'playingmusic:piano',
      JSON.stringify({
        version: 5,
        presetProgress: {
          'major-triads': { unlockedCount: 5, masteredIndices: [0, 1, 2] },
        },
      }),
    )
  })
})

test('Today asks for a goal, and Next leads through a session', async ({
  page,
}) => {
  await page.goto('./')
  const today = page.getByRole('region', { name: 'Today' })
  await today.getByRole('button', { name: /Continue the course/ }).click()
  await today.getByRole('button').first().click() // the first lesson
  await expect(today.getByText('Known chords')).toBeVisible()
  await expect(today.getByText(/Then 2 more/)).toBeVisible()
  await today.getByRole('button', { name: 'Start ▶' }).click()

  const bar = page.getByRole('region', { name: 'Practice routine' })
  await expect(bar.getByText('Normal, 1 of 3')).toBeVisible()
  await expect(bar.getByText('0 of 20 min')).toBeVisible()
  await play(page, [48])
  const asked = page.getByRole('heading', { level: 2 })
  const name = (await asked.textContent()) ?? ''
  await play(page, majorTriad(name), 300)
  await expect(asked).not.toHaveText(name)

  // Its Report, with the bar still there, then the second thing, waiting.
  await bar.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByText('Session grade')).toBeVisible()
  // The drill it replaced offered its next leg here.
  await expect(page.getByRole('button', { name: 'Go again ▶' })).toBeVisible()
  await expect(page.getByText(/daily/i)).toHaveCount(0)
  await bar.getByRole('button', { name: 'Next: The course' }).click()
  await expect(bar.getByText('Normal, 2 of 3')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'The course' })).toBeVisible()

  // It still waits, so Next passes over it. Your pick has no result.
  await bar.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByText('Just play. Anything counts.')).toBeVisible()
  await bar.getByRole('button', { name: 'Finish' }).click()
  await expect(page.getByText(/Session done, \d+ min/)).toBeVisible()
  await page.getByRole('button', { name: 'Home' }).click()
  await expect(today).toBeVisible()
})
