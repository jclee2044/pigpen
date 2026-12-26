import {test,expect} from '@playwright/test'
import {seed} from './helpers'

test('a delayed app bundle leaves the whole viewport pink until startup mounts', async ({ page }) => {
 await page.setViewportSize({ width: 390, height: 844 })
 let release!: () => void
 const gate = new Promise<void>(resolve => { release = resolve })
 await page.route(/\/(src\/main\.ts|assets\/index-[^/]+\.js)$/, async route => {
  await gate
  await route.continue()
 })
 try {
  await page.goto('/', { waitUntil: 'commit' })
  await expect(page.locator('#app:empty')).toBeAttached()
  for (const selector of ['html', 'body', '#app']) {
   await expect(page.locator(selector)).toHaveCSS('background-color', 'rgb(246, 220, 228)')
  }
 } finally {
  release()
 }
 await expect(page.locator('.startup-loading canvas')).toBeVisible()
 await expect(page.locator('html')).not.toHaveClass(/launching/)
})

test('cached launches show the chase for 2.5 seconds and navigation skips it',async({page,request})=>{
 await seed(page,request,'Cached launch actor')
 await page.evaluate(()=>localStorage.setItem('pigpen-dark-mode','true'))
 await page.clock.install({time:new Date('2026-12-01T12:00:00Z')})
 await page.clock.pauseAt(new Date('2026-12-01T12:00:01Z'))
 const synced=page.waitForResponse(response=>response.url().includes('/sync/pull?'))
 await page.reload()
 await synced
 await page.clock.runFor(2499)
 await expect(page.locator('.startup-loading canvas')).toBeVisible()
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
 await expect(page.locator('html')).toHaveCSS('filter','none')
 await expect(page.locator('main.loading-screen')).toHaveCSS('background-color','rgb(73, 48, 62)')
 await expect(page.locator('.startup-loading .brand-logo')).toHaveCSS('color','rgb(242, 169, 194)')
 await expect(page.locator('.loading-lettering')).toHaveCSS('fill','rgb(242, 169, 194)')
 await expect(page.locator('.app-header')).toHaveCount(0)
 await page.clock.runFor(1)
 await expect(page.getByTestId('selected-profile')).toHaveText('Cached launch actor')
 await expect(page.locator('.app-header .brand-logo .brand-pig')).toBeVisible()
 await expect(page.locator('.loading-lettering')).toHaveCount(0)
 await page.getByRole('link',{name:'Budget',exact:true}).click()
 await expect(page.getByLabel('Budget month')).toBeVisible()
 await expect(page.locator('.startup-loading')).toHaveCount(0)
})

