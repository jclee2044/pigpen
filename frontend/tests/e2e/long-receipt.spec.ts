import { expectStoredPhoto, fitCameraFixture, photoSample } from './receiptPhoto'
import { test, expect, type Page } from '@playwright/test'
import { createHash } from 'node:crypto'
import type { Snapshot } from '../../src/api/models'
import { seed } from './helpers'

declare global {
  interface Window { receiptOffset: number; blurReceipt?: boolean }
}

async function installCamera(page: Page, handheld = false, tabletop = false) {
  if (tabletop) await page.setViewportSize({width: 500, height: 844})
  await page.addInitScript(({tilt, tabletop}) => {
    window.receiptOffset = tabletop ? (tilt ? 2000 : -36) : 0
    navigator.mediaDevices.getUserMedia = async () => {
      const paper = document.createElement('canvas')
      paper.width = 560
      paper.height = 2600
      const ctx = paper.getContext('2d')!
      ctx.fillStyle = 'white'
      ctx.fillRect(0, 0, paper.width, paper.height)
      ctx.fillStyle = 'black'
      ctx.font = 'bold 32px monospace'
      ctx.fillText('NEIGHBORHOOD MARKET', 40, 60)
      ctx.font = '25px monospace'
      const foods = ['Walnuts', 'Apples', 'Orange juice', 'Parsley', 'Bread', 'Milk', 'Lemons', 'Blueberries', 'Pasta']
      for (let i = 0; i < 60; i++) {
        const y = 125 + i * 39
        ctx.fillText(foods[(i * 7 + Math.floor(i / 6)) % foods.length]! + ' ' + (i + 1), 40, y)
        ctx.fillText((i + 1).toFixed(2), 415, y)
      }
      ctx.fillText('TOTAL', 40, 2520)
      ctx.fillText('1830.00', 410, 2520)
      const view = document.createElement('canvas')
      view.width = tabletop ? 760 : 560
      view.height = 600
      const camera = view.getContext('2d')!
      function draw() {
        const y = window.receiptOffset
        camera.fillStyle = tabletop || y > 2000 ? '#64351d' : 'white'
        camera.fillRect(0,0,view.width,600)
        camera.save()
        if (tabletop) {
          camera.fillStyle='#734124'
          for (let x=0; x<view.width; x+=33) camera.fillRect(x,0,4,600)
          // High-contrast artwork along both sides can look like extra paper.
          for (let row = 125; row < 2500; row += 285) {
            camera.fillStyle = '#40479a'
            camera.fillRect(0, row-y, view.width, 88)
            camera.fillStyle = '#f2bf19'
            camera.fillRect(30, row-y, 62, 46)
            camera.fillRect(640, row-y+30, 90, 52)
            camera.fillStyle = '#fff'
            camera.fillRect(35, row-y, 22, 50)
            camera.fillRect(675, row-y+30, 29, 52)
          }
          camera.translate(86,0)
        }
        if (tilt && tabletop) {
          camera.translate(280,300)
          camera.rotate(.065)
          camera.translate(-280,-300)
        } else if (tilt) {
          const progress = Math.min(1,y/75)
          camera.translate(280+6*Math.sin(y/110),300)
          camera.rotate(progress*(.045+.018*Math.sin(y/105)))
          const scale = 1+progress*.04+.013*Math.sin(y/90)
          camera.scale(scale,scale)
          camera.translate(-280,-300)
        }
        if (window.blurReceipt) camera.filter = 'blur(2px)'
        camera.drawImage(paper, 0, -window.receiptOffset)
        camera.restore()
        if (tilt) {
          camera.fillStyle = `rgba(55,45,30,${.10+.06*Math.sin(y/70)})`
          camera.fillRect(0,0,view.width,600)
        }
      }
      draw()
      const stream = view.captureStream(15)
      const timer = setInterval(() => { if (stream.active) draw(); else clearInterval(timer) }, 65)
      return stream
    }
  }, {tilt:handheld, tabletop})
}

