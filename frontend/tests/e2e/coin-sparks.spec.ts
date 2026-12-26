import { test, expect, type Page, type TestInfo } from '@playwright/test'
import { seed, command } from './helpers'

async function checkBurst(page: Page, info: TestInfo, name: string) {
  const canvas = page.locator('canvas.coin-sparks')
  await expect(canvas).toHaveCount(1)
  await expect(canvas).toHaveAttribute('aria-hidden','true')
  await expect(canvas).toHaveCSS('pointer-events','none')
  await expect.poll(() => canvas.evaluate((c: HTMLCanvasElement) => {
    const pixels = c.getContext('2d')!.getImageData(0,0,c.width,c.height).data
    return pixels.some((v,i) => i%4 === 3 && v > 100)
  })).toBe(true)
  const first = await canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL())
  await expect.poll(()=>canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL())).not.toBe(first)
  // Observe a fully opened fan without changing the animation clock.
  const counts = await canvas.evaluate((c: HTMLCanvasElement) => new Promise<number[]>(resolve => {
    const ctx = c.getContext('2d')!
    const clear = ctx.clearRect.bind(ctx)
    const image = ctx.drawImage.bind(ctx)
    const fill = ctx.fill.bind(ctx)
    let coins = 0, glints = 0
    ctx.clearRect = (...args) => {
      if (coins === 4 && glints === 7) resolve([coins,glints])
      coins = glints = 0
      clear(...args)
    }
    ctx.drawImage = (...args: Parameters<typeof image>) => { coins++; image(...args) }
    ctx.fill = () => {
      if (ctx.fillStyle === '#eca619') glints++
      fill()
    }
    setTimeout(()=>resolve([coins,glints]),1500)
  }))
  expect(counts).toEqual([4,7])
  await page.screenshot({path:info.outputPath(name+'.png')})
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await expect(canvas).toHaveCount(0,{timeout:2500})
}

async function manual(page: Page, item: string) {
  await page.getByRole('button',{name:'New purchase',exact:true}).click()
  await page.getByRole('button',{name:'Enter manually'}).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Item or service').fill(item)
  await dialog.getByLabel('Amount ($)',{exact:true}).fill('18.50')
  await dialog.getByLabel('Category',{exact:true}).selectOption({label:'Food'})
  return dialog.getByRole('button',{name:'Save',exact:true})
}

test('confirmed purchase sparks once, reduced motion and offline queue stay still',async({page,request,context},info)=>{
  await page.setViewportSize({width:390,height:844})
  await seed(page,request,'Coin buyer')
  await page.goto('/purchases')
  const save = await manual(page,'Coffee beans')
  await page.getByLabel('Amount ($)',{exact:true}).fill('0')
  await save.click()
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
  await expect(page.locator('.coin-sparks')).toHaveCount(0)
  await page.getByLabel('Amount ($)',{exact:true}).fill('18.50')
  let release!:()=>void
  const gate = new Promise<void>(resolve=>{release=resolve})
  await page.route('**/api/v1/operations',async route=>{
    if (route.request().postDataJSON().kind==='purchase.create') await gate
    await route.continue()
  })
  await save.click()
  await expect(page.getByRole('button',{name:'Saving…'})).toBeVisible()
  await expect(page.locator('.coin-sparks')).toHaveCount(0)
  release()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await checkBurst(page,info,'purchase')
  await expect(page.getByRole('button',{name:'Coffee beans'})).toHaveCount(1)
  await page.emulateMedia({reducedMotion:'reduce'})
  await (await manual(page,'Quiet purchase')).click()
  await expect(page.getByRole('button',{name:'Quiet purchase'})).toHaveCount(1)
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  await expect(page.locator('.coin-sparks')).toHaveCount(0)
  await page.emulateMedia({reducedMotion:'no-preference'})
  await context.setOffline(true)
  await (await manual(page,'Queued purchase')).click()
  await expect(page.getByText('1 purchase waiting to sync.',{exact:true})).toBeVisible()
  await expect(page.locator('.coin-sparks')).toHaveCount(0)
  await context.setOffline(false)
  await expect(page.getByRole('button',{name:'Queued purchase'})).toHaveCount(1)
  await expect(page.locator('.coin-sparks')).toHaveCount(0)
})

test('new request, approval card and open approval dialog show one burst each',async({page,request},info)=>{
  await seed(page,request,'Coin reviewer')
  const owner = await command(request,'user.create',{name:'Coin requester'})
  for(const item of ['Desk light','Bookcase']) await command(request,'request.create',{item,amount_minor:4800},owner.id)
  await page.goto('/approvals')
  const card = page.getByRole('article',{name:'Desk light',exact:true})
  await card.getByRole('button',{name:'Approve',exact:true}).click()
  await expect(card.getByRole('button',{name:'Approved',exact:true})).toBeDisabled()
  await checkBurst(page,info,'approved')
  await page.setViewportSize({width:320,height:650})
  await page.getByRole('button',{name:'Bookcase',exact:true}).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button',{name:'Approve',exact:true}).click()
  await expect(dialog.locator('.coin-sparks')).toHaveCount(1)
  await checkBurst(page,info,'dialog')
  await page.keyboard.press('Escape')
  await page.getByRole('button',{name:'Request approval',exact:true}).click()
  await dialog.getByLabel('Proposed purchase').fill('Kitchen shelf')
  await dialog.getByLabel('Estimated amount ($)',{exact:true}).fill('30')
  await dialog.getByRole('button',{name:'Submit request'}).click()
  await expect(dialog).toHaveCount(0)
  await checkBurst(page,info,'requested')
})
