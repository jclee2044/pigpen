import { expectStoredPhoto, fitCameraFixture, photoSample } from './receiptPhoto'
import { existsSync, readFileSync } from 'node:fs'
import { test,expect } from '@playwright/test'
import { seed,command } from './helpers'
import type { Snapshot } from '../../src/api/models'
import type { ReceiptScan } from '../../src/api/receipts'

test('photo upload, queue and reading show distinct progress', async ({page,request}, info) => {
 const user = await seed(page,request,'Receipt progress tester')
 const upload = Promise.withResolvers<void>()
 const id = crypto.randomUUID()
 let status: ReceiptScan['status'] = 'queued'
 const scan = (): ReceiptScan => ({
  id, actor_id:user.id, revision:1, status, error:null, purchase_id:null,
  expired_at:null, keep_indefinitely:false, created_at:new Date().toISOString(),
  expires_at:'2035-01-01T00:00:00Z',
  suggestions:status==='ready'?{item:'Progress receipt',merchant:'Market',amount_minor:795,transaction_date:null,
   description:'',line_items:[],warnings:[]}:null,
 })
 await page.route('**/api/v1/receipt-scans', async route => {
  await upload.promise
  await route.fulfill({status:201,json:scan()})
 })
 await page.route('**/api/v1/receipt-scans/'+id, route => route.fulfill({json:scan()}))
 await page.goto('/purchases')
 await page.getByRole('button',{name:'New purchase',exact:true}).click()
 await page.getByRole('button',{name:'Scan receipt',exact:true}).click()
 await page.getByLabel('Or choose an image').setInputFiles('tests/fixtures/scan-receipt.png')
 const progress = page.locator('.receipt-progress')
 const artwork = progress.locator('img')
 await expect(progress).toHaveText('Sending photo…')
 await expect(page.getByRole('dialog',{name:'Scan receipt'})).toHaveCSS('user-select','none')
 await expect(artwork).toHaveAttribute('src',/receipt-sending.*#active$/)
 await page.emulateMedia({reducedMotion:'reduce'})
 await expect(artwork).toHaveAttribute('src',/receipt-sending[^#]+$/)
 await expect.poll(()=>artwork.evaluate((image:HTMLImageElement)=>image.complete&&image.naturalWidth>0)).toBe(true)
 const still = await artwork.screenshot()
 expect((await artwork.screenshot()).equals(still)).toBe(true)
 await page.emulateMedia({reducedMotion:'no-preference'})
 await expect(artwork).toHaveAttribute('src',/receipt-sending.*#active$/)
 await expect.poll(async ()=>(await artwork.screenshot()).equals(still)).toBe(false)
 await progress.screenshot({path:info.outputPath('sending.png')})
 upload.resolve()
 await expect(progress).toHaveText('Waiting to read receipt…')
 await expect(progress.locator('img')).toHaveAttribute('src',/receipt-sending[^#]+$/)
 status='processing'
 await expect(progress).toHaveText('Reading receipt…')
 await expect(progress.locator('img')).toHaveAttribute('src',/receipt-reader.*#active$/)
 await progress.screenshot({path:info.outputPath('reading.png')})
 status='ready'
 await expect(page.getByLabel('Item or service')).toHaveValue('Progress receipt')
 await expect(progress).toHaveCount(0)
})

test('handwritten restaurant tip survives review and appears in the saved purchase',async({page,request})=>{
 test.skip(!existsSync('../tools/fixtures/receipt-photos/tips/longboards.jpg'), 'Local receipt photograph is unavailable')
 await page.addInitScript(()=>localStorage.setItem('pigpen-show-cents','false'))
 const user=await seed(page,request,'Restaurant receipt tester')
 await page.goto('/purchases')
 await page.getByRole('button',{name:'New purchase',exact:true}).click()
 await page.getByRole('button',{name:'Scan receipt',exact:true}).click()
 await page.getByLabel('Or choose an image').setInputFiles('../tools/fixtures/receipt-photos/tips/longboards.jpg')
 await expect(page.getByLabel('Amount ($)',{exact:true})).toHaveValue('44.31',{timeout:30000})
 await expect(page.getByLabel('Description',{exact:true})).toHaveValue(/Tip — \$3\.00$/)
 await page.getByLabel('Category',{exact:true}).last().selectOption({label:'Food'})
 await page.getByLabel('I verified everything above is accurate').check()
 await page.getByRole('button',{name:'Save',exact:true}).click()
 await expect(page.getByRole('dialog')).toHaveCount(0)
 const snapshot=await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot
 const purchase=snapshot.records.purchases.find(p=>p.purchaser_id===user.id)!
 expect(purchase.amount_minor).toBe(4431)
 await page.goto('/purchases?detail='+purchase.id)
 const detail=page.getByRole('dialog')
 await expect(detail.locator('.metric-value')).toHaveText('$44.31')
 await expect(detail).toContainText('Tip — $3.00')
})

test('real OCR review after cancel and rescan, interrupted save replay, attachment and retention',async({page,request})=>{
 await page.setViewportSize({width:390,height:844})
 const user=await seed(page,request,'Receipt tester')
 await page.goto('/purchases')
 async function scanReceipt(){
  await page.getByRole('button',{name:'New purchase',exact:true}).click()
  await page.getByRole('button',{name:'Scan receipt',exact:true}).click()
  await page.getByLabel('Or choose an image').setInputFiles('tests/fixtures/scan-receipt.png')
  await expect(page.getByLabel('Item or service')).toHaveValue('Purchase at PIGPEN MARKET',{timeout:20000})
 }
 await scanReceipt()
 await page.getByRole('button',{name:'Cancel',exact:true}).click()
 await expect(page.getByRole('dialog')).toHaveCount(0)
 await page.reload()
 await scanReceipt()
 await expect(page.getByLabel('Amount ($)',{exact:true})).toHaveValue('7.95')
 await expect(page.getByLabel('Description',{exact:true})).toHaveValue(/Apples/)
 await expect(page.getByText('Scan details',{exact:true})).toHaveCount(0)
 await expect(page.getByText('Adjust crop',{exact:true})).toHaveCount(0)
 await expect(page.getByRole('button',{name:'Adjust receipt corners'}).locator('.crop-icon img')).toBeVisible()
 await page.getByAltText('Receipt photo',{exact:true}).tap()
 const editor=page.getByRole('dialog',{name:'Adjust crop'})
 await expect(editor.getByRole('button',{name:'Top left corner'})).toBeVisible()
 await page.getByRole('button',{name:'Enlarge receipt photo',exact:true}).click()
 await page.getByRole('button',{name:'Zoom in',exact:true}).click()
 await expect(page.getByRole('button',{name:'Reset image zoom',exact:true})).toHaveText('150%')
 await page.getByRole('button',{name:'Close image viewer',exact:true}).click()
 await editor.getByRole('button',{name:'Cancel',exact:true}).tap()
 const retention=page.locator('.receipt-retention')
 const retentionBox=await retention.getByRole('checkbox').locator('..').boundingBox()
 const helpBox=await retention.locator('p').boundingBox()
 expect(helpBox!.y-(retentionBox!.y+retentionBox!.height)).toBeLessThanOrEqual(5)
 expect(await retention.locator('p').evaluate(el=>getComputedStyle(el).fontSize)).toBe('12px')
 await expect(page.getByText(/Review the receipt, including handwritten/)).toHaveCount(0)
 await expect(page.getByText(/Line items may be incomplete or misread/)).toHaveCount(0)
 const before=(await (await request.get('/api/v1/sync/snapshot')).json()) as Snapshot
 expect(before.records.purchases.filter(p=>p.purchaser_id===user.id)).toHaveLength(0)
 await expect(page.getByRole('button',{name:'Save',exact:true})).toBeDisabled()
 await page.getByLabel('Item or service').fill('Reviewed groceries')
 await page.getByLabel('Category',{exact:true}).last().selectOption({label:'Food'})
 if(await page.getByLabel('I verified everything above is accurate').count())await page.getByLabel('I verified everything above is accurate').check()
 const keepBox=await page.getByLabel('Keep photo indefinitely').boundingBox()
 const keepLabel=await page.getByLabel('Keep photo indefinitely').locator('..').boundingBox()
 expect(Math.abs(keepBox!.y-keepLabel!.y)).toBeLessThan(4)
 await page.getByLabel('Keep photo indefinitely').check()
 await page.screenshot({path:'../output/receipt-scan/review-mobile.png',fullPage:true})
 const ids:string[]=[]
 const firstSave = Promise.withResolvers<void>()
 await page.route('**/api/v1/operations',async route=>{
  const op=route.request().postDataJSON()
  if(op.kind!=='receipt.confirm'){await route.continue();return}
  ids.push(op.operation_id)
  if(ids.length===1){await firstSave.promise;await route.fetch();await route.fulfill({status:503,json:{error:{message:'Interrupted response'}}})}else await route.continue()
 })
 await page.getByRole('button',{name:'Save',exact:true}).click()
 await expect(page.locator('.receipt-progress', {hasText:'Saving purchase…'}).locator('img')).toHaveAttribute('src',/receipt-saving.*#active$/)
 firstSave.resolve()
 await expect(page.getByRole('alert')).toContainText('saved on this device')
 await page.getByRole('button',{name:'Retry saved submission',exact:true}).click()
 await expect(page.getByRole('dialog')).toHaveCount(0)
 expect(ids).toHaveLength(2);expect(ids[0]).toBe(ids[1])
 const after=await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot
 const purchases=after.records.purchases.filter(p=>p.purchaser_id===user.id)
 expect(purchases).toHaveLength(1);expect(purchases[0]!.amount_minor).toBe(795)
 const photo=after.records.attachments.find(x=>x.purchase_id===purchases[0]!.id)!
 expect(photo.keep_indefinitely).toBe(true)
 expect((await request.get('/api/v1/attachments/'+photo.id+'/content')).ok()).toBe(true)
 await page.goto('/purchases?detail='+purchases[0]!.id)
 await expect(page.getByLabel('Keep photo indefinitely')).toBeChecked()
 await expect(page.getByText('Scan details',{exact:true})).toHaveCount(0)
 const scan = await (await request.get('/api/v1/receipt-scans/'+photo.receipt_scan_id)).json()
 expect(scan.suggestions).not.toHaveProperty('evidence')
 expect(scan.suggestions).not.toHaveProperty('parser_version')
 await page.getByLabel('Keep photo indefinitely').uncheck()
 await expect.poll(async()=>{const s=await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot;return s.records.attachments.find(x=>x.id===photo.id)?.keep_indefinitely}).toBe(false)
 await page.screenshot({path:'../output/receipt-scan/detail-mobile.png',fullPage:true})
})

test('fresh scan after closing, duplicate warning and explicit override',async({page,request})=>{
 const user=await seed(page,request,'Receipt resume')
 const snap=await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot
 await command(request,'purchase.create',{item:'Earlier receipt',amount_minor:795,category_id:snap.records.categories.find(c=>c.name==='Food')!.id,transaction_date:'2026-11-09',merchant:'PIGPEN MARKET'},user.id)
 await page.goto('/purchases');await page.getByRole('button',{name:'New purchase',exact:true}).click();await page.getByRole('button',{name:'Scan receipt',exact:true}).click()
 await page.getByLabel('Or choose an image').setInputFiles('tests/fixtures/scan-receipt.png')
 await expect(page.getByLabel('Item or service')).toBeVisible({timeout:20000})
 await page.getByLabel('Item or service').fill('Unsaved receipt edit')
 await page.getByRole('button',{name:'Close dialog',exact:true}).click()
 const confirmation=page.getByRole('dialog',{name:'Continue without saving?',exact:true})
 await expect(confirmation).toBeVisible()
 await confirmation.getByRole('button',{name:'Keep editing',exact:true}).click()
 await expect(page.getByLabel('Item or service')).toHaveValue('Unsaved receipt edit')
 await page.getByRole('button',{name:'Close dialog',exact:true}).click()
 await page.keyboard.press('Escape')
 await expect(confirmation).toHaveCount(0)
 await expect(page.getByLabel('Item or service')).toHaveValue('Unsaved receipt edit')
 await page.getByRole('button',{name:'Close dialog',exact:true}).click()
 await confirmation.getByRole('button',{name:'Leave',exact:true}).click()
 await expect(page.getByRole('dialog')).toHaveCount(0)
 expect(((await (await request.get('/api/v1/purchases')).json()).items as Array<{purchaser_id:string}>).filter(p=>p.purchaser_id===user.id)).toHaveLength(1)
 await page.reload()
 await page.getByRole('button',{name:'New purchase',exact:true}).click();await page.getByRole('button',{name:'Scan receipt',exact:true}).click()
 await expect(page.getByText('Resume a receipt')).toHaveCount(0)
 await page.getByLabel('Or choose an image').setInputFiles('tests/fixtures/scan-receipt.png')
 await expect(page.getByLabel('Amount ($)',{exact:true})).toHaveValue('7.95',{timeout:20000})
 await page.getByLabel('Category',{exact:true}).last().selectOption({label:'Food'})
 if(await page.getByLabel('I verified everything above is accurate').count())await page.getByLabel('I verified everything above is accurate').check()
 await page.getByRole('button',{name:'Save',exact:true}).click()
 await expect(page.getByRole('alert')).toContainText('matching receipt')
 expect(((await (await request.get('/api/v1/purchases')).json()).items as Array<{purchaser_id:string}>).filter(p=>p.purchaser_id===user.id)).toHaveLength(1)
 await page.getByLabel('I reviewed the matching purchase').check()
 await page.getByRole('button',{name:'Save',exact:true}).click()
 await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('discard leaves no purchase and manual entry remains available offline',async({page,request})=>{
 const user=await seed(page,request,'Receipt discard')
 await page.setViewportSize({width:320,height:740})
 await page.goto('/purchases');await page.getByRole('button',{name:'New purchase',exact:true}).click();await page.getByRole('button',{name:'Scan receipt',exact:true}).click()
 await page.getByLabel('Or choose an image').setInputFiles('tests/fixtures/scan-receipt.png')
 await expect(page.getByLabel('Item or service')).toBeVisible({timeout:20000})
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
 await page.getByRole('button',{name:'Cancel',exact:true}).click()
 await expect(page.getByRole('dialog')).toHaveCount(0)
 expect(((await (await request.get('/api/v1/purchases')).json()).items as Array<{purchaser_id:string}>).filter(p=>p.purchaser_id===user.id)).toHaveLength(0)
 await page.context().setOffline(true)
 await page.getByRole('button',{name:'New purchase',exact:true}).click();await page.getByRole('button',{name:'Enter manually',exact:true}).click()
 await expect(page.getByLabel('Item or service')).toBeVisible()
 await page.getByLabel('Item or service').fill('Manual offline receipt')
 await page.getByLabel('Amount ($)',{exact:true}).fill('5.00')
 await page.getByLabel('Category',{exact:true}).last().selectOption({label:'Food'})
 if(await page.getByLabel('I verified everything above is accurate').count())await page.getByLabel('I verified everything above is accurate').check()
 await page.getByRole('button',{name:'Save',exact:true}).click()
 await expect(page.getByRole('dialog')).toHaveCount(0)
 await page.context().setOffline(false)
 await expect.poll(async()=>{const s=await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot;return s.records.purchases.filter(p=>p.item==='Manual offline receipt').length}).toBe(1)
})

test('public photographed receipt reaches a reviewed purchase with its image',async({page,request})=>{
 test.skip(!process.env.PIGPEN_PUBLIC_RECEIPT,'Optional locally downloaded public acceptance image')
 const user=await seed(page,request,'Public receipt tester')
 await page.goto('/purchases')
 await page.getByRole('button',{name:'New purchase',exact:true}).click();await page.getByRole('button',{name:'Scan receipt',exact:true}).click()
 await page.getByLabel('Or choose an image').setInputFiles(process.env.PIGPEN_PUBLIC_RECEIPT!)
 await expect(page.getByLabel('Amount ($)',{exact:true})).toHaveValue('56.58',{timeout:30000})
 await expect(page.getByLabel('Description',{exact:true})).toHaveValue(/Coffee.*3.00/)
 await page.getByLabel('Item or service').fill('Public receipt acceptance')
 await page.getByLabel('Category',{exact:true}).last().selectOption({label:'Food'})
 if(await page.getByLabel('I verified everything above is accurate').count())await page.getByLabel('I verified everything above is accurate').check()
 await page.getByRole('button',{name:'Save',exact:true}).click()
 await expect(page.getByRole('dialog')).toHaveCount(0)
 const snapshot=await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot
 const purchases=snapshot.records.purchases.filter(p=>p.purchaser_id===user.id)
 expect(purchases).toHaveLength(1)
 expect(purchases[0]!.amount_minor).toBe(5658)
 const photo=snapshot.records.attachments.find(p=>p.purchase_id===purchases[0]!.id)!
 expect(photo.keep_indefinitely).toBe(false)
 expect(photo.expires_at).toBeTruthy()
 expect((await request.get('/api/v1/attachments/'+photo.id+'/content')).ok()).toBe(true)
})

test('camera opens automatically, captures a photo and releases the stream',async({page,request})=>{
 await page.addInitScript(()=>{
  navigator.mediaDevices.getUserMedia=async()=>{
   const view=document.createElement('canvas');view.width=640;view.height=960
   const ctx=view.getContext('2d')!
   const draw=()=>{ctx.fillStyle='#653825';ctx.fillRect(0,0,640,960);ctx.fillStyle='white';ctx.fillRect(210,280,220,400)}
   draw()
   const stream=view.captureStream(10)
   const timer=setInterval(()=>{if(stream.active)draw();else clearInterval(timer)},100)
   return stream
  }
 })
 await seed(page,request,'Camera tester')
 await page.goto('/purchases')
 await page.getByRole('button',{name:'New purchase',exact:true}).click()
 await page.getByRole('button',{name:'Scan receipt',exact:true}).click()
 await expect(page.getByRole('button',{name:/Device camera/i})).toHaveCount(0)
 const shutter=page.getByRole('button',{name:'Take receipt photo',exact:true})
 await expect(shutter).toBeEnabled()
 const stream=await page.locator('video').evaluateHandle(video=>(video as HTMLVideoElement).srcObject as MediaStream)
 await page.setViewportSize({width:390,height:844})
 const gallery=await page.getByRole('button',{name:'Choose existing photo',exact:true}).boundingBox()
 const capture=await shutter.boundingBox()
 expect(Math.abs(capture!.x+capture!.width/2-195)).toBeLessThan(1)
 const inner=await shutter.locator('span').boundingBox()
 expect(Math.abs(inner!.x+inner!.width/2-195)).toBeLessThan(1)
 expect(Math.abs(inner!.y+inner!.height/2-(capture!.y+capture!.height/2))).toBeLessThan(1)
 const frame=await page.locator('.camera-frame').boundingBox()
 const viewfinder=await page.locator('.camera-viewfinder').boundingBox()
 expect(frame!.height).toBeCloseTo(viewfinder!.height-14,0)
 expect(frame!.width).toBeCloseTo(2*(await page.locator('.panorama-viewport').boundingBox())!.width,0)
 await expect(page.locator('video')).toHaveCSS('object-fit','cover')
 expect(await page.locator('.camera-frame').evaluate(el=>getComputedStyle(el,'::after').content)).toBe('none')
 await expect(page.getByRole('slider',{name:'Camera zoom',exact:true})).toHaveValue('1')
 const pageScale=await page.evaluate(()=>visualViewport!.scale)
 const touch=await page.context().newCDPSession(page)
 await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x:150,y:350},{id:2,x:230,y:350}]})
 for(let step=1;step<=5;step++)await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{id:1,x:150-step*8,y:350},{id:2,x:230+step*8,y:350}]})
 await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
 expect(await page.getByRole('slider',{name:'Camera zoom',exact:true}).inputValue()).not.toBe('1')
 expect(await page.evaluate(()=>visualViewport!.scale)).toBe(pageScale)
 await page.getByRole('button',{name:'Camera zoom 2x',exact:true}).tap()
 await expect(page.getByRole('slider',{name:'Camera zoom',exact:true})).toHaveValue('2')
 expect(gallery!.x).toBeLessThan(capture!.x)
 expect(gallery!.y).toBeGreaterThan(600)
 await page.screenshot({path:'../output/receipt-camera/camera-mobile.png'})
 await page.getByLabel('Or choose an image').dispatchEvent('cancel',{bubbles:true})
 await expect(page.getByRole('dialog',{name:'Scan receipt',exact:true})).toBeVisible()
 await expect(shutter).toBeEnabled()
 await page.evaluate(()=>{
  const original=HTMLCanvasElement.prototype.toBlob
  HTMLCanvasElement.prototype.toBlob=function(callback,...args){
   ;(window as unknown as {captureSize:{width:number;height:number}}).captureSize={width:this.width,height:this.height}
   return original.call(this,callback,...args)
  }
  const observed = window as Window & {captureFeedback?:{label:string;animation:string;still:boolean}}
  const observer = new MutationObserver(()=>{
   const corners = document.querySelector('.camera-corners.pulse')
   const still = document.querySelector<HTMLCanvasElement>('.capture-still')
   if(!corners || !still || document.querySelector('.auto-capture-status')?.textContent !== 'Photo captured')return
   observed.captureFeedback={label:'Photo captured',animation:getComputedStyle(corners).animationName,still:still.width>0}
   observer.disconnect()
  })
  observer.observe(document.body,{subtree:true,childList:true,characterData:true})
 })
 await shutter.click()
 const size=await page.evaluate(()=>(window as unknown as {captureSize:{width:number;height:number}}).captureSize)
 // The 220px-wide paper extends just past the edges at 2×.
 expect(size.width).toBe(Math.round(480 * frame!.width / frame!.height))
 expect(Math.abs(size.height-400)).toBeLessThan(8)
 expect(await stream.evaluate(s=>s.getTracks().every(t=>t.readyState==='ended'))).toBe(true)
 await expect.poll(()=>page.evaluate(()=>(window as Window & {captureFeedback?:unknown}).captureFeedback))
  .toEqual({label:'Photo captured',animation:expect.stringContaining('receipt-capture'),still:true})
 await expect(page.getByRole('dialog').locator('p[role=status]')).toContainText(/Could not (?:isolate|read) (?:the|this) receipt/,{timeout:20000})
 const popup=await page.getByRole('dialog',{name:'Scan receipt',exact:true}).boundingBox()
 expect(Math.abs(popup!.y+popup!.height/2-422)).toBeLessThan(2)
 await page.getByRole('button',{name:'Retake photo',exact:true}).click()
 await expect(shutter).toBeEnabled()
 const second=await page.locator('video').evaluateHandle(video=>(video as HTMLVideoElement).srcObject as MediaStream)
 await expect(page.getByRole('slider',{name:'Camera zoom',exact:true})).toHaveValue('1')
 await page.getByLabel('Or choose an image').setInputFiles('tests/fixtures/scan-receipt.png')
 await expect(page.getByLabel('Item or service')).toHaveValue('Purchase at PIGPEN MARKET',{timeout:20000})
 await expect(page.getByLabel('Amount ($)',{exact:true})).toHaveValue('7.95')
 await page.getByRole('button',{name:'Close dialog',exact:true}).click()
 await page.getByRole('button',{name:'Leave',exact:true}).click()
 expect(await second.evaluate(s=>s.getTracks().every(t=>t.readyState==='ended'))).toBe(true)
})

test('camera denial preserves the photo library fallback',async({page,request})=>{
 await page.addInitScript(()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError')}})
 await seed(page,request,'Camera fallback')
 await page.goto('/purchases')
 await page.getByRole('button',{name:'New purchase',exact:true}).click()
 await page.getByRole('button',{name:'Scan receipt',exact:true}).click()
 await expect(page.getByRole('alert')).toContainText('Camera unavailable')
 const camera = page.getByRole('dialog',{name:'Scan receipt'})
 for (const label of ['h2', '.camera-error p', '.shutter-hint', 'output']) {
  await camera.locator(label).dblclick()
  expect(await page.evaluate(()=>window.getSelection()?.toString())).toBe('')
 }
 await expect(page.getByRole('button',{name:'Choose existing photo',exact:true})).toBeEnabled()
 await page.getByLabel('Or choose an image').setInputFiles('tests/fixtures/scan-receipt.png')
 await expect(page.getByAltText('Receipt photo')).toBeVisible({timeout:20000})
 await expect(page.getByRole('button',{name:'Scan photo',exact:true})).toHaveCount(0)
})


test.describe('desktop entry',()=>{
 test.use({isMobile:false,hasTouch:false,viewport:{width:1440,height:900}})
 test('only manual entry is available',async({page,request})=>{
  await seed(page,request,'Desktop purchase')
  await page.goto('/purchases')
  await page.getByRole('button',{name:'New purchase',exact:true}).click()
  await expect(page.getByRole('button',{name:'Scan receipt',exact:true})).toHaveCount(0)
  await page.getByRole('button',{name:'Enter manually',exact:true}).click()
  await expect(page.getByLabel('Item or service')).toBeVisible()
 })
})

for(const curved of [false,true])test(`steady ${curved?'curled and shaded':'flat'} receipt captures automatically without pressing the shutter`,async({page,request})=>{
 const fs=await import('node:fs')
 const image='data:image/png;base64,'+fs.readFileSync('tests/fixtures/scan-receipt.png').toString('base64')
 await page.addInitScript(async({source,curved})=>{
  navigator.mediaDevices.getUserMedia=async()=>{
   const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1200
   const ctx=canvas.getContext('2d')!,photo=new Image();photo.src=source;await photo.decode()
   ctx.translate(640,120)
   function draw(shift:number){
    ctx.fillStyle='#252525';ctx.fillRect(-640,-120,1920,1200)
    // A second receipt is visible to the sensor, entirely outside the live pane.
    ctx.drawImage(photo,710,110,440,740)
    if(!curved){ctx.drawImage(photo,100+shift,110,440,740);return}
    for(let y=0;y<740;y++){
     const inset=45*Math.sin(y/740*Math.PI),x=100+shift+inset,w=440-2*inset
     ctx.drawImage(photo,0,y/740*photo.height,photo.width,photo.height/740,x,110+y,w,1)
     ctx.fillStyle=`rgba(0,0,0,${.52*Math.exp(-(((y-370)/105)**2))})`
     ctx.fillRect(x,110+y,w,1)
    }
   }
   draw(0)
   const stream=canvas.captureStream(10)
   let tick=0
   const timer=setInterval(()=>{
    if(!stream.active){clearInterval(timer);return}
    tick++;draw((tick%3)*3)
   },150)
   return stream
  }
 },{source:image,curved})
 await seed(page,request,curved?'Curled capture':'Automatic capture')
 await page.goto('/purchases')
 await page.getByRole('button',{name:'New purchase',exact:true}).click()
 await page.getByRole('button',{name:'Scan receipt',exact:true}).click()
 await expect(page.getByRole('button',{name:'Take receipt photo',exact:true})).toBeEnabled()
 await expect(page.getByText('Hold steady',{exact:true})).toBeVisible()
 await expect(page.getByLabel('Amount ($)',{exact:true})).toHaveValue('7.95',{timeout:30000})
 await page.getByRole('button',{name:'Retake photo',exact:true}).click()
 await expect(page.getByRole('button',{name:'Take receipt photo',exact:true})).toBeEnabled()
 if(curved){
  await page.getByRole('button',{name:'Take receipt photo',exact:true}).click()
  await expect(page.getByLabel('Amount ($)',{exact:true})).toHaveValue('7.95',{timeout:30000})
  await page.getByRole('button',{name:'Retake photo',exact:true}).click()
  await expect(page.getByRole('button',{name:'Take receipt photo',exact:true})).toBeEnabled()
 }
 await page.getByRole('button',{name:'Close dialog',exact:true}).click()
 await expect(page.getByRole('dialog')).toHaveCount(0)
})

// Unmodified public photographs: see tools/fixtures/receipt-photos/README.md.
for(const [id,total,automatic] of [
 ['1003','5.35',true],['1013','9.58',true],['1038','17.80',true],['1050','26.96',true],
 ['1051','10.70',true],['1059','7.55',true],['1087','10.81',false],['1109','27.62',true],
] as const)test(`real receipt ${id}: ${automatic?'automatic':'manual'} capture preserves content`,async({page,request})=>{
 const fixture = `../tools/fixtures/receipt-photos/${id}-receipt.jpg`
 test.skip(!existsSync(fixture), 'Local receipt photograph is unavailable')
 const fs=await import('node:fs')
 const image='data:image/jpeg;base64,'+fs.readFileSync(fixture).toString('base64')
 await page.addInitScript(source=>{
  navigator.mediaDevices.getUserMedia=async()=>{
   const photo=new Image();photo.src=source;await photo.decode()
   const canvas=document.createElement('canvas');canvas.width=photo.width;canvas.height=photo.height
   const ctx=canvas.getContext('2d')!;ctx.drawImage(photo,0,0)
   const stream=canvas.captureStream(10)
   const timer=setInterval(()=>{if(stream.active)ctx.drawImage(photo,0,0);else clearInterval(timer)},150)
   return stream
  }
 },image)
 await seed(page,request,`Real receipt ${id}`)
 await page.goto('/purchases')
 await page.getByRole('button',{name:'New purchase',exact:true}).click()
 await page.getByRole('button',{name:'Scan receipt',exact:true}).click()
 await expect(page.getByRole('button',{name:'Take receipt photo',exact:true})).toBeEnabled()
 await fitCameraFixture(page)
 if(!automatic){
  // The image has clipped text at its bottom edge. Manual capture still works.
  await page.waitForTimeout(1500)
  await expect(page.getByRole('button',{name:'Take receipt photo',exact:true})).toBeEnabled()
  await page.getByRole('button',{name:'Take receipt photo',exact:true}).click()
 }
 await expect(page.getByLabel('Amount ($)',{exact:true})).toHaveValue(total,{timeout:30000})
 if(id==='1109')await expect(page.getByLabel('Merchant',{exact:true})).toHaveValue('BreadFish Cafe')
 await page.screenshot({path:`../output/receipt-reliable/review-${id}.png`})
 await page.getByRole('button',{name:'Close dialog',exact:true}).click()
 await page.getByRole('button',{name:'Leave',exact:true}).click()
})

test('manual crop restores the header beyond camera zoom, keeps edits and saves the corrected photo', async ({ page, request }) => {
  const fs = await import('node:fs')
  const source = 'data:image/png;base64,' + fs.readFileSync('tests/fixtures/scan-receipt.png').toString('base64')
  await page.addInitScript(src => {
    navigator.mediaDevices.getUserMedia = async () => {
      const image = new Image()
      image.src = src
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = 1200
      canvas.height = 1600
      const ctx = canvas.getContext('2d')!
      const draw = () => {
        ctx.fillStyle = '#382419'
        ctx.fillRect(0, 0, 1200, 1600)
        // 2× digital zoom cuts off the merchant at the top of the page.
        ctx.drawImage(image, 300, 320, 600, 880)
      }
      draw()
      const stream = canvas.captureStream(10)
      const timer = setInterval(() => stream.active ? draw() : clearInterval(timer), 100)
      return stream
    }
  }, source)
  const user = await seed(page, request, 'Crop review tester')
  const scans: Promise<string>[] = []
  const downloads: string[] = []
  page.on('response', response => {
    if (response.url().endsWith('/receipt-scans') && response.request().method() === 'POST')
      scans.push(response.json().then(scan => scan.id))
    if (response.url().endsWith('/content')) downloads.push(response.url())
  })
  await page.goto('/purchases')
  await page.getByRole('button', { name: 'New purchase', exact: true }).click()
  await page.getByRole('button', { name: 'Scan receipt', exact: true }).click()
  const shutter = page.getByRole('button', { name: 'Take receipt photo' })
  await expect(shutter).toBeEnabled()
  await fitCameraFixture(page)
  await page.getByRole('button', { name: 'Camera zoom 2x' }).tap()
  await shutter.tap()
  const photo = page.getByAltText('Receipt photo', { exact: true })
  await expect(photo).toBeVisible({ timeout: 25000 })
  await expect(page.getByText('Adjust crop', { exact: true })).toHaveCount(0)
  const prior = await photo.getAttribute('src')
  const merchant = page.getByLabel('Merchant', { exact: true })
  await expect(merchant).not.toHaveValue('PIGPEN MARKET')
  await page.getByLabel('Item or service').fill('Weekly food')
  // Other tests save this fixture on its printed date in the same household.
  await page.getByLabel('Transaction date', { exact: true }).fill('2026-11-10')
  await page.getByLabel('Category', { exact: true }).last().selectOption({ label: 'Food' })
  const verified = page.getByLabel('I verified everything above is accurate')
  await verified.check()
  await photo.tap()
  const editor = page.getByRole('dialog', { name: 'Adjust crop' })
  const top = editor.getByRole('button', { name: 'Top edge' })
  const original = editor.getByRole('img', { name: 'Original receipt photo' })
  await expect(top).toBeVisible()
  const before = (await top.boundingBox())!
  const frame = (await original.boundingBox())!
  expect(frame.height / frame.width).toBeCloseTo(4 / 3, 2)
  await editor.getByRole('button', { name: 'Full photo' }).tap()
  expect((await top.boundingBox())!.y).toBeLessThan(before.y - 50)
  await editor.getByRole('button', { name: 'Reset' }).tap()
  expect((await top.boundingBox())!.y).toBeCloseTo(before.y, 0)
  await editor.getByRole('button', { name: 'Cancel' }).tap()
  await expect(verified).toBeChecked()
  await expect(photo).toHaveAttribute('src', prior!)
  await photo.tap()
  await expect(top).toBeVisible()
  const touch = await page.context().newCDPSession(page)
  const point = { id: 1, x: before.x + before.width / 2, y: before.y + before.height / 2 }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...point, y: point.y - frame.height * .065 }] })
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  expect((await top.boundingBox())!.y).toBeLessThan(before.y - 15)
  await editor.getByRole('button', { name: 'Apply & rescan' }).tap()
  await expect(editor).toHaveCount(0, { timeout: 30000 })
  await expect(merchant).toHaveValue('PIGPEN MARKET')
  await expect(page.getByLabel('Item or service')).toHaveValue('Weekly food')
  await expect(page.getByLabel('Transaction date', { exact: true })).toHaveValue('2026-11-10')
  await expect(page.getByLabel('Amount ($)', { exact: true })).toHaveValue('7.95')
  await expect(verified).not.toBeChecked()
  await expect(photo).not.toHaveAttribute('src', prior!)
  expect(downloads).toEqual([])
  const [first, second] = await Promise.all(scans)
  expect(scans).toHaveLength(2)
  await expectStoredPhoto(page, await photoSample(photo), '/api/v1/receipt-scans/' + second + '/content')
  const dimensions = await photo.evaluate(async img => {
    const element = img as HTMLImageElement
    await element.decode()
    return [element.naturalWidth, element.naturalHeight]
  })
  expect(dimensions[1]).toBeGreaterThan(880)
  await photo.tap()
  await expect(top).toBeVisible()
  expect((await top.boundingBox())!.y).toBeLessThan(before.y - 15)
  await editor.getByRole('button', { name: 'Cancel' }).tap()
  await verified.check()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const snapshot = (await (await request.get('/api/v1/sync/snapshot')).json()) as Snapshot
  const purchases = snapshot.records.purchases.filter(p => p.purchaser_id === user.id)
  expect(purchases).toHaveLength(1)
  const attachment = snapshot.records.attachments.find(a => a.purchase_id === purchases[0]!.id)!
  expect(second).toBe(attachment.receipt_scan_id)
  expect((await (await request.get('/api/v1/receipt-scans/' + first)).json()).status).toBe('canceled')
})

