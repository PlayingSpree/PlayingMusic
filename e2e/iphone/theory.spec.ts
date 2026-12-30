import { expect, test } from '../fixtures'

// What each signature is called, by how the staff describes itself. A first run
// starts with these three.
const MAJOR: Record<string, string> = {
  'no sharps or flats': 'C',
  '1 sharp': 'G',
  '1 flat': 'F',
}

// Theory needs no keyboard (PIANO.md §6.12): a phone without MIDI opens it,
// answers by tapping and gets its Report.
test('Theory asks, explains a miss and ends in a Report', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('radio', { name: 'Theory' }).tap()
  await page.getByRole('button', { name: /^Key signatures/ }).tap()

  for (const name of ['C major', 'G major', 'F major']) {
    await expect(page.getByRole('heading', { name })).toBeVisible()
    await page.getByRole('button', { name: 'Got it' }).tap()
  }

  await expect(page.getByText('Which major key?')).toBeVisible()
  const staff = page.getByRole('img', { name: /^A key signature with/ })
  await expect(staff.locator('svg path').first()).toBeAttached()
  const right = async () => {
    const label = (await staff.getAttribute('aria-label')) ?? ''
    return MAJOR[label.replace('A key signature with ', '')] ?? ''
  }

  // A miss waits and says why; a right answer goes on by itself.
  const answer = await right()
  const wrong = answer === 'C' ? 'G' : 'C'
  await page.getByRole('button', { name: wrong, exact: true }).tap()
  await expect(page.getByRole('status')).toContainText(`it is ${answer} major`)
  await page.getByRole('button', { name: 'Next' }).tap()
  await expect(page.getByText('2 / 20')).toBeVisible()
  await page.getByRole('button', { name: await right(), exact: true }).tap()
  await expect(page.getByText('3 / 20')).toBeVisible()

  await page.getByRole('button', { name: 'Quit' }).tap()
  await expect(
    page.getByRole('heading', { name: '1 of 2 right' }),
  ).toBeVisible()
  await expect(page.getByText('You mixed up')).toBeVisible()
  await page.getByRole('button', { name: 'Home' }).tap()
  await expect(page.getByRole('radio', { name: 'Theory' })).toBeChecked()

  // Reset is in Settings, on a tab that opens with Theory.
  await page.getByRole('button', { name: 'Settings' }).tap()
  await page.getByRole('button', { name: 'Reset Key signatures' }).tap()
  await page.getByRole('button', { name: 'Reset', exact: true }).tap()
  await expect(page.getByText('Not started')).toBeVisible()
})
