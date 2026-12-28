import { readFileSync } from 'node:fs'
import { test,expect,type Page } from '@playwright/test'
import { seed,command } from './helpers'
import type { Snapshot,Purchase } from '../../src/api/models'

test.use({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
async function swipe(page:Page,item:string,dx:number,dy=0){
 const card=page.getByRole('button',{name:item,exact:true})
 // Keep the raw touch coordinates clear of the fixed bottom navigation.
 await card.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
 const box=(await card.boundingBox())!
 const x=box.x+box.width*.75,y=box.y+box.height/2
 await drag(page,x,y,dx,dy)
}
async function drag(page:Page,x:number,y:number,dx:number,dy:number){
 const session=await page.context().newCDPSession(page)
 await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]})
 for(let step=1;step<=8;step++)await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*step/8,y:y+dy*step/8}]})
 await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
 await session.detach()
}
async function setup(page:Page,request:Parameters<typeof seed>[1],name:string,description=''){
 const user=await seed(page,request,name)
 const snapshot=await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot
 const category=snapshot.records.categories.find(c=>c.name==='Food')!
 const purchase=await command(request,'purchase.create',{item:name,description,amount_minor:1234,category_id:category.id,transaction_date:'2025-09-10'},user.id) as Purchase
 await page.evaluate(()=>localStorage.setItem('pigpen-month','2025-09'));await page.goto('/purchases')
 return purchase
}

async function seedHistory(page: Page, request: Parameters<typeof seed>[1], month: string) {
  const user = await seed(page, request, `History ${month}`)
  const { records } = await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot
  const food = records.categories.find(c => c.name === 'Food')!
  const gas = records.categories.find(c => c.name === 'Gas')!
  const names = Array.from({ length: 13 }, (_, index) => `History purchase ${index + 1}`)
  for (const [index, item] of names.entries()) {
    await command(request, 'purchase.create', {
      item,
      amount_minor: 100,
      category_id: index === 12 ? gas.id : food.id,
      transaction_date: `${month}-${String(index + 1).padStart(2, '0')}`,
    }, user.id)
  }
  await page.evaluate(value => localStorage.setItem('pigpen-month', value), month)
  await page.goto('/purchases')
  return names.reverse()
}

test('purchase history appends five rows near the bottom and resets with period changes', async ({ page, request, context }) => {
  const names = await seedHistory(page, request, '2023-07')
  const history = page.getByRole('region', { name: 'Purchase history' })
  const rows = history.getByRole('button', { name: /^History purchase / })
  const shown = (start: number, end: number) => expect(rows.locator('.purchase-title')).toHaveText(names.slice(start, end))
  const scrollNearEnd = () => history.evaluate(element => {
    window.scrollBy(0, element.getBoundingClientRect().bottom - window.innerHeight - 120)
  })
  const total = page.getByTestId('month-spending-total')
  await shown(0, 5)
  await expect(page.getByRole('button', { name: 'Show more purchases' })).toHaveCount(0)
  await expect(total).toHaveText('$13.00')
  await page.evaluate(() => window.scrollTo(0, 30))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(30)
  await shown(0, 5)
  await context.setOffline(true)
  await scrollNearEnd()
  await shown(0, 10)
  await scrollNearEnd()
  await shown(0, 13)
  await expect(total).toHaveText('$13.00')
  const week = page.getByRole('button', { name: /^July 2023 10–16:/ })
  await week.tap()
  await shown(0, 4)
  await page.getByRole('button', { name: 'Thu, Jul 13: $1.00' }).tap()
  await shown(0, 1)
  await page.getByRole('button', { name: 'Previous month' }).tap()
  await expect(rows).toHaveCount(0)
  await page.getByRole('button', { name: 'Next month' }).tap()
  await shown(0, 5)
})