test('a failed library scan can be cropped, and an unreadable replacement leaves the prior review intact', async ({ page, request }) => {
  await seed(page, request, 'Library crop tester')
  await page.goto('/purchases')
  await page.getByRole('button', { name: 'New purchase', exact: true }).click()
  await page.getByRole('button', { name: 'Scan receipt', exact: true }).click()
  const fs = await import('node:fs')
  const src = 'data:image/png;base64,' + fs.readFileSync('tests/fixtures/scan-receipt.png').toString('base64')
  const data = await page.evaluate(async url => {
    const img = new Image()
    img.src = url
    await img.decode()
    const c = document.createElement('canvas')
    c.width = img.width * 2 + 60
    c.height = img.height
    const ctx = c.getContext('2d')!
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.drawImage(img, 0, 0)
    ctx.drawImage(img, img.width + 60, 0)
    return c.toDataURL().split(',')[1]!
  }, src)
  await page.getByLabel('Or choose an image').setInputFiles({ name: 'two.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') })
  await expect(page.getByRole('button', { name: 'Retry scan' })).toBeVisible({ timeout: 20000 })
  await expect(page.getByText('Adjust crop', { exact: true })).toHaveCount(0)
  const photo = page.getByAltText('Receipt photo', { exact: true })
  await photo.tap()
  const editor = page.getByRole('dialog', { name: 'Adjust crop' })
  const corner = editor.getByRole('button', { name: 'Bottom right corner' })
  await expect(corner).toBeVisible()
  const rect = (await editor.getByRole('img').boundingBox())!
  await page.mouse.move(rect.x + rect.width, rect.y + rect.height)
  await page.mouse.down()
  await page.mouse.move(rect.x + rect.width * .48, rect.y + rect.height, { steps: 6 })
  await page.mouse.up()
  const apply = editor.getByRole('button', { name: 'Apply & rescan' })
  await apply.click()
  await expect(page.getByLabel('Amount ($)', { exact: true })).toHaveValue('7.95', { timeout: 25000 })
  const prior = await photo.getAttribute('src')
  await photo.click()
  const left = editor.getByRole('button', { name: 'Left edge' })
  await expect(left).toBeVisible()
  for (let i = 0; i < 7; i++) await left.press('Shift+ArrowRight')
  await apply.click()
  await expect(editor.getByRole('alert')).toBeVisible({ timeout: 20000 })
  await editor.getByRole('button', { name: 'Cancel' }).click()
  await expect(photo).toHaveAttribute('src', prior!)
  await expect(page.getByLabel('Amount ($)', { exact: true })).toHaveValue('7.95')
})