test('hold, recover overlap and release one long receipt into review', async ({ page, request }) => {
  const user = await seed(page, request, 'Long receipt tester')
  await installCamera(page)
  await page.goto('/purchases')
  await page.getByRole('button', {name:'New purchase', exact:true}).click()
  await page.getByRole('button', {name:'Scan receipt', exact:true}).click()
  const shutter = page.getByRole('button', {name:'Take receipt photo'})
  await expect(shutter).toBeEnabled()
  await fitCameraFixture(page)
  const track = await page.locator('video').evaluateHandle(v => (v.srcObject as MediaStream).getVideoTracks()[0]!)
  const bounds = (await shutter.boundingBox())!
  const touch = await page.context().newCDPSession(page)
  const down = () => touch.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:bounds.x+bounds.width/2, y:bounds.y+bounds.height/2}]})
  const up = () => touch.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]})
  const moveCamera = (y: number) => page.evaluate(y => { window.receiptOffset = y }, y)
  let uploads = 0
  page.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/receipt-scans')) uploads++ })
  const status = page.locator('.auto-capture-status')
  const before = await page.locator('video').boundingBox()
  await down()
  await expect(status).toContainText('1 section captured')
  await touch.send('Input.dispatchTouchEvent', {type:'touchCancel', touchPoints:[]})
  await expect(status).toContainText('Scan paused')
  expect(await page.locator('video').boundingBox()).toEqual(before)
  expect(uploads).toBe(0)
  await page.getByRole('button', {name:'Start over'}).click()
  expect(await page.locator('video').boundingBox()).toEqual(before)
  await down()
  await expect(status).toContainText('1 section captured')
  const preview = page.getByRole('img', {name:'Captured receipt so far'})
  await expect(preview).toBeVisible()
  const firstRatio = await preview.evaluate(el => (el as HTMLCanvasElement).height / (el as HTMLCanvasElement).width)
  await page.evaluate(() => { window.blurReceipt = true; window.receiptOffset = 200 })
  await expect(status).toContainText('Motion blur')
  await expect(status).toContainText('1 section captured')
  await up()
  await expect(page.getByRole('button', {name: 'Finish scan'})).toBeVisible()
  expect(uploads).toBe(0)
  await page.evaluate(() => { window.blurReceipt = false })
  await down()
  await expect(status).toContainText('2 sections captured')
  await moveCamera(1900)
  await expect(status).toContainText('Move back')
  await up()
  await expect(page.getByRole('button', {name:'Start over'})).toBeVisible()
  expect(uploads).toBe(0)
  await moveCamera(200)
  await down()
  await expect(status).toContainText('Move slowly')
  for (let section = 3; section <= 11; section++) {
    await moveCamera(200 * (section - 1))
    await expect(status).toContainText(section + ' sections captured')
  }
  expect(await preview.evaluate(el => (el as HTMLCanvasElement).height / (el as HTMLCanvasElement).width)).toBeGreaterThan(firstRatio * 4)
  await page.waitForTimeout(350)
  await expect(status).toContainText('11 sections captured')
  expect(uploads).toBe(0)
  // With no visible paper edge, a rejected last view should leave a
  // one-tap way to use the accepted panorama, without another hold.
  await moveCamera(100)
  await expect(status).toContainText('Move back')
  await up()
  await expect(status).toContainText('Last view skipped')
  expect(uploads).toBe(0)
  await page.getByRole('button', {name: 'Finish scan'}).click()
  await expect(page.getByLabel('Amount ($)', {exact:true})).toHaveValue('1830.00', {timeout:40000})
  expect(uploads).toBe(1)
  expect(await track.evaluate(t => t.readyState)).toBe('ended')
  const summary = page.getByLabel('Description', {exact:true})
  await expect(summary).toHaveValue(/^Walnuts 1 — \$1\.00\n/)
  await expect(summary).toHaveValue(/60 — \$60\.00$/)
  expect((await summary.inputValue()).split('\n')).toHaveLength(60)
  const img = page.getByAltText('Receipt photo')
  await expect.poll(() => img.evaluate(el => (el as HTMLImageElement).naturalHeight)).toBeCloseTo(2600, -1)
  const purchases = await (await request.get('/api/v1/purchases')).json()
  expect(purchases.items.filter((p: {purchaser_id: string}) => p.purchaser_id === user.id)).toHaveLength(0)
})

