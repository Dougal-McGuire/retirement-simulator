import { expect, test } from '@playwright/test'
import { expectNoHorizontalOverflow, gotoWorkspace } from './helpers/workspace'

test('the plan end says how many people outlive it and follows the entry', async ({ page }) => {
  await gotoWorkspace(page, '/de/simulation#assumptions:person')
  const note = page.locator('#plan-editor-personal').getByTestId('longevity-note')
  await expect(note).toContainText(
    'Den 91. Geburtstag erleben 30 von 100 Frauen und 17 von 100 Männern deines Alters.'
  )
  await expect(note).not.toContainText('Paaren')
  const end = page.locator('#editor-endAge')
  await end.fill('95')
  await end.blur()
  await expect(note).toContainText('Den 96. Geburtstag erleben 9 von 100 Frauen')
  // A refused entry keeps the plan as it was, so the note would describe another age.
  await end.fill('200')
  await end.blur()
  await expect(note).toHaveCount(0)
})

test('setup shows the same note without widening a phone', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/en/setup')
  await expect(page.getByTestId('longevity-note')).toContainText(
    '30 in 100 women and 17 in 100 men your age live to their 91st birthday.'
  )
  await expectNoHorizontalOverflow(page)
})