test('inline purchase filters combine across months and work offline', async ({ page, request, context }, info) => {
  await page.clock.setFixedTime(new Date('2021-12-19T17:00:00Z'))
  const maya = await seed(page, request, 'Maya History')
  const alex = await command(request, 'user.create', { name: 'Alex History' })
  const grocery = await command(request, 'category.create', { name: 'History groceries', kind: 'expense', allows_subcategories: true }, maya.id)
  const coffee = await command(request, 'category.create', { name: 'History coffee', kind: 'expense', parent_id: grocery.id }, maya.id)
  const home = await command(request, 'category.create', { name: 'History home', kind: 'expense' }, maya.id)
  for (const [item, date, amount, person, category, merchant, description] of [
    ['Weekly groceries', '2021-12-18', 6428, maya, grocery, 'Market', 'Pantry staples'],
    ['Coffee beans', '2021-12-14', 1450, maya, coffee, 'Corner Café', 'Dark roast'],
    ['Dish soap', '2021-12-11', 579, alex, home, 'Market', ''],
    ['Breakfast groceries', '2021-11-23', 2630, maya, grocery, 'Market', ''],
  ] as const) {
    await command(request, 'purchase.create', {
      item, transaction_date: date, amount_minor: amount, category_id: category.id, merchant,
      description: `${description} history-filter-fixture`.trim(),
    }, person.id)
  }

  await page.evaluate(() => localStorage.setItem('pigpen-month', '2021-12'))
  await page.goto('/purchases')
  const history = page.getByRole('region', { name: 'Purchase history' })
  const filters = history.getByRole('button', { name: /^Filters/ })
  const list = history.locator('.purchase-title')
  const search = history.getByRole('searchbox', { name: 'Search purchases' })
  const month = history.getByRole('button', { name: 'This month', exact: true })
  await expect(month).toHaveAttribute('aria-pressed', 'true')
  await expect(list).toHaveText(['Weekly groceries', 'Coffee beans', 'Dish soap'])
  const total = page.locator('.month-page:not([inert])').getByTestId('month-spending-total')
  const chartTotal = await total.textContent()
  await page.getByRole('button', { name: 'Previous month' }).tap()
  await expect(list).toHaveText(['Breakfast groceries'])
  await expect(month).toHaveAttribute('aria-pressed', 'false')
  await month.tap()
  await expect(list).toHaveText(['Weekly groceries', 'Coffee beans', 'Dish soap'])
  await page.getByRole('button', { name: 'Next month' }).tap()
  await expect(total).toHaveText(chartTotal!)

  await context.setOffline(true)
  await search.fill('history-filter-fixture')
  await history.getByRole('button', { name: 'All', exact: true }).tap()
  await expect(list).toHaveText(['Weekly groceries', 'Coffee beans', 'Dish soap', 'Breakfast groceries'])
  await expect(filters).toHaveAttribute('aria-expanded', 'false')
  await expect(history.getByRole('combobox', { name: 'Person' })).toHaveCount(0)
  await filters.tap()
  await expect(filters).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await history.getByRole('button', { name: 'Custom', exact: true }).tap()
  await history.getByLabel('From', { exact: true }).fill('2021-11-23')
  await history.getByLabel('To', { exact: true }).fill('2021-12-14')
  await history.getByRole('combobox', { name: 'Person' }).selectOption(maya.id)
  await history.getByRole('combobox', { name: 'Category' }).selectOption(grocery.id)
  await history.getByRole('combobox', { name: 'Sort by' }).selectOption('amount')
  await expect(list).toHaveText(['Coffee beans', 'Breakfast groceries'])
  await expect(history.getByRole('status')).toHaveText('2 purchases')
  await expect(total).toHaveText(chartTotal!)

  await search.fill('  cafe DARK  ')
  await expect(list).toHaveText(['Coffee beans'])
  await search.fill('unmatched term')
  await expect(history.getByText('No purchases match these filters.')).toBeVisible()
  await search.fill('')
  await history.getByLabel('To', { exact: true }).fill('2021-11-22')
  await expect(history.getByRole('alert')).toHaveText('Choose an end date on or after the start date.')
  await history.getByLabel('To', { exact: true }).fill('2021-12-14')

  await page.setViewportSize({ width: 320, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await history.screenshot({ path: info.outputPath('inline-filters.png') })
  await filters.tap()
  await expect(filters).toHaveAttribute('aria-expanded', 'false')
  await expect(list).toHaveText(['Coffee beans', 'Breakfast groceries'])
  await expect(history.getByRole('button', { name: 'Custom', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test.describe('purchase history on a tall desktop screen', () => {
  test.use({ viewport: { width: 1100, height: 800 }, isMobile: false, hasTouch: false })
  test('fills a tall viewport automatically and then continues on keyboard scroll', async ({ page, request }) => {
    const names = await seedHistory(page, request, '2023-08')
    const history = page.getByRole('region', { name: 'Purchase history' })
    const rows = history.locator('.purchase-title')
    await expect(rows).toHaveText(names.slice(0, 5))
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    await page.setViewportSize({ width: 1100, height: height + 16 })
    await expect(rows).toHaveText(names.slice(0, 10))
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
    await page.keyboard.press('End')
    await expect(rows).toHaveText(names)

    await page.setViewportSize({ width: 1100, height: height + 1500 })
    await page.reload()
    await expect(rows).toHaveText(names)
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height + 1500)

    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Home', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Recent purchases' })).toHaveCount(0)
    await expect(page.locator('.purchase-title')).toHaveCount(0)
    await expect(page.getByRole('link', { name: /View all/ })).toHaveCount(0)
  })
})

test('failed receipt scan holds the page still until dismissed', async ({ page, request }) => {
  await seedHistory(page, request, '2025-08')
  const failed = {
    id: crypto.randomUUID(), status: 'failed', revision: 1,
    error: 'Could not read this receipt. Retry, take a clearer photo, or enter it manually.',
  }
  await page.route('**/api/v1/receipt-scans', route => route.fulfill({ status: 202, json: failed }))
  await page.route('**/api/v1/receipt-scans/' + failed.id, route => route.fulfill({ json: failed }))
  await page.getByRole('button', { name: 'New purchase', exact: true }).tap()
  await page.getByRole('button', { name: 'Scan receipt', exact: true }).tap()
  await page.getByLabel('Or choose an image').setInputFiles('tests/fixtures/scan-receipt.png')
  const popup = page.getByRole('dialog', { name: 'Scan receipt' })
  await expect(popup.getByRole('button', { name: 'Retry scan' })).toBeInViewport()
  const position = await page.evaluate(() => scrollY)
  await drag(page, 190, 510, 0, -250)
  await drag(page, 7, 510, 0, -250)
  expect(await page.evaluate(() => scrollY)).toBe(position)
  await page.setViewportSize({ width: 390, height: 420 })
  await drag(page, 190, 340, 0, -230)
  await expect(popup.getByRole('button', { name: 'Cancel' })).toBeInViewport()
  expect(await page.evaluate(() => scrollY)).toBe(position)
  await page.keyboard.press('Escape')
  await expect(popup).toHaveCount(0)
  await drag(page, 190, 310, 0, -180)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(position)
})

test('scrolling a long recorded purchase keeps the list still and Close in reach', async ({ page, request }, info) => {
  await page.setViewportSize({ width: 390, height: 560 })
  await setup(page, request, 'Long receipt', 'Groceries $1.00\n'.repeat(60))
  const card = page.getByRole('button', { name: 'Long receipt', exact: true })
  await card.evaluate(el => el.scrollIntoView({ block: 'center' }))
  const position = await page.evaluate(() => scrollY)
  expect(position).toBeGreaterThan(0)
  await card.tap()
  const detail = page.getByRole('dialog', { name: 'Long receipt' })
  const close = detail.getByRole('button', { name: 'Close dialog' })
  const amount = detail.getByText('$12.34', { exact: true })
  await expect(amount).toBeInViewport()
  // Pull past the top of the receipt and on the shaded strip beside it.
  await drag(page, 190, 230, 0, 180)
  await drag(page, 8, 230, 0, 180)
  expect(await page.evaluate(() => scrollY)).toBe(position)
  await drag(page, 190, 420, 0, -300)
  await expect(amount).not.toBeInViewport()
  // Continue with touch so a wheel event cannot interrupt the ongoing fling.
  await expect(async () => {
    await drag(page, 190, 440, 0, -320)
    await expect(detail.getByLabel('Attach receipt or bank screenshot')).toBeInViewport({ timeout: 300 })
  }).toPass({ timeout: 8000, intervals: [100] })
  await expect(close).toBeInViewport()
  await page.screenshot({path: info.outputPath('receipt-end.png')})
  expect(await page.evaluate(() => scrollY)).toBe(position)
  await close.tap()
  await expect(detail).toHaveCount(0)
  await expect(card).toBeInViewport()
  expect(await page.evaluate(() => scrollY)).toBe(position)
  await drag(page, 190, 200, 0, 180)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(position)
})

test.describe('desktop purchase details', () => {
  test.use({ viewport: { width: 1100, height: 560 }, isMobile: false, hasTouch: false })
  test('wheel scrolling stays in the popup until Escape', async ({ page, request }) => {
    await setup(page, request, 'Desktop receipt', 'Line item\n'.repeat(55))
    const card = page.getByRole('button', { name: 'Desktop receipt', exact: true })
    await card.evaluate(el => el.scrollIntoView({ block: 'center' }))
    const position = await page.evaluate(() => scrollY)
    expect(position).toBeGreaterThan(0)
    await card.click()
    const detail = page.getByRole('dialog', { name: 'Desktop receipt' })
    await expect(detail).toBeVisible()
    await page.mouse.move(120, 300)
    await page.mouse.wheel(0, -350)
    await page.mouse.move(550, 300)
    await page.mouse.wheel(0, 2500)
    await expect(detail.getByLabel('Attach receipt or bank screenshot')).toBeInViewport()
    expect(await page.evaluate(() => scrollY)).toBe(position)
    await page.keyboard.press('Escape')
    await expect(detail).toHaveCount(0)
    await expect(card).toBeInViewport()
    expect(await page.evaluate(() => scrollY)).toBe(position)
    await page.mouse.wheel(0, -250)
    await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(position)
  })
})

test('purchase details omit empty artwork and open a compact image in a zoomable fullscreen viewer',async({page,request})=>{
 await setup(page,request,'Receipt card')
 const card=page.getByRole('button',{name:'Receipt card',exact:true})
 await card.getByText('$12.34',{exact:true}).tap()
 const dialog=page.getByRole('dialog')
 await expect(dialog).toBeVisible()
 await expect(dialog.getByText(/JPEG, PNG or WebP/)).toHaveCount(0)
 await expect(dialog.locator('img')).toHaveCount(0)
 const popup=await dialog.boundingBox()
 expect(Math.abs(popup!.y+popup!.height/2-844/2)).toBeLessThan(2)
 await expect(dialog.getByRole('button',{name:'Upload image',exact:true})).toHaveCount(0)
 await page.getByLabel('Attach receipt or bank screenshot').setInputFiles('tests/fixtures/receipt.png')
 await expect(dialog.getByRole('button',{name:'Upload image',exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Upload image',exact:true}).click()
 const image=dialog.getByRole('img',{name:'receipt.png',exact:true})
 await expect(image).toBeVisible()
 await expect.poll(()=>image.evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true)
 expect((await image.boundingBox())!.height).toBeLessThanOrEqual(120)
 await expect(dialog.getByRole('button',{name:'Upload image',exact:true})).toHaveCount(0)
 const preview=await image.boundingBox(),withImage=await dialog.boundingBox()
 expect(Math.abs(preview!.x+preview!.width/2-(withImage!.x+withImage!.width/2))).toBeLessThan(2)
 expect(Math.abs(withImage!.y+withImage!.height/2-844/2)).toBeLessThan(2)
 await dialog.getByRole('button',{name:'View image: receipt.png',exact:true}).tap()
 const viewer=page.getByRole('dialog',{name:'Purchase image viewer',exact:true})
 await expect(viewer).toBeVisible()
 expect((await viewer.boundingBox())!.height).toBe(844)
 const photo=viewer.getByRole('img',{name:'receipt.png',exact:true})
 await expect.poll(()=>photo.evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true)
 const stage=viewer.locator('.photo-stage'), box=(await stage.boundingBox())!
 const session=await page.context().newCDPSession(page)
 const cx=box.x+box.width/2,cy=box.y+box.height/2
 await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:cx-35,y:cy},{id:2,x:cx+35,y:cy}]})
 for(let step=1;step<=6;step++)await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:cx-35-step*12,y:cy},{id:2,x:cx+35+step*12,y:cy}]})
 await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
 await expect(viewer.getByRole('button',{name:'Reset image zoom'})).not.toHaveText('100%')
 const before=await photo.evaluate(img=>getComputedStyle(img).transform)
 await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:cx,y:cy}]})
 await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:cx+65,y:cy+20}]})
 await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
 expect(await photo.evaluate(img=>getComputedStyle(img).transform)).not.toBe(before)
 await viewer.getByRole('button',{name:'Reset image zoom'}).tap()
 await expect(viewer.getByRole('button',{name:'Reset image zoom'})).toHaveText('100%')
 await stage.tap();await stage.tap()
 await expect(viewer.getByRole('button',{name:'Reset image zoom'})).toHaveText('250%')
 await page.screenshot({path:'../output/purchase-images/mobile-viewer.png'})
 await viewer.getByRole('button',{name:'Zoom out',exact:true}).tap()
 await expect(viewer.getByRole('button',{name:'Reset image zoom'})).toHaveText('167%')
 await viewer.getByRole('button',{name:'Close image viewer'}).tap()
 await expect(viewer).toHaveCount(0)
 await expect(dialog).toBeVisible()
 await expect(dialog.getByRole('button',{name:'View image: receipt.png',exact:true})).toBeFocused()
 await dialog.getByRole('button',{name:'View image: receipt.png',exact:true}).tap()
 await page.keyboard.press('Escape')
 await expect(viewer).toHaveCount(0)
 await expect(dialog).toBeVisible()
 await dialog.getByRole('button',{name:'View image: receipt.png',exact:true}).tap()
 await expect(viewer).toBeVisible()
 const dragBox=(await viewer.locator('.photo-stage').boundingBox())!
 const dragX=dragBox.x+dragBox.width/2,dragY=dragBox.y+dragBox.height/2
 async function pull(distance:number,cancel=false){
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:dragX,y:dragY}]})
  for(let step=1;step<=8;step++)await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:dragX+step,y:dragY+distance*step/8}]})
  await expect.poll(async()=>Math.abs(await photo.evaluate(img=>new DOMMatrixReadOnly(getComputedStyle(img).transform).m42)-distance)).toBeLessThan(2)
  await session.send('Input.dispatchTouchEvent',{type:cancel?'touchCancel':'touchEnd',touchPoints:[]})
 }
 await pull(60)
 await expect(viewer).toBeVisible()
 await expect.poll(()=>photo.evaluate(img=>new DOMMatrixReadOnly(getComputedStyle(img).transform).m42)).toBe(0)
 await pull(150,true)
 await expect(viewer).toBeVisible()
 await expect.poll(()=>photo.evaluate(img=>new DOMMatrixReadOnly(getComputedStyle(img).transform).m42)).toBe(0)
 await pull(160)
 await expect(viewer).toHaveCount(0)
 await expect(dialog).toBeVisible()
 await expect(dialog.getByRole('button',{name:'View image: receipt.png',exact:true})).toBeFocused()
 await page.screenshot({path:'../output/purchase-images/mobile-detail.png'})
 await session.detach()
 await page.getByRole('button',{name:'Close dialog',exact:true}).click()
 await card.getByRole('img').tap()
 await expect(dialog.getByRole('img',{name:'receipt.png',exact:true})).toBeVisible()
 await page.getByRole('button',{name:'Close dialog',exact:true}).click()
 await card.focus();await page.keyboard.press('Enter');await expect(dialog).toBeVisible()
})

