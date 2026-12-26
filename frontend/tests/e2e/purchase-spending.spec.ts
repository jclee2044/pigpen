import { test, expect } from '@playwright/test'
import { seed, command } from './helpers'
import type { Snapshot } from '../../src/api/models'

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
test('weekly and daily chart amounts fit on one line on narrow screens', async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const actor = await seed(page, request, 'Chart amounts')
  const { records } = await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot
  const food = records.categories.find(c => c.name === 'Food')!
  for (const [transaction_date, amount_minor] of [
    ['2025-03-20', 84027], ['2025-03-21', 111235], ['2025-03-22', 1234567],
  ] as const) {
    await command(request, 'purchase.create', { item: 'Purchase', category_id: food.id, transaction_date, amount_minor }, actor.id)
  }
  await page.evaluate(() => localStorage.setItem('pigpen-month', '2025-03'))
  await page.goto('/purchases')
  const chart = page.getByRole('region', { name: 'Monthly spending' })
  const week = chart.getByRole('button', { name: 'March 2025 17–23: $14,298.29' })
  await week.tap()
  await expect(week.locator('.week-value')).toHaveText('$14,298.29')
  const friday = chart.getByRole('button', { name: 'Fri, Mar 21: $1,112.35' })
  await expect(friday.locator('.day-amount')).toHaveText('$1,112.35')

  for (const width of [320, 375, 390]) {
    await page.setViewportSize({ width, height: 844 })
    const labels = await chart.locator('.week-value, .day-amount').evaluateAll(elements => elements.map(element => {
      const range = document.createRange()
      range.selectNodeContents(element)
      const text = range.getBoundingClientRect()
      const column = element.closest('button')!.getBoundingClientRect()
      return {
        amount: element.textContent,
        lines: range.getClientRects().length,
        fits: text.left >= column.left && text.right <= column.right,
      }
    }))
    for (const { amount, lines, fits } of labels) {
      expect({ lines, fits }, `${amount} at ${width}px`).toEqual({ lines: 1, fits: true })
    }
  }
})