test('a photo with no detected outline waits for a tap before showing corners or uploading', async ({ page, request }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 640
      canvas.height = 960
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#2d211b'
      const stream = canvas.captureStream(10)
      const timer = setInterval(() => stream.active ? ctx.fillRect(0, 0, canvas.width, canvas.height) : clearInterval(timer), 100)
      return stream
    }
  })
  await seed(page, request, 'Manual framing')
  let uploads = 0
  page.on('request', req => { if (req.method() === 'POST' && req.url().endsWith('/receipt-scans')) uploads++ })
  await page.goto('/purchases')
  await page.getByRole('button', { name: 'New purchase', exact: true }).click()
  await page.getByRole('button', { name: 'Scan receipt', exact: true }).click()
  const shutter = page.getByRole('button', { name: 'Take receipt photo' })
  await expect(shutter).toBeEnabled()
  await page.setViewportSize({width: 430, height: 900})
  await page.getByRole('button', { name: 'Camera zoom 2x' }).tap()
  const pane = (await page.locator('.camera-frame').boundingBox())!
  await shutter.tap()
  const editor = page.getByRole('dialog', { name: 'Adjust crop' })
  const preview = page.getByRole('img', { name: 'Receipt photo' })
  await expect(preview).toBeVisible()
  await expect(editor).toHaveCount(0)
  await expect(page.getByText('Adjust crop', { exact: true })).toHaveCount(0)
  const ratio = pane.width / pane.height
  const thumbnail = await preview.evaluate(el => [(el as HTMLCanvasElement).width, (el as HTMLCanvasElement).height])
  expect(Math.abs(thumbnail[0]! - 480 * ratio)).toBeLessThan(2)
  expect(thumbnail[1]).toBe(480)
  await preview.tap()
  await expect(editor).toBeVisible()
  const original = (await editor.getByRole('img', { name: 'Original receipt photo' }).boundingBox())!
  const box = (await editor.locator('.crop-box').boundingBox())!
  expect(box.width / box.height).toBeCloseTo(ratio, 2)
  expect(box.height / original.height).toBeCloseTo(.5, 2)
  expect(box.x + box.width / 2).toBeCloseTo(original.x + original.width / 2, 0)
  await editor.getByRole('button', { name: 'Cancel' }).tap()
  await expect(preview).toBeVisible()
  await page.getByRole('button', { name: 'Retake photo' }).tap()
  await expect(shutter).toBeEnabled()
  expect(uploads).toBe(0)
})

