import { test,expect } from '@playwright/test'
import { createServer } from 'node:http'
import { seed } from './helpers'

test('opening, foregrounding and pulling sync before automatic updates; current or failed sync never reloads',async({browser,request,baseURL},info)=>{
 test.setTimeout(45000)
 let revision=0,workerChecks=0,syncFailure=false
 let finishDownload!:(ok:boolean)=>void
 const holdDownload=()=>new Promise<boolean>(resolve=>{finishDownload=resolve})
 let download=holdDownload()
 // A private origin serves real worker revisions and can pause or fail an installation.
 const server=createServer(async(req,res)=>{
  try{
   const path=new URL(req.url!,'http://localhost').pathname
   if(path==='/download'){
    res.writeHead(await download?200:503,{'cache-control':'no-store'});res.end();return
   }
   if(path.startsWith('/api/')){
    if(syncFailure&&path==='/api/v1/sync/pull'){res.writeHead(503,{'content-type':'application/json'});res.end(JSON.stringify({detail:'Synthetic unavailable server'}));return}
    const chunks:Buffer[]=[];for await(const chunk of req)chunks.push(Buffer.from(chunk))
    const headers = new Headers({'content-type':'application/json'})
    const token = req.headers['x-pigpen-cursor']
    if(typeof token==='string')headers.set('x-pigpen-cursor',token)
    const response=await fetch(baseURL+req.url!,{method:req.method,headers,body:['GET','HEAD'].includes(req.method!)?undefined:Buffer.concat(chunks)})
    res.writeHead(response.status,{'content-type':response.headers.get('content-type')||'application/json','cache-control':'no-store'})
    res.end(Buffer.from(await response.arrayBuffer()));return
   }
   const asset=await fetch(baseURL+path)
   if(path==='/sw.js'&&asset.ok){
    workerChecks++
    res.writeHead(200,{'content-type':'text/javascript','cache-control':'no-store','service-worker-allowed':'/'})
    res.end(await asset.text()+`
     if([1,3,4].includes(${revision}))self.addEventListener('install',event=>event.waitUntil(
      fetch('/download').then(response=>{if(!response.ok)throw new Error('Synthetic installation failure')})
     ))
     self.addEventListener('message',event=>{if(event.data?.type==='TEST_VERSION')event.ports[0].postMessage(${revision})})`);return
   }
   res.writeHead(asset.status,{'content-type':asset.headers.get('content-type')||'application/octet-stream','cache-control':'no-store'})
   res.end(Buffer.from(await asset.arrayBuffer()))
  }catch{res.writeHead(500);res.end()}
 })
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
 const address=server.address() as {port:number}
 const context=await browser.newContext({baseURL:'http://127.0.0.1:'+address.port,viewport:{width:390,height:844}})
 try{
  let page=await context.newPage()
  await seed(page,request,'App update actor')
  await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true)
  const workerVersion=()=>page.evaluate(()=>new Promise<number>(resolve=>{const channel=new MessageChannel();channel.port1.onmessage=event=>{channel.port1.close();resolve(event.data)};navigator.serviceWorker.controller!.postMessage({type:'TEST_VERSION'},[channel.port2])}))
  const mark=()=>page.evaluate(()=>{Reflect.set(window,'beforeAppUpdate',true)})
  const pull=()=>page.evaluate(()=>{
   scrollTo(0,0)
   const el=document.querySelector('main')!
   for(const [type,y] of [['touchstart',220],['touchmove',390],['touchend',390]] as const){
    const touch=new Touch({identifier:1,target:el,clientX:180,clientY:y})
    el.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,touches:type==='touchend'?[]:[touch],changedTouches:[touch]}))
   }
  })
  await expect(page.getByRole('button',{name:'Update app',exact:true})).toHaveCount(0)
  await expect.poll(()=>workerChecks).toBeGreaterThanOrEqual(2)
  await page.waitForTimeout(650) // Let the initial automatic update check settle before changing the served revision.
  await expect(page.locator('.sync-loading')).toHaveCount(0)
  let release!:()=>void
  const gate=new Promise<void>(resolve=>{release=resolve})
  let requested=false
  await page.route('**/api/v1/sync/pull?**',async route=>{requested=true;await gate;await route.continue()})
  await mark();revision=1
  const before=workerChecks
  await pull()
  await expect.poll(()=>requested).toBe(true)
  await expect(page.locator('.pull-refresh')).toHaveClass(/refreshing/)
  expect(await workerVersion()).toBe(0) // Never activate ahead of saved-data synchronization.
  const update=page.locator('.update-screen')
  await expect(update).toHaveCount(0)
  release()
  await expect(update).toBeVisible()
  await expect(update).toHaveCSS('background-color','rgb(246, 220, 228)')
  expect(await update.boundingBox()).toEqual({x:0,y:0,width:390,height:844})
  await expect(update.locator('.brand-logo')).toBeVisible()
  await expect(update.locator('.loading-lettering')).toBeVisible()
  await expect(update.locator('canvas')).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('Loading...')
  await expect(page.getByRole('link',{name:'PigPen home'})).toHaveCount(0)
  await page.waitForTimeout(1800)
  await page.screenshot({path:info.outputPath('installing.png')})
  await page.waitForTimeout(800) // The minimum has elapsed during this slow installation.
  expect(await workerVersion()).toBe(0)
  const reloaded=page.waitForEvent('domcontentloaded')
  finishDownload(true);await reloaded
  await expect.poll(()=>page.evaluate(()=>Reflect.get(window,'beforeAppUpdate')===undefined)).toBe(true)
  await expect(page.getByTestId('selected-profile')).toHaveText('App update actor',{timeout:2000})
  await expect(page.locator('.startup-loading')).toHaveCount(0)
  expect(await workerVersion()).toBe(1)
  expect(workerChecks).toBeGreaterThan(before)
  await page.unroute('**/api/v1/sync/pull?**')
  // Same version: synchronize and check, without a page reload.
  await mark();await pull()
  await expect(page.locator('.pull-refresh')).toHaveClass(/refreshing/)
  await expect(update).toHaveCount(0)
  await expect(page.locator('.pull-refresh')).not.toHaveClass(/refreshing/)
  await expect(update).toHaveCount(0)
  expect(await page.evaluate(()=>Reflect.get(window,'beforeAppUpdate'))).toBe(true)
  // Returning to an already-open app uses the same sync-before-update path.
  revision=2
  await mark()
  await page.evaluate(()=>{const dialog=document.createElement('dialog');dialog.id='update-safety-test';document.body.append(dialog);dialog.showModal();window.dispatchEvent(new Event('focus'))})
  await expect.poll(()=>page.evaluate(async()=>!!(await navigator.serviceWorker.getRegistration())?.waiting)).toBe(true)
  await expect(update).toHaveCount(0)
  expect(await workerVersion()).toBe(1)
  expect(await page.evaluate(()=>Reflect.get(window,'beforeAppUpdate'))).toBe(true)
  await page.evaluate(()=>document.querySelector('#update-safety-test')!.remove())
  const foregroundReload=page.waitForEvent('domcontentloaded')
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await foregroundReload
  await expect.poll(workerVersion).toBe(2)
  await expect(page.getByRole('button',{name:'Update app',exact:true})).toHaveCount(0)
  // Count visible launches across documents, including a brief restart during an update reload.
  await page.close()
  revision=3
  download=holdDownload()
  page=await context.newPage()
  await page.addInitScript(()=>{
   const observer=new MutationObserver(()=>{
    if(!document.querySelector('.startup-loading'))return
    sessionStorage.setItem('test-launch-count',String(Number(sessionStorage.getItem('test-launch-count'))+1))
    observer.disconnect()
   })
   observer.observe(document,{childList:true,subtree:true})
  })
  const launchCount=()=>page.evaluate(()=>Number(sessionStorage.getItem('test-launch-count')))
  await page.goto('/')
  await expect.poll(()=>page.evaluate(async()=>!!(await navigator.serviceWorker.ready).installing)).toBe(true)
  await page.waitForTimeout(2600) // The download outlasts the opening minimum.
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await expect(page.locator('.startup-loading')).toHaveCount(1)
  await expect(page.locator('.update-screen,.app-header')).toHaveCount(0)
  const openingReload=page.waitForEvent('domcontentloaded')
  finishDownload(true)
  await openingReload
  await expect(page.getByTestId('selected-profile')).toHaveText('App update actor',{timeout:2000})
  expect(await workerVersion()).toBe(3)
  expect(await launchCount()).toBe(1)
  await expect(page.locator('.sync-loading')).toHaveCount(0)
  // A later, independent reload must still have its own opening.
  await page.reload()
  await expect(page.locator('main.loading-screen .startup-loading')).toBeVisible()
  await expect(page.getByTestId('selected-profile')).toHaveText('App update actor')
  expect(await launchCount()).toBe(2)
  await mark()
  // A failed download must reveal the original page and restore its controls.
  revision=4
  download=holdDownload()
  await pull()
  await expect(page.locator('.update-screen')).toBeVisible()
  finishDownload(false)
  await expect(page.locator('.update-screen')).toHaveCount(0)
  await expect(page.getByRole('link',{name:'PigPen home'})).toBeVisible()
  await expect(page.locator('.pull-refresh')).not.toHaveClass(/refreshing/)
  expect(await workerVersion()).toBe(3)
  expect(await page.evaluate(()=>Reflect.get(window,'beforeAppUpdate'))).toBe(true)
  // Failed data synchronization: never activate the newer version.
  syncFailure=true
  revision=5
  await pull()
  await expect(page.locator('.pull-refresh')).toHaveClass(/refreshing/)
  await expect(page.locator('.pull-refresh')).not.toHaveClass(/refreshing/)
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.locator('.update-screen')).toHaveCount(0)
  expect(await workerVersion()).toBe(3) // A background check may download a new version.
  expect(await page.evaluate(()=>Reflect.get(window,'beforeAppUpdate'))).toBe(true)
  // A version downloaded in the background should use the same screen on the next safe pull.
  syncFailure=false
  await page.evaluate(async()=>{await (await navigator.serviceWorker.ready).update()})
  await expect.poll(()=>page.evaluate(async()=>!!(await navigator.serviceWorker.ready).waiting)).toBe(true)
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.evaluate(()=>{
   localStorage.setItem('pigpen-dark-mode','true')
   document.documentElement.dataset.theme='dark'
  })
  const readyReload=page.waitForEvent('domcontentloaded')
  await pull()
  const readyScreen=page.locator('.update-screen')
  await expect(readyScreen).toHaveCSS('background-color','rgb(73, 48, 62)')
  await expect(readyScreen.locator('canvas')).toBeVisible()
  await page.screenshot({path:info.outputPath('waiting-dark.png')})
  await readyReload
  await expect(page.locator('main.loading-screen .loading-lettering')).toBeVisible()
  await expect(page.getByTestId('selected-profile')).toHaveText('App update actor')
  expect(await workerVersion()).toBe(5)
  await expect(page.locator('.startup-loading')).toHaveCount(0)
  // A fast opening update still plays one full minimum, even without session storage.
  const previousLaunches=await launchCount()
  await page.addInitScript(()=>{
   const write=Storage.prototype.setItem
   Storage.prototype.setItem=function(key,value){
    if(this===sessionStorage&&key==='pigpen-update-elapsed')throw new DOMException('Storage disabled','SecurityError')
    write.call(this,key,value)
   }
  })
  revision=6
  const openedAt=Date.now()
  await page.reload()
  await expect(page.locator('main.loading-screen .startup-loading')).toBeVisible()
  await page.waitForEvent('domcontentloaded')
  expect(Date.now()-openedAt).toBeGreaterThanOrEqual(2500)
  await expect(page.getByTestId('selected-profile')).toHaveText('App update actor',{timeout:2000})
  expect(await workerVersion()).toBe(6)
  expect(await launchCount()).toBe(previousLaunches+1)
 }finally{
  finishDownload(false)
  await context.close();server.closeAllConnections()
  await new Promise<void>(resolve=>server.close(()=>resolve()))
 }
})