test('the preview explains a lost match and grows when enough lines come back into view', async ({page, request}) => {
  await seed(page, request, 'Quick sweep')
  await installCamera(page)
  await page.goto('/purchases')
  await page.getByRole('button', {name: 'New purchase', exact: true}).click()
  await page.getByRole('button', {name: 'Scan receipt', exact: true}).click()
  const shutter = page.getByRole('button', {name: 'Take receipt photo'})
  await expect(shutter).toBeEnabled()
  await fitCameraFixture(page)
  const button = (await shutter.boundingBox())!
  const touch = await page.context().newCDPSession(page)
  await touch.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: button.x + button.width / 2, y: button.y + button.height / 2}]})
  const status = page.locator('.auto-capture-status')
  const preview = page.getByRole('img', {name: 'Captured receipt so far'})
  const previewRatio = () => preview.evaluate(el => {
    const canvas = el as HTMLCanvasElement
    return canvas.height / canvas.width
  })
  await expect(status).toContainText('1 section captured')
  const before = await previewRatio()

  await page.evaluate(() => { window.receiptOffset = 660 })
  await expect(status).toContainText('Preview paused. Move back')
  expect(await previewRatio()).toBe(before)

  // About one third of the previous camera view is now visible again.
  await page.evaluate(() => { window.receiptOffset = 396 })
  await expect(status).toContainText('2 sections captured')
  expect((await previewRatio()) / before).toBeCloseTo(1.66, 1)

  for (let section = 3; section <= 10; section++) {
    await page.evaluate(y => { window.receiptOffset = y }, 396 + 200 * (section - 2))
    await expect(status).toContainText(`${section} sections captured`)
  }
  await touch.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []})
  await expect(page.getByLabel('Amount ($)', {exact: true})).toHaveValue('1830.00', {timeout: 40000})
  const description = await page.getByLabel('Description', {exact: true}).inputValue()
  expect(description.split('\n').map(line => line.split(' — ')[1])).toEqual(
    Array.from({length: 60}, (_, index) => `$${index + 1}.00`),
  )
})

test('release finishes at the captured bottom after the camera moves onto the table', async ({page, request}) => {
  const user = await seed(page, request, 'Bottom edge')
  await installCamera(page, false, true)
  await page.goto('/purchases')
  await page.getByRole('button', {name: 'New purchase', exact: true}).click()
  await page.getByRole('button', {name: 'Scan receipt', exact: true}).click()
  const shutter = page.getByRole('button', {name: 'Take receipt photo'})
  await expect(shutter).toBeEnabled()
  await fitCameraFixture(page)
  const box = (await shutter.boundingBox())!
  const touch = await page.context().newCDPSession(page)
  let uploads = 0
  page.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/receipt-scans')) uploads++ })
  await touch.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x:box.x+30, y:box.y+30}]})
  const status = page.locator('.auto-capture-status')
  await expect(status).toContainText('1 section captured')
  for (let section = 2; section <= 11; section++) {
    await page.evaluate(y => { window.receiptOffset = y }, 200 * (section - 1))
    await expect(status).toContainText(section + ' sections captured')
  }
  // Only 24px of travel, shorter than a normal section.
  await page.evaluate(() => { window.receiptOffset = 2024 })
  await expect(status).toContainText('Bottom in view')
  const preview = page.getByRole('img', {name:'Captured receipt so far'})
  const previewSize = await preview.evaluate(el => {
    const canvas = el as HTMLCanvasElement
    const pixels = canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data
    let tablePixels = 0
    for (let i=0; i<pixels.length; i+=4) if (Math.abs(pixels[i]! - pixels[i+2]!) > 30) tablePixels++
    return {ratio:canvas.height/canvas.width, tablePixels}
  })
  expect(previewSize.tablePixels).toBe(0)
  expect(Math.abs(previewSize.ratio/(2600/560)-1)).toBeLessThan(.025)
  await page.evaluate(() => { window.receiptOffset = 2700 })
  await page.waitForTimeout(450)
  await expect(status).toContainText('Release to finish')
  expect(uploads).toBe(0)
  await touch.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]})
  await expect(page.getByLabel('Amount ($)', {exact:true})).toHaveValue('1830.00', {timeout:40000})
  expect(uploads).toBe(1)
  expect((await page.getByLabel('Description', {exact:true}).inputValue()).split('\n')).toHaveLength(60)
  await expect(page.getByLabel('Description', {exact:true})).toHaveValue(/60 — \$60\.00$/)
  const review = page.getByAltText('Receipt photo')
  await expect.poll(()=>review.evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(540)
  const photo = await review.evaluate(async el=>{
    const img=el as HTMLImageElement
    const canvas=document.createElement('canvas')
    canvas.width=img.naturalWidth; canvas.height=img.naturalHeight
    const ctx=canvas.getContext('2d')!
    ctx.drawImage(img,0,0)
    const data=ctx.getImageData(0,0,canvas.width,canvas.height).data
    let tablePixels=0
    for (let i=0;i<data.length;i+=4) if (Math.abs(data[i]!-data[i+2]!)>30) tablePixels++
    return {width:canvas.width,height:canvas.height,tablePixels}
  })
  const sample = await photoSample(review)
  expect(photo.tablePixels).toBe(0)
  expect(photo.height/photo.width).toBeCloseTo(previewSize.ratio,2)
  await page.getByLabel('Category',{exact:true}).last().selectOption({label:'Food'})
  await page.getByLabel('I verified everything above is accurate').check()
  await page.getByRole('button',{name:'Save',exact:true}).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const state=(await (await request.get('/api/v1/sync/snapshot')).json()) as Snapshot
  const purchase=state.records.purchases.find(p=>p.purchaser_id===user.id)!
  const attachment=state.records.attachments.find(a=>a.purchase_id===purchase.id)!
  const url = '/api/v1/attachments/'+attachment.id+'/content'
  await expectStoredPhoto(page, sample, url)
  await expect.poll(async () => {
    const latest = (await (await request.get('/api/v1/purchases/'+purchase.id+'/attachments')).json()).items[0]
    const stored = await request.get(url)
    return stored.ok() && latest.media_type === 'image/webp' &&
      createHash('sha256').update(await stored.body()).digest('hex') === latest.checksum
  }).toBe(true)
})

