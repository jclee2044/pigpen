import { expect, test } from '@playwright/test'
import { seed, command } from './helpers'

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

test('budget swipes and arrows slide one month at a time, including future plans', async ({ page, request }) => {
  const actor = await seed(page, request, 'Budget month motion')
  const category = await command(request, 'category.create', { name: 'Travel plan', kind: 'expense', month: '2040-12' }, actor.id)
  for (const [month, amount] of [['2040-12', 10000], ['2041-01', 20000]] as const) {
    await command(request, 'budget.set', { month, expected_income_minor: amount,
      allocations: [{ category_id: category.id, amount_minor: amount }] }, actor.id)
  }
  await page.evaluate(() => localStorage.setItem('pigpen-month', '2040-12'))
  await page.goto('/budget')
  const picker = page.getByLabel('Budget month', { exact: true })
  const pages = page.locator('.budget-overview .month-page')
  const wheel = page.locator('.budget-donut')
  await expect(page.getByTestId('allocated')).toHaveText('$100.00')
  await expect(wheel).toBeVisible()
  const box = (await wheel.boundingBox())!
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  const session = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', dx = 0, dy = 0) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx, y: y + dy }] })
  await touch('touchStart')
  await touch('touchMove', -24)
  await expect(picker).toHaveValue('2041-01')
  await expect(page.locator('.month-slide-leave-active[inert]')).toHaveAttribute('aria-hidden', 'true')
  await expect(page.getByRole('button', { name: 'Next month' })).toBeDisabled()
  await expect(pages).toHaveCount(1)
  await touch('touchMove', -120)
  await touch('touchEnd')
  await expect(page.getByTestId('allocated')).toHaveText('$200.00')
  await touch('touchStart')
  await touch('touchMove', 5, 32)
  await touch('touchMove', 80, 32)
  await touch('touchEnd')
  await expect(picker).toHaveValue('2041-01')
  await touch('touchStart')
  await touch('touchMove', 36)
  await touch('touchEnd')
  await expect(picker).toHaveValue('2040-12')
  await expect(pages).toHaveCount(1)
  await page.getByRole('button', { name: 'Next month' }).click()
  await expect(page.locator('.month-slide-enter-active')).toHaveCSS('transition-duration', '0.28s, 0.28s')
  await expect(pages).toHaveCount(1)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(pages).toHaveCount(1)
  await expect(pages).toHaveCSS('transform', 'none')
  await expect(page.getByTestId('allocated')).toHaveText('$100.00')
  await picker.fill('9999-12')
  await expect(page.getByRole('button', { name: 'Next month' })).toBeDisabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