test('monthly chart totals, weekly categories and swipe navigation', async ({ page, request }) => {
  const total = page.locator('.month-page:not([inert]) [data-testid=month-spending-total]')
  const ready = () => expect(page.getByRole('button', { name: 'Next month', exact: true })).toBeEnabled()
  const user = await seed(page, request, 'Spending chart')
  const snapshot = await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot
  const food = snapshot.records.categories.find(c => c.name === 'Food')!
  const other = snapshot.records.categories.find(c => c.kind === 'expense' && c.id !== food.id)!
  for (const [item, amount, category, date] of [
    ['First Sunday', 1000, food.id, '2024-12-01'], ['Monday food', 2000, food.id, '2024-12-02'],
    ['Monday other', 500, other.id, '2024-12-02'], ['Last day', 700, food.id, '2024-12-31'],
  ] as const) await command(request, 'purchase.create', { item, amount_minor: amount, category_id: category, transaction_date: date }, user.id)
  await page.evaluate(() => localStorage.setItem('pigpen-month', '2024-12'))
  await page.goto('/purchases')
  await expect(page.getByRole('combobox', { name: 'Category', exact: true })).toHaveCount(0)
  await expect(total).toHaveText('$42.00')
  const chart = page.getByRole('region', { name: 'Monthly spending', exact: true })
  const week = chart.getByRole('button', { name: /^December 2024 2–8:/ })
  const daily = chart.getByRole('list', { name: 'Daily spending' })
  const chartTop = () => chart.locator('.weekly-chart').evaluate(el => el.getBoundingClientRect().top - el.closest('.spending-card')!.getBoundingClientRect().top)
  const initialTop = await chartTop()
  await week.tap()
  await expect(week).toHaveAttribute('aria-pressed', 'true')
  await expect(chart.getByRole('button', { name: 'Show full month' })).toHaveCount(0)
  await expect(chart.getByText(/Swipe to change month|Tap a week for details/i)).toHaveCount(0)
  await expect(week.locator('.week-value')).toHaveText('$25.00')
  await expect(chart.locator('.weekly-chart + .daily-reveal')).toBeVisible()
  await expect(chart.getByRole('heading', { name: 'Week by category' })).toBeVisible()
  await expect.poll(() => daily.locator('.day-stack').first().evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(96)
  await expect.poll(chartTop).toBeLessThan(initialTop - 35)
  await expect(daily.locator('time')).toHaveText(['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])
  await expect(daily.locator('.day-amount')).toHaveText(['$25.00','$0.00','$0.00','$0.00','$0.00','$0.00','$0.00'])
  await expect(daily.locator('.day-stack > span')).toHaveCount(2)
  await expect(week.locator('.week-label')).toHaveCSS('text-decoration-line','underline')
  await expect(week).toHaveCSS('background-color','rgba(0, 0, 0, 0)')
  await expect(chart.locator('.category-breakdown')).toContainText(other.name)
  await expect(page.getByRole('button', { name: 'First Sunday', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Monday food', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Monday other', exact: true })).toBeVisible()
  await week.tap()
  await expect(week).toHaveAttribute('aria-pressed', 'false')
  await expect(daily).toBeHidden()
  await expect.poll(chartTop).toBeCloseTo(initialTop, 0)
  await expect(page.getByRole('button', { name: 'First Sunday', exact: true })).toBeVisible()
  const partial = chart.getByRole('button', { name: /^December 2024 1–1:/ })
  await partial.tap()
  await expect(daily.locator('time')).toHaveText(['Sun'])
  await expect(chart.locator('.category-share')).toHaveText('100% of total weekly')
  await chart.getByRole('button', { name: /^December 2024 9–15:/ }).tap()
  await expect(daily.locator('.day-zero')).toHaveCount(7)
  await expect(chart.getByText('No spending this week.')).toBeVisible()
  await expect(chart.locator('.category-share')).toHaveCount(0)
  await chart.getByRole('button', { name: /^December 2024 9–15:/ }).tap()
  await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); window.scrollTo(0, 0) })
  await page.screenshot({ path: '../output/purchase-spending/month-mobile.png', fullPage: true })
  await chart.getByRole('button', { name: 'Previous month' }).tap()
  await expect(chart.getByRole('heading', { name: 'November 2024' })).toBeVisible()
  await chart.getByRole('button', { name: 'Next month' }).tap()
  await expect(total).toHaveText('$42.00')
  await ready()
  // A real horizontal touch gesture navigates across the year boundary.
  await chart.locator('.month-total').scrollIntoViewIfNeeded()
  const box = (await chart.locator('.month-total').boundingBox())!
  const x = box.x + box.width * .8, y = box.y + 20
  const session = await page.context().newCDPSession(page)
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let i = 1; i <= 8; i++) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - i * 18, y }] })
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await session.detach()
  await expect(chart.getByRole('heading', { name: 'January 2025' })).toBeVisible()
  await expect(total).toHaveText('$0.00')
  await expect(chart).toContainText('No spending this month.')
  await ready()
  await chart.getByRole('button', { name: 'Previous month' }).focus()
  await page.keyboard.press('Enter')
  await expect(total).toHaveText('$42.00')
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }
  await week.focus(); await page.keyboard.press('Enter')
  await expect(week).toHaveAttribute('aria-pressed', 'true')
  const monday = daily.getByRole('button', { name: 'Mon, Dec 2: $25.00' })
  await monday.focus()
  await page.keyboard.press('Enter')
  await expect(chart.getByRole('heading', { name: 'Mon, Dec 2 by category' })).toBeVisible()
  await expect(chart.locator('.category-share')).toHaveText(['80% of total daily', '20% of total daily'])
  await page.screenshot({ path: '../output/purchase-spending/week-desktop.png', fullPage: true })
})