test('a tilted partial bottom cannot leave a triangle of tabletop in the scan', async ({page,request}) => {
  await seed(page, request, 'Tilted paper')
  await installCamera(page, true, true)
  await page.goto('/purchases')
  await page.getByRole('button', {name:'New purchase',exact:true}).click()
  await page.getByRole('button', {name:'Scan receipt',exact:true}).click()
  const shutter = page.getByRole('button', {name:'Take receipt photo'})
  await expect(shutter).toBeEnabled()
  await fitCameraFixture(page)
  await shutter.focus()
  await page.keyboard.down('Space')
  const status = page.locator('.auto-capture-status')
  await expect(status).toContainText('1 section captured')
  // At offset 2000 the end crosses the lower edge of the camera. One
  // corner shows the tabletop while the other still has paper to capture.
  const preview = page.getByRole('img', {name:'Captured receipt so far'})
  const colorPixels = () => preview.evaluate(el => {
    const c = el as HTMLCanvasElement
    const pixels = c.getContext('2d')!.getImageData(0,0,c.width,c.height).data
    let count = 0
    for (let i=0; i<pixels.length; i+=4) if (Math.abs(pixels[i]! - pixels[i+2]!)>30) count++
    return count
  })
  expect(await colorPixels()).toBe(0)
  await page.evaluate(() => { window.receiptOffset = 2055 })
  await expect(status).toContainText('Bottom in view')
  expect(await colorPixels()).toBe(0)
  await page.getByRole('button', {name:'Close dialog',exact:true}).click()
  await page.keyboard.up('Space')
})