test('purchase details show a single description and upload two side-by-side attachments', async ({ page, request }) => {
 const description = 'Bread $3.00\nMilk $4.25'
 await setup(page, request, 'Grocery receipt', description)
 await page.getByRole('button', { name: 'Grocery receipt', exact: true }).tap()
 const dialog = page.getByRole('dialog', { name: 'Grocery receipt' })
 await expect(dialog.getByText(description)).toBeVisible()
 await expect(dialog.getByRole('button', { name: 'Edit purchase' })).toBeVisible()
 await expect(dialog.getByRole('button', { name: 'Delete purchase' })).toBeVisible()
 const buffer = readFileSync(new URL('../fixtures/receipt.png', import.meta.url))
 await dialog.getByLabel('Attach receipt or bank screenshot').setInputFiles([
  { name: 'Receipt.png', mimeType: 'image/png', buffer },
  { name: 'Bank screenshot.png', mimeType: 'image/png', buffer },
 ])
 await dialog.getByRole('button', { name: 'Upload images', exact: true }).tap()
 const first = dialog.getByRole('button', { name: 'View image: Receipt.png' })
 const second = dialog.getByRole('button', { name: 'View image: Bank screenshot.png' })
 await expect(first).toBeVisible()
 await expect(second).toBeVisible()
 const left = (await first.boundingBox())!
 const right = (await second.boundingBox())!
 expect(left.y).toBe(right.y)
 expect(left.x + left.width).toBeLessThan(right.x)
 await second.tap()
 await expect(page.getByRole('dialog', { name: 'Purchase image viewer' }).getByRole('img', { name: 'Bank screenshot.png' })).toBeVisible()
 await page.getByRole('button', { name: 'Close image viewer' }).tap()
 await expect(second).toBeFocused()
 page.once('dialog', confirm => confirm.accept())
 await dialog.getByRole('button', { name: 'Remove attachment: Bank screenshot.png' }).tap()
 await expect(second).toHaveCount(0)
 await expect(first).toBeVisible()
})