test('swipe through weeks and drill into a day without changing the month', async ({ page, request }) => {
  await page.clock.install({ time: new Date('2020-12-15T17:00:00Z') })
  const actor = await seed(page, request, 'Daily history')
  const { records } = await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot
  const food = records.categories.find(c => c.name === 'Food')!
  const gas = records.categories.find(c => c.name === 'Gas')!
  for (const [item, category, day, amount] of [
    ['Saturday groceries', food, '12', 6000], ['Sunday groceries', food, '13', 1500],
    ['Sunday fuel', gas, '13', 500], ['Monday groceries', food, '14', 1000],
  ] as const) {
    await command(request, 'purchase.create', { item, amount_minor: amount, category_id: category.id, transaction_date: '2020-12-' + day }, actor.id)
  }
  await page.evaluate(() => localStorage.setItem('pigpen-month', '2020-12'))
  await page.goto('/purchases')
  const chart = page.getByRole('region', { name: 'Monthly spending' })
  const daily = chart.getByRole('list', { name: 'Daily spending' })
  const week = (range: string) => chart.getByRole('button', { name: new RegExp('^December 2020 ' + range + ':') })
  const sun = daily.getByRole('button', { name: 'Sun, Dec 13: $20.00' })
  const session = await page.context().newCDPSession(page)
  async function swipe(direction: 'left' | 'right') {
    await expect(chart.locator('.daily-columns')).toHaveCount(1)
    await daily.scrollIntoViewIfNeeded()
    const box = (await daily.boundingBox())!
    const sign = direction === 'left' ? -1 : 1
    const x = box.x + box.width * (sign < 0 ? .92 : .08), y = box.y + box.height * .55
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let step = 1; step <= 5; step++) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + sign * step * 18, y }] })
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(chart.getByRole('heading', { name: 'December 2020' })).toBeVisible()
  }

  await week('7–13').tap()
  await sun.tap()
  await expect(sun).toHaveAttribute('aria-pressed', 'true')
  await expect(chart.getByRole('heading', { name: 'Sun, Dec 13 by category' })).toBeVisible()
  await expect(chart.locator('.category-share')).toHaveText(['75% of total daily', '25% of total daily'])
  await chart.locator('summary').filter({ hasText: 'Food' }).tap()
  await expect(chart.locator('details[open] li')).toHaveText(/Sunday groceries/)
  await expect(page.getByRole('button', { name: 'Saturday groceries' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Sunday fuel' })).toBeVisible()
  await sun.tap()
  await expect(chart.getByRole('heading', { name: 'Week by category' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Saturday groceries' })).toBeVisible()

  await daily.getByRole('button', { name: 'Tue, Dec 8: $0.00' }).tap()
  await expect(chart.getByText('No spending this day.')).toBeVisible()
  await expect(chart.locator('.category-share')).toHaveCount(0)
  await swipe('left')
  await expect(week('14–20')).toHaveAttribute('aria-pressed', 'true')
  await expect(daily.getByRole('button', { pressed: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Monday groceries' })).toBeVisible()
  await swipe('left')
  await expect(week('14–20')).toHaveAttribute('aria-pressed', 'true')
  await expect(week('21–27')).toBeDisabled()
  await swipe('right')
  await expect(week('7–13')).toHaveAttribute('aria-pressed', 'true')
  await swipe('right')
  await expect(week('1–6')).toHaveAttribute('aria-pressed', 'true')
  await swipe('right')
  await expect(week('1–6')).toHaveAttribute('aria-pressed', 'true')
  await expect(daily.locator('time')).toHaveCount(6)
  await session.detach()
})

test('category disclosures show the purchases behind each monthly or weekly total', async ({ page, request }, testInfo) => {
  const actor = await seed(page, request, 'Category details')
  const { records } = await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot
  const food = records.categories.find(c => c.name === 'Food')!
  const gas = records.categories.find(c => c.name === 'Gas')!
  for (const [item, category, date, cents, merchant] of [
    ['Gum', food, '2025-01-31', 1, 'Market'],
    ['January fuel', gas, '2025-01-31', 2500, 'Station'],
    ['Oranges', food, '2025-02-01', 275, 'Market'],
    ['Bread', food, '2025-02-03', 325, null],
    ['Coffee', food, '2025-02-04', 450, 'Corner Café'],
    ['Fuel', gas, '2025-02-04', 1040, 'Station'],
  ] as const) {
    await command(request, 'purchase.create', { item, category_id: category.id, transaction_date: date, amount_minor: cents, merchant }, actor.id)
  }
  await page.evaluate(() => localStorage.setItem('pigpen-month', '2025-02'))
  await page.goto('/purchases')
  const chart = page.getByRole('region', { name: 'Monthly spending', exact: true })
  const groceries = chart.locator('details').filter({ has: page.getByText('Food', { exact: true }) })
  const fuel = chart.locator('details').filter({ has: page.getByText('Gas', { exact: true }) })
  const summary = groceries.locator('summary')
  const chevron = summary.locator('svg')
  const chevronDirection = () => chevron.evaluate(icon => new DOMMatrixReadOnly(getComputedStyle(icon).transform).b)
  const items = groceries.locator('li')
  await expect(summary).toContainText('$10.50')
  await expect(summary.getByText('50.2% of total monthly', { exact: true })).toBeVisible()
  await expect(fuel.locator('summary')).toContainText('49.8% of total monthly')
  await expect(items.first()).toBeHidden()
  await expect.poll(chevronDirection).toBe(1)
  await chevron.tap()
  await expect.poll(chevronDirection).toBe(-1)
  await expect(items).toHaveCount(3)
  await expect(items.first()).toBeVisible()
  await expect(items.first()).toContainText('Coffee')
  await expect(items.first()).toContainText('$4.50')
  await expect(items.first()).toContainText('Feb 4 · Corner Café')
  await expect(items.first().locator('time')).toHaveAttribute('datetime', '2025-02-04')
  await expect(items.nth(1)).toContainText('Feb 3 · No merchant recorded')
  await expect(items.last()).toContainText('Oranges')
  await expect(fuel.locator('li')).toBeHidden()
  await fuel.locator('summary').tap()
  await expect(fuel.locator('li')).toBeVisible()
  await expect(items.first()).toBeVisible()
  await summary.focus()
  await page.keyboard.press('Space')
  await expect(items.first()).toBeHidden()
  await expect.poll(chevronDirection).toBe(1)

  const week = chart.getByRole('button', { name: /February 2025 3–9:/ })
  await week.tap()
  await expect(summary).toContainText('$7.75')
  await expect(summary.getByText('42.7% of total weekly', { exact: true })).toBeVisible()
  await expect(fuel.locator('summary')).toContainText('57.3% of total weekly')
  await expect(fuel.locator('li')).toBeHidden()
  await summary.focus()
  await page.keyboard.press('Enter')
  await expect(items).toHaveCount(2)
  await expect(items.first()).toBeVisible()
  await expect(groceries).not.toContainText('Oranges')
  await page.setViewportSize({ width: 320, height: 800 })
  await expect(items.first().getByText('$4.50')).toBeInViewport()
  await groceries.screenshot({ path: testInfo.outputPath('category-expanded.png') })
  await week.tap()
  await expect(summary).toContainText('$10.50')
  await expect(summary.getByText('50.2% of total monthly', { exact: true })).toBeVisible()
  await expect(items.first()).toBeHidden()
  await chart.getByRole('button', { name: 'Previous month' }).tap()
  await expect(chart.locator('.month-page')).toHaveCount(1)
  await expect(summary.getByText('<0.1% of total monthly', { exact: true })).toBeVisible()
})

test('monthly, weekly and daily category rows open the matching purchase and receipt', async ({ page, request }) => {
  const actor = await seed(page, request, 'Purchase details')
  const { records } = await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot
  const food = records.categories.find(c => c.name === 'Food')!
  const item = 'Purchase at Harris Teeter'
  const lines = 'Bread $3.00\nMilk $4.25'
  for (const [date, amount, description] of [
    ['2025-12-15', 725, lines],
    ['2025-12-16', 200, 'Apples $2.00'],
  ] as const) {
    await command(request, 'purchase.create', {
      item, merchant: 'Harris Teeter', category_id: food.id, transaction_date: date, amount_minor: amount, description,
    }, actor.id)
  }
  await page.evaluate(() => localStorage.setItem('pigpen-month', '2025-12'))
  await page.goto('/purchases')
  const chart = page.getByRole('region', { name: 'Monthly spending' })
  const summary = chart.locator('summary').filter({ hasText: 'Food' })
  const row = chart.getByRole('button', { name: /Purchase at Harris Teeter.*Dec 15/ })
  const dialog = page.getByRole('dialog', { name: item })
  const receipt = dialog.getByRole('button', { name: 'View image: receipt.png' })
  const close = async () => {
    await dialog.getByRole('button', { name: 'Close dialog' }).tap()
    await expect(dialog).toHaveCount(0)
    await expect(row).toBeVisible()
  }

  await summary.tap()
  await row.getByText('$7.25').tap()
  await expect(dialog.getByText(lines)).toBeVisible()
  await dialog.getByLabel('Attach receipt or bank screenshot').setInputFiles(new URL('../fixtures/receipt.png', import.meta.url).pathname)
  await dialog.getByRole('button', { name: 'Upload image' }).click()
  await expect(receipt).toBeVisible()
  await close()
  await chart.getByRole('button', { name: /Purchase at Harris Teeter.*Dec 16/ }).getByText(item).tap()
  await expect(dialog.getByText('Apples $2.00')).toBeVisible()
  await expect(receipt).toHaveCount(0)
  await close()

  await chart.getByRole('button', { name: /December 2025 15–21:/ }).tap()
  await summary.tap()
  await row.press('Enter')
  await expect(dialog.getByText(lines)).toBeVisible()
  await expect(receipt).toBeVisible()
  await close()

  const day = chart.getByRole('button', { name: 'Mon, Dec 15: $7.25' })
  await day.tap()
  await summary.tap()
  await row.locator('time').tap()
  await expect(dialog.getByText(lines)).toBeVisible()
  await receipt.tap()
  await expect(page.getByRole('dialog', { name: 'Purchase image viewer' })).toBeVisible()
  await page.getByRole('button', { name: 'Close image viewer' }).tap()
  await close()
  await expect(day).toHaveAttribute('aria-pressed', 'true')
})

test('category details slide in both directions and respect reduced motion', async ({ page, request }) => {
  const actor = await seed(page, request, 'Category motion')
  const { records } = await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot
  const category = records.categories.find(c => c.name === 'Food')!
  await command(request, 'purchase.create', {
    item: 'Lunch', amount_minor: 825, category_id: category.id, transaction_date: '2024-05-03',
  }, actor.id)
  await page.evaluate(() => localStorage.setItem('pigpen-month', '2024-05'))
  await page.goto('/purchases')
  const group = page.locator('.category-breakdown details').first()
  await group.scrollIntoViewIfNeeded()
  const height = () => group.evaluate(el => el.getBoundingClientRect().height)
  const collapsed = await height()
  const toggleAndMeasure = () => group.evaluate(async el => {
    el.querySelector('summary')!.click()
    const samples = []
    // Sample the actual layout while the list opens or closes.
    do {
      await new Promise(requestAnimationFrame)
      samples.push(el.getBoundingClientRect().height)
    } while (el.getAnimations({ subtree: true }).some(a => a.playState === 'running'))
    return samples
  })
  const opening = await toggleAndMeasure()
  const expanded = await height()
  expect(expanded).toBeGreaterThan(collapsed)
  expect(opening.some(h => h > collapsed && h < expanded)).toBe(true)
  const closing = await toggleAndMeasure()
  expect(closing.some(h => h > collapsed && h < expanded)).toBe(true)
  expect(await height()).toBe(collapsed)

  const reversal = await group.evaluate(async (el, halfway) => {
    const summary = el.querySelector('summary')!
    summary.click()
    do { await new Promise(requestAnimationFrame) } while (el.getBoundingClientRect().height < halfway)
    const before = el.getBoundingClientRect().height
    summary.click()
    return { before, after: el.getBoundingClientRect().height }
  }, (collapsed + expanded) / 2)
  expect(reversal.before).toBeLessThan(expanded)
  expect(reversal.after).toBeCloseTo(reversal.before, 0)
  await expect.poll(height).toBe(collapsed)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const expected of [expanded, collapsed]) {
    const actual = await group.evaluate(el => {
      el.querySelector('summary')!.click()
      return { height: el.getBoundingClientRect().height, animations: el.getAnimations({ subtree: true }).length }
    })
    expect(actual).toEqual({ height: expected, animations: 0 })
  }
})

test('month slides in the navigation direction and respects reduced motion', async ({ page, request }) => {
  await seed(page, request, 'Month motion')
  await page.evaluate(() => localStorage.setItem('pigpen-month', '2024-12'))
  await page.goto('/purchases')
  const chart = page.getByRole('region', { name: 'Monthly spending', exact: true })
  for (const [button, direction] of [['Next month', 1], ['Previous month', -1]] as const) {
    await chart.getByRole('button', { name: button, exact: true }).click()
    await expect(chart.locator('.month-slide-leave-to')).toHaveCount(1)
    const positions = await chart.evaluate(element => {
      const pages = [...element.querySelectorAll<HTMLElement>('.month-page')]
      for (const node of pages) for (const animation of node.getAnimations()) { animation.pause(); animation.currentTime = 120 }
      return pages.map(node => ({ leaving: node.hasAttribute('inert'), x: new DOMMatrixReadOnly(getComputedStyle(node).transform).m41 }))
    })
    expect(positions).toHaveLength(2)
    expect(positions.find(p => !p.leaving)!.x * direction).toBeGreaterThan(0)
    expect(positions.find(p => p.leaving)!.x * direction).toBeLessThan(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.screenshot({ path: `../output/purchase-slide/slide-${direction}.png` })
    await chart.evaluate(element => { for (const animation of element.getAnimations({ subtree: true })) animation.play() })
    await expect(chart.locator('.month-page')).toHaveCount(1)
    await expect(chart.getByRole('button', { name: 'Next month', exact: true })).toBeEnabled()
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await chart.getByRole('button', { name: 'Next month', exact: true }).click()
  await expect(chart.locator('.month-page')).toHaveCount(1)
  expect(await chart.locator('.month-page').evaluate(node => getComputedStyle(node).transform)).toBe('none')
})

test('current week boundary and swipe starts before lifting the finger', async ({ page, request }) => {
  await page.clock.setFixedTime(new Date('2026-11-08T17:00:00Z'))
  await seed(page, request, 'Current week boundary')
  await page.evaluate(() => localStorage.setItem('pigpen-month', '2027-01'))
  await page.goto('/purchases')
  const chart = page.getByRole('region', { name: 'Monthly spending', exact: true })
  await expect(chart.getByRole('heading', { name: 'November 2026' })).toBeVisible()
  await expect(chart.getByRole('button', { name: 'Next month', exact: true })).toBeDisabled()
  await expect(page.getByRole('combobox', { name: 'Purchased by', exact: true })).toHaveCount(0)
  await expect(chart.getByRole('button', { name: /November 2026 9–15:/ })).toBeDisabled()
  await expect(chart.getByRole('button', { name: /November 2026 2–8:/ })).toBeEnabled()
  const session = await page.context().newCDPSession(page)
  async function beginSwipe(dx: number) {
    await expect(chart.locator('.month-page')).toHaveCount(1)
    await chart.locator('.month-total').scrollIntoViewIfNeeded()
    const box = (await chart.locator('.month-total').boundingBox())!
    const x = box.x + box.width / 2, y = box.y + 20
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= 3; i++) await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 3, y }] })
  }
  // Forward swiping at today's boundary cannot navigate into a future month.
  await beginSwipe(-90)
  const edge = chart.locator('.month-edge-surface')
  const offset = await edge.evaluate(node => new DOMMatrixReadOnly(getComputedStyle(node).transform).m41)
  expect(offset).toBeLessThan(-10)
  expect(offset).toBeGreaterThan(-52)
  expect(await chart.locator('.month-window').evaluate(node => {
    const box = node.getBoundingClientRect()
    return document.elementFromPoint(box.right - 8, box.top + 40) === node
  })).toBe(true)
  await page.screenshot({ path: '../output/purchase-edge/drag.png' })
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(chart.getByRole('heading', { name: 'November 2026' })).toBeVisible()
  await expect(chart.locator('.month-page')).toHaveCount(1)
  await expect.poll(() => edge.evaluate(node => new DOMMatrixReadOnly(getComputedStyle(node).transform).m41)).toBe(0)
  await beginSwipe(-90)
  await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await expect.poll(() => edge.evaluate(node => new DOMMatrixReadOnly(getComputedStyle(node).transform).m41)).toBe(0)
  await expect(chart.getByRole('heading', { name: 'November 2026' })).toBeVisible()
  await beginSwipe(30)
  // The month changes while the finger is still down, after only 18px of travel.
  await expect(chart.getByRole('heading', { name: 'October 2026' })).toBeVisible()
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await session.detach()
  await expect(chart.getByRole('button', { name: 'Next month', exact: true })).toBeEnabled()
  await chart.getByRole('button', { name: 'Next month', exact: true }).click()
  await expect(chart.getByRole('heading', { name: 'November 2026' })).toBeVisible()
  await expect(chart.locator('.month-page')).toHaveCount(1)
  await expect(chart.getByRole('button', { name: 'Next month', exact: true })).toBeDisabled()
  await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); scrollTo(0, 0) })
  await page.screenshot({ path: '../output/purchase-swipe-boundary/mobile.png', fullPage: true })
})