test('continuous handheld sweep fits the whole receipt beside the live camera', async ({page,request}) => {
  await seed(page,request,'Handheld '+crypto.randomUUID().slice(0,8))
  await installCamera(page,true)
  await page.goto('/purchases')
  await page.getByRole('button',{name:'New purchase',exact:true}).click()
  await page.getByRole('button',{name:'Scan receipt',exact:true}).click()
  const shutter=page.getByRole('button',{name:'Take receipt photo'})
  await expect(shutter).toBeEnabled()
  await fitCameraFixture(page)
  const button=(await shutter.boundingBox())!
  const pane=page.locator('.panorama-viewport')
  await expect(pane).toBeVisible()
  const before=(await page.locator('video').boundingBox())!
  const initialPane=await pane.boundingBox()
  const touch=await page.context().newCDPSession(page)
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:button.x+button.width/2,y:button.y+button.height/2}]})
  const preview=page.getByRole('img',{name:'Captured receipt so far'})
  await expect(preview).toBeVisible()
  const initial=(await preview.boundingBox())!
  const live=(await page.locator('video').boundingBox())!
  expect(live).toEqual(before)
  expect(live.width).toBeCloseTo(initial.width * 2,0)
  expect(live.x+live.width).toBeLessThan(initial.x)
  const space=(await pane.boundingBox())!
  expect(space).toEqual(initialPane)
  expect(initial.width).toBeCloseTo(space.width,0)
  expect(live.y).toBeCloseTo(space.y,0)
  expect(live.height).toBeCloseTo((await page.locator('.camera-viewfinder').boundingBox())!.height-14,0)
  await expect(page.locator('video')).toHaveCSS('object-fit','cover')
  await expect(page.getByRole('slider',{name:'Camera zoom'})).toBeDisabled()
  // Continuous motion from the first lines, including lateral sway, changes
  // of angle/distance and exposure. No step waits for the matcher to succeed.
  for(let y=0;y<=2000;y+=20){
    await page.evaluate(offset=>{window.receiptOffset=offset},y)
    await page.waitForTimeout(80)
  }
  // Once the paper reaches the height of the pane, it fits by narrowing.
  await expect.poll(()=>preview.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThan(space.height - 1)
  // Read both ratios together because the next section can arrive between browser calls.
  const {fitted,ratio}=await preview.evaluate(el=>{
    const canvas=el as HTMLCanvasElement
    return {fitted:canvas.getBoundingClientRect().toJSON(),ratio:canvas.height/canvas.width}
  })
  expect(await page.locator('video').boundingBox()).toEqual(before)
  const area=(await pane.boundingBox())!
  expect(fitted.width).toBeLessThan(initial.width)
  expect(fitted.y).toBeGreaterThanOrEqual(area.y-1)
  expect(fitted.y+fitted.height).toBeLessThanOrEqual(area.y+area.height+1)
  expect(fitted.y+fitted.height).toBeLessThan((await page.locator('.auto-capture-status').boundingBox())!.y)
  expect(fitted.height/fitted.width).toBeCloseTo(ratio,2)
  await expect(page.locator('.auto-capture-status')).toContainText('Move slowly')
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await expect(page.getByLabel('Amount ($)',{exact:true})).toHaveValue('1830.00',{timeout:40000})
  const pixels = await page.getByAltText('Receipt photo').evaluate(el=>(el as HTMLImageElement).naturalHeight)
  expect(pixels).toBeGreaterThan(2490)
  expect(pixels).toBeLessThan(2710)
  await expect(page.getByLabel('Description',{exact:true})).toHaveValue(/Walnuts 1 [\s\S]*60 — \$60\.00/)
})

test('a frozen camera offers a restart with captured lines retained', async ({page,request}) => {
  await seed(page,request,'Paused camera')
  await installCamera(page)
  await page.goto('/purchases')
  await page.getByRole('button',{name:'New purchase',exact:true}).click()
  await page.getByRole('button',{name:'Scan receipt',exact:true}).click()
  const shutter=page.getByRole('button',{name:'Take receipt photo'})
  await expect(shutter).toBeEnabled()
  await fitCameraFixture(page)
  const button=(await shutter.boundingBox())!
  const touch=await page.context().newCDPSession(page)
  const hold=()=>touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:button.x+button.width/2,y:button.y+button.height/2}]})
  const status=page.locator('.auto-capture-status')
  let uploads=0
  page.on('request',r=>{if(r.method()==='POST' && r.url().endsWith('/receipt-scans')) uploads++})
  await hold()
  await expect(status).toContainText('1 section captured')
  await page.evaluate(()=>{window.receiptOffset=130})
  await expect(status).toContainText('2 sections captured')
  await page.locator('video').evaluate(el=>el.pause())
  await expect(status).toContainText('Camera preview paused')
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await expect(page.getByRole('alert')).toContainText('camera stopped updating')
  expect(uploads).toBe(0)
  await page.getByRole('button',{name:'Try camera again'}).click()
  await expect(shutter).toBeEnabled()
  await hold()
  await page.evaluate(()=>{window.receiptOffset=290})
  await expect(status).toContainText('3 sections captured')
  await touch.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]})
  await page.getByRole('button',{name:'Close dialog'}).click()
  expect(uploads).toBe(0)
})