test('centered startup chase and pull refresh wheel respect reduced motion',async({page,request},info)=>{
 await page.setViewportSize({width:390,height:844})
 let release!:()=>void
 let gate=new Promise<void>(resolve=>{release=resolve})
 await page.route('**/api/v1/sync/snapshot',async route=>{await gate;await route.continue()})
 await page.goto('/')
 const startup=page.getByRole('status').filter({hasText:'Loading...'})
 await expect(startup).toBeVisible()
 await expect(startup).toHaveCSS('background-color','rgba(0, 0, 0, 0)')
 await expect(startup).toHaveCSS('background-image','none')
 await expect(startup).toHaveCSS('box-shadow','none')
 const screen=page.locator('main.loading-screen')
 await expect(screen).toHaveCSS('background-color','rgb(246, 220, 228)')
 const canvas=startup.locator('canvas')
 const logo=startup.locator('.brand-logo')
 const lettering=startup.locator('.loading-lettering')
 await expect(logo).toHaveCSS('color','rgb(169, 70, 101)')
 await expect(logo.locator('image')).toHaveCount(2)
 await expect(lettering).toHaveCSS('fill','rgb(169, 70, 101)')
 await expect(lettering).toHaveAttribute('aria-hidden','true')
 await expect(startup.locator('.sr-only')).toHaveText('Loading...')
 const frame=()=>canvas.evaluate(c=>c.toDataURL())
 await expect(canvas).toBeVisible()
 const first=await frame()
 await expect.poll(async()=>await frame()!==first).toBe(true)
 for(const [width,height] of [[320,568],[390,844],[568,320],[844,390],[1440,900]] as const){
  await page.setViewportSize({width,height})
  expect(await screen.boundingBox()).toEqual({x:0,y:0,width,height})
  const box=await startup.boundingBox()
  if(width<=390)expect(box!.width).toBe(width)
  expect(Math.abs(box!.y+box!.height/2-height/2)).toBeLessThan(2)
  let bottom=0
  for(const item of [logo,canvas,lettering]){
   const bounds=await item.boundingBox()
   expect(bounds!.height).toBeGreaterThan(0)
   expect(bounds!.y).toBeGreaterThan(bottom)
   expect(Math.abs(bounds!.x+bounds!.width/2-width/2)).toBeLessThan(2)
   bottom=bounds!.y+bounds!.height
  }
  expect(bottom).toBeLessThan(height)
 }
 await page.setViewportSize({width:390,height:844})
 await page.emulateMedia({reducedMotion:'reduce'})
 await expect.poll(()=>canvas.evaluate(c=>{
  const ctx=c.getContext('2d')!
  const half=c.width/2
  return [0,half].every(x=>ctx.getImageData(x,0,half,c.height).data.some(channel=>channel>0))
 })).toBe(true)
 const still=await frame()
 await page.screenshot({path:info.outputPath('startup.png')})
 await page.waitForTimeout(150)
 expect(await frame()===still).toBe(true)
 release();await expect(startup).toHaveCount(0);await page.unroute('**/api/v1/sync/snapshot')
 await seed(page,request,'Loading test actor')
 await page.goto('/wish-lists');await page.getByRole('button',{name:'Add wish'}).click()
 await page.getByLabel('Wish name').fill('Loading test wish')
 await page.getByLabel('Price ($)',{exact:true}).fill('12')
 gate=new Promise<void>(resolve=>{release=resolve})
 await page.route('**/api/v1/operations',async route=>{await gate;await route.continue()})
 await page.getByRole('button',{name:'Save wish',exact:true}).click()
 await expect(page.getByRole('dialog').getByRole('status')).toHaveText('Loading...')
 await expect(page.getByRole('dialog').locator('.app-loading')).toHaveCSS('align-items','center')
 await page.screenshot({path:info.outputPath('saving.png')})
 release();await expect(page.getByRole('dialog')).toHaveCount(0)
 await page.unroute('**/api/v1/operations')
 gate=new Promise<void>(resolve=>{release=resolve})
 await page.route('**/api/v1/sync/pull?**',async route=>{await gate;await route.continue()})
 await page.evaluate(()=>{
  const el=document.querySelector('main')!
  for(const [type,y] of [['touchstart',220],['touchmove',400],['touchend',400]] as const){
   const t=new Touch({identifier:1,target:el,clientX:180,clientY:y})
   el.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,touches:type==='touchend'?[]:[t],changedTouches:[t]}))
  }
 })
 const pull=page.locator('.pull-refresh')
 await expect(pull).toHaveText('Syncing…')
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:844})
  for(const theme of ['light','dark']){
   await page.evaluate(t=>document.documentElement.dataset.theme=t,theme)
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
   await expect(pull.locator('.refresh-wheel')).toBeVisible()
   await expect(pull.locator('img')).toHaveCount(0)
  }
 }
 await page.setViewportSize({width:390,height:844})
 await page.screenshot({path:info.outputPath('refresh-dark.png')})
 release();await expect(page.locator('.pull-refresh')).not.toHaveClass(/refreshing/)
})

test('startup keeps the first screen covered until its artwork is decoded',async({page,request})=>{
 await seed(page,request,'Artwork actor')
 let release!:()=>void
 const gate=new Promise<void>(resolve=>{release=resolve})
 const portrait=/\/pig-face(?:-[\w-]+)?\.webp(?:\?.*)?$/
 await page.route(portrait,async route=>{await gate;await route.continue()})
 const requested=page.waitForRequest(portrait)
 try {
  await page.reload({waitUntil:'domcontentloaded'})
  await requested
  await page.waitForTimeout(2700)
  await expect(page.locator('.startup-loading')).toBeVisible({timeout:500})
  await expect(page.locator('.dashboard-intro')).toBeHidden()
 } finally {release()}
 await expect(page.locator('.startup-loading')).toHaveCount(0)
 expect(await page.locator('.dashboard-intro img.pig').first().evaluate(img=>
  img instanceof HTMLImageElement && img.complete && img.naturalWidth>0)).toBe(true)
})