test('swipe reveals delete, confirmation can cancel, and failed deletion retries safely',async({page,request})=>{
 const purchase=await setup(page,request,'Swipe card')
 await swipe(page,'Swipe card',-20)
 await expect(page.getByRole('button',{name:'Delete Swipe card',exact:true})).toBeHidden()
 await swipe(page,'Swipe card',-100)
 await expect(page.getByRole('dialog')).toHaveCount(0)
 const remove=page.getByRole('button',{name:'Delete Swipe card',exact:true})
 await expect(remove).toBeVisible();await remove.tap()
 await expect(page.getByRole('dialog')).toContainText('It will be removed from spending totals.')
 await page.getByRole('button',{name:'Cancel',exact:true}).tap()
 expect((await (await request.get('/api/v1/purchases?month=2025-09')).json()).items.some((p:Purchase)=>p.id===purchase.id)).toBe(true)
 await swipe(page,'Swipe card',0,-60)
 await expect(page.getByRole('dialog')).toHaveCount(0)
 await swipe(page,'Swipe card',-100)
 await remove.tap()
 const operationIds:string[]=[]
 await page.route('**/api/v1/operations',async route=>{
  const op=route.request().postDataJSON()
  if(op.kind!=='purchase.delete'){await route.continue();return}
  operationIds.push(op.operation_id)
  if(operationIds.length===1){await route.fetch();await route.fulfill({status:503,json:{error:{message:'Response interrupted'}}})}
  else await route.continue()
 })
 await page.getByRole('button',{name:'Delete purchase',exact:true}).tap()
 await expect(page.getByRole('alert')).toContainText('saved on this device')
 await page.getByRole('button',{name:'Retry saved submission',exact:true}).tap()
 await expect(page.getByRole('dialog')).toHaveCount(0)
 expect(operationIds).toHaveLength(2);expect(operationIds[0]).toBe(operationIds[1])
 await expect(page.getByRole('button',{name:'Swipe card',exact:true})).toHaveCount(0)
 expect((await (await request.get('/api/v1/purchases?month=2025-09')).json()).items.some((p:Purchase)=>p.id===purchase.id)).toBe(false)
})

test('camera roll converts a browser-readable attachment with a HEIC label', async ({page, request}) => {
 await setup(page,request,'Library attachment')
 await page.getByRole('button',{name:'Library attachment',exact:true}).getByText('$12.34',{exact:true}).tap()
 const picker = page.getByLabel('Attach receipt or bank screenshot')
 await expect(picker).toHaveAttribute('accept', /image\/heif/)
 await picker.setInputFiles({ name:'IMG_1234.HEIC', mimeType:'image/heic', buffer:readFileSync('tests/fixtures/receipt.png') })
 await page.getByRole('button',{name:'Upload image',exact:true}).click()
 await expect(page.getByRole('img',{name:'IMG_1234.png',exact:true})).toBeVisible()
})
