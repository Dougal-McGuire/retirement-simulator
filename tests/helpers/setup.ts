import type { Page } from '@playwright/test'
import { expect } from './workspace'

export async function setup(page: Page, locale: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await page.goto(`/${locale}/setup`)
  const preview = page.getByTestId('wizard-live-result')
  await expect(preview).toHaveAttribute('data-success-rate', /\d/, { timeout: 30000 })
  const current = page.locator('#currentAge')
  const ageEnd = page.locator('#endAge')
  const overview = page.getByTestId('setup-overview-link')
  const dialog = page.getByTestId('setup-entries')
  const proceed = dialog.getByTestId('setup-entries-proceed')
  const edit = dialog.getByTestId('setup-entries-edit')
  const steps = page.locator('.setup-steps button')
  return { current, ageEnd, overview, dialog, edit, proceed, preview, steps }
}
