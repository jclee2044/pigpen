import { test, expect } from '@playwright/test'
import { seed } from './helpers'

test('Requests opens to wish lists and approval links still open approvals', async ({ page, request }) => {
  await seed(page, request, 'Tab order tester')
  await page.getByRole('link', { name: 'Requests', exact: true }).click()
  const tabs = page.getByRole('group', { name: 'Request views' }).getByRole('button')
  await expect(tabs).toHaveText(['Wish lists', 'Approvals'])
  await expect(tabs.nth(0)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Add wish' })).toBeVisible()
  await tabs.nth(1).click()
  await expect(page).toHaveURL(/\/requests\?view=approvals$/)
  await expect(page.getByRole('button', { name: 'Request approval' })).toBeVisible()
  await tabs.nth(0).click()
  await expect(page).toHaveURL(/\/requests$/)
  await page.goto('/approvals?detail=example')
  await expect(page).toHaveURL(/\/requests\?detail=example&view=approvals$/)
  await expect(tabs.nth(1)).toHaveAttribute('aria-pressed', 'true')
  await page.goto('/wish-lists')
  await expect(tabs.nth(0)).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('link', { name: 'Home', exact: true }).click()
  await page.getByRole('link', { name: /open request/ }).click()
  await expect(tabs.nth(1)).toHaveAttribute('aria-pressed', 'true')
})