test('an interrupted upload offers the local photo and opens corners only on tap', async ({ page, request }) => {
  await seed(page, request, 'Upload preview')
  let uploads = 0
  await page.route('**/api/v1/receipt-scans', async route => {
    if (route.request().method() !== 'POST') return route.continue()
    uploads++
    await route.fulfill({ status: 503, json: { error: { message: 'Upload interrupted' } } })
  })
  await page.goto('/purchases')
  await page.getByRole('button', { name: 'New purchase', exact: true }).click()
  await page.getByRole('button', { name: 'Scan receipt', exact: true }).click()
  await page.getByLabel('Or choose an image').setInputFiles('tests/fixtures/scan-receipt.png')
  await expect(page.getByRole('alert')).toHaveText('Upload interrupted')
  await expect(page.getByText('Adjust crop', { exact: true })).toHaveCount(0)
  const photo = page.getByAltText('Receipt photo', { exact: true })
  await expect(photo).toHaveAttribute('src', /^blob:/)
  await photo.tap()
  const editor = page.getByRole('dialog', { name: 'Adjust crop' })
  await expect(editor.getByRole('button', { name: 'Bottom left corner' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)
  await expect(photo).toBeVisible()
  expect(uploads).toBe(1)
})

test('the live pane limits both the long scan preview and the captured JPEG', async ({ page, request }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 1200
      canvas.height = 960
      const ctx = canvas.getContext('2d')!
      function draw() {
        ctx.fillStyle = 'white'
        ctx.fillRect(0, 0, 1200, 960)
        // The wide sheet continues past the viewfinder on both sides.
        ctx.fillStyle = 'red'
        ctx.fillRect(920, 220, 90, 520)
        ctx.fillStyle = 'black'
        ctx.font = '24px monospace'
        for (let i = 0; i < 22; i++) ctx.fillText('Apples ' + i + '    1.25', 465, 60 + i * 39)
      }
      draw()
      const stream = canvas.captureStream(10)
      const timer = setInterval(() => stream.active ? draw() : clearInterval(timer), 100)
      return stream
    }
  })
  await seed(page, request, 'Viewfinder tester')
  // Inspect the actual upload preview without starting OCR.
  await page.route('**/api/v1/receipt-scans', route => route.fulfill({ status: 503, json: { error: { message: 'Paused' } } }))
  await page.goto('/purchases')
  await page.getByRole('button', { name: 'New purchase', exact: true }).click()
  await page.getByRole('button', { name: 'Scan receipt', exact: true }).click()
  const shutter = page.getByRole('button', { name: 'Take receipt photo' })
  await expect(shutter).toBeEnabled()
  const frame = (await page.locator('.camera-frame').boundingBox())!
  const ratio = frame.width / frame.height
  await shutter.focus()
  await page.keyboard.down('Space')
  const strip = page.getByRole('img', { name: 'Captured receipt so far' })
  await expect(strip).toBeVisible()
  const stripRatio = await strip.evaluate(el => (el as HTMLCanvasElement).width / (el as HTMLCanvasElement).height)
  expect(stripRatio).toBeCloseTo(ratio, 2)
  await shutter.blur()
  await page.keyboard.up('Space')
  await page.getByRole('button', { name: 'Start over' }).tap()
  await shutter.tap()
  const photo = page.getByAltText('Receipt photo')
  await expect(photo).toBeVisible()
  const captured = await photo.evaluate(async el => {
    const image = el as HTMLImageElement
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(image, 0, 0)
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    let red = 0, ink = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i]! - data[i+1]! > 100) red++
      if (data[i]! < 60) ink++
    }
    return { width: canvas.width, height: canvas.height, red, ink }
  })
  expect(captured.height).toBe(960)
  expect(captured.width).toBe(Math.round(960 * ratio))
  expect(captured.red).toBe(0)
  expect(captured.ink).toBeGreaterThan(1000)
})

test('camera roll recovers from a mismatched image type before OCR', async ({page, request}) => {
 await seed(page, request, 'Library scan tester')
 await page.goto('/purchases')
 await page.getByRole('button', {name:'New purchase', exact:true}).click()
 await page.getByRole('button', {name:'Scan receipt', exact:true}).click()
 const picker = page.getByLabel('Or choose an image')
 await expect(picker).toHaveAttribute('accept', /image\/heic/)
 const statuses: number[] = []
 page.on('response', response => {
  if (response.request().method() === 'POST' && response.url().endsWith('/receipt-scans')) statuses.push(response.status())
 })
 await picker.setInputFiles({name:'IMG_1234.jpg', mimeType:'image/jpeg', buffer:readFileSync('tests/fixtures/scan-receipt.png')})
 await expect(page.getByLabel('Amount ($)', {exact:true})).toHaveValue('7.95', {timeout:25000})
 expect(statuses).toEqual([422, 202])
})
