import { test,expect,type Page } from '@playwright/test'
import { command } from '../e2e/helpers'
import type { ChangePage, Snapshot } from '../../src/api/models'
import { previousMonth } from '../../src/lib/moments'

async function swipeGesture(page:Page){
  const cdp=await page.context().newCDPSession(page)
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1})
  const card=page.locator('.moment')
  return async (distance:number)=>{
    const box=(await card.locator('.slide').boundingBox())!
    const x=box.x+box.width/2,y=box.y+box.height/2
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]})
    for(let i=1;i<=5;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+distance*i/5,y:y+i}]})
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  }
}

test('Home reacts to confirmed records, persists the latest relevant card and animates the real cards', async({page,request},info)=>{
  test.setTimeout(100000)
  const errors:string[]=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.setViewportSize({width:390,height:844})
  const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
  const month=date.slice(0,7),last=previousMonth(month)
  await command(request,'household.initialize',{name:'Test home'})
  const alex=await command(request,'user.create',{name:'Alex'})
  const sam=await command(request,'user.create',{name:'Sam'})
  const initial=await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot
  const cat=(name:string)=>initial.records.categories.find(c=>c.name===name)!.id
  const food=cat('Food'),savings=cat('Savings'),phone=cat('Phone')
  const allocations=(save:number)=>[{category_id:food,amount_minor:20000},{category_id:phone,amount_minor:50000},{category_id:savings,amount_minor:save}]
  await command(request,'budget.set',{month:last,expected_income_minor:420000,allocations:allocations(50000)},alex.id)
  await command(request,'purchase.create',{item:'Lunch',amount_minor:2500,category_id:food,transaction_date:last+'-01'},alex.id)
  const plan=await command(request,'budget.set',{month,expected_income_minor:420000,allocations:allocations(0)},alex.id)
  const card=page.locator('.moment')
  const legacyDismissal=async(seen:string[])=>{
    const key='pigpen-moments-v1/'+initial.records.household[0]!.id+'/'+alex.id
    // Exact persisted shape after clicking X on the original release.
    await page.evaluate(({key,month,seen})=>{
      localStorage.setItem(key,JSON.stringify({month,seen,visited:true}))
    },{key,month,seen})
    await page.reload()
  }
  async function show(id:string,amount:string){
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
    await expect(card).toHaveAttribute('data-scene',id)
    await expect(card).toContainText(amount)
    await expect(card.getByRole('button',{name:/dismiss|close/i})).toHaveCount(0)
    await expect.poll(()=>card.locator('canvas').evaluate(c=>{
      const ctx=c.getContext('2d')!
      return ctx.getImageData(0,0,c.width,c.height).data.some(a=>a>0)
    })).toBe(true)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy()
    await card.screenshot({path:info.outputPath((await card.getAttribute('data-event'))+'.png')})
  }
  await page.goto('/profiles')
  await page.getByRole('button',{name:/Alex/}).click()
  await show('gold-dance','$675')
  await expect(card.locator('button')).toHaveCount(0)
  await legacyDismissal([])
  await show('gold-dance','$675')
  await page.reload()
  await expect(page.getByRole('heading',{name:'Ask Sir Pennysworth'})).toBeVisible()
  await show('gold-dance','$675')
  const deposit=(amount_minor:number,user=alex)=>command(request,'income.create',{amount_minor,description:'Pay',transaction_date:date},user.id)
  await page.goto('/budget')
  await deposit(65000)
  await page.goto('/')
  await show('portrait-bill','$650')
  await deposit(125000)
  await show('bill-rain','$1,250')
  await deposit(20000)
  await show('bill-surf','$2,100')
  await expect(card).toHaveAttribute('data-event','income-half')
  await deposit(70000,sam)
  await show('cash-hoof-alternating','Sam')
  await deposit(140000)
  await show('cash-bath','$4,200')
  await page.screenshot({path:info.outputPath('home.png')})
  await page.emulateMedia({reducedMotion:'reduce'})
  const still=()=>card.locator('canvas').evaluate(c=>c.toDataURL())
  const first=await still()
  await page.waitForTimeout(150)
  expect(await still()).toBe(first)
  await page.emulateMedia({reducedMotion:'no-preference'})
  await expect.poll(still).not.toBe(first)
  await page.goto('/profiles')
  await page.getByRole('button',{name:/Sam/}).click()
  await show('cash-bath','$4,200')
  await page.goto('/profiles')
  await page.getByRole('button',{name:/Alex/}).click()
  await expect(page.getByTestId('selected-profile')).toHaveText('Alex')
  await show('cash-bath','$4,200')
  await deposit(15000)
  await show('cash-hoof-dance','$150')
  // The next five occurrences complete the two-art, three-message cycle.
  const combinations=new Set<string>()
  for(let i=0;i<6;i++){
    if(i){
      await deposit(10000)
      await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
      await expect(card).toContainText('$'+(150+i*100))
    }
    await expect(card).toHaveAttribute('data-scene',i%2?'money-machine':'cash-hoof-dance')
    const title=await card.locator('h2').innerText()
    combinations.add(await card.getAttribute('data-scene')+title.replace(/\d+/g,'#'))
  }
  expect(combinations.size).toBe(6)
  for(const [index,amount] of [35000,85000].entries()){
    await command(request,'budget.set',{month,expected_revision:plan.revision+index,expected_income_minor:420000,allocations:allocations(amount)},alex.id,plan.id)
    await show(index?'coin-mountain':'slot-dance',index?'$850':'$350')
  }
  const save=(amount_minor:number)=>command(request,'savings.create',{amount_minor,kind:'contribution',description:'Savings',transaction_date:date},alex.id)
  await save(5000)
  await show('slot-dance','$50')
  await expect(card).toHaveAttribute('data-event','savings-deposit')
  await save(80000)
  await show('gold-dance','$850')
  await expect(card).toHaveAttribute('data-event','savings-goal')
  await command(request,'wishlist.create',{name:'Garden bench',price_minor:7500},alex.id)
  await show('bill-airplane','Garden bench')
  await page.goto('/profiles')
  await page.getByRole('button',{name:/Sam/}).click()
  await show('gold-dance','$850')
  await page.goto('/profiles')
  await page.getByRole('button',{name:/Alex/}).click()
  await show('bill-airplane','Garden bench')
  const req=await command(request,'request.create',{item:'Desk lamp',amount_minor:8500,category_id:phone},alex.id)
  await show('bill-airplane','Desk lamp')
  await command(request,'vote.set',{request_id:req.id,request_revision:req.revision,approved:true},sam.id)
  await show('coin-flip','Sam')
  await command(request,'purchase.create',{transaction_date:date,category_id:phone,amount_minor:8500,item:'Desk lamp',request_id:req.id,request_revision:req.revision},alex.id)
  await show('coin-pile-dizzy','Desk lamp')
  const bill=await command(request,'bill.create',{category_id:phone,amount_minor:7395,name:'Internet',start_date:month+'-01',due_day:1},alex.id)
  await command(request,'bill.pay',{bill_id:bill.id,due_date:month+'-01',transaction_date:date},alex.id)
  await show('cash-register','$73.95')
  const second=await command(request,'bill.create',{category_id:phone,amount_minor:1000,name:'Cell',start_date:month+'-01',due_day:1},alex.id)
  await command(request,'bill.pay',{bill_id:second.id,due_date:month+'-01',transaction_date:date},alex.id)
  await show('cash-hoof-alternating','both bills')
  await expect(card).toHaveAttribute('data-event','bills-complete')
  const purchase={transaction_date:date,category_id:food,amount_minor:10000,item:'Groceries'}
  const groceries=await command(request,'purchase.create',purchase,alex.id)
  await show('thinking-chart','$100')
  await expect(card).toHaveAttribute('data-event','category-half')
  const update=(n:number,revision:number)=>command(request,'purchase.update',{...purchase,amount_minor:n,expected_revision:revision},alex.id,groceries.id)
  await update(18500,1)
  await show('empty-satchel','$15')
  await legacyDismissal([month+'/empty-satchel/'+food])
  await show('empty-satchel','$15')
  await update(20000,2)
  await show('wallet-moths','$0')
  await expect(card).toHaveAttribute('data-event','fully-spent')
  await update(24200,3)
  await show('giant-coin','$42')
  await page.waitForTimeout(1700)
  const end=await still()
  await page.reload()
  await show('giant-coin','$42')
  expect(await still()).toBe(end)
  // A one-shot animation holds its last frame on reload, then starts over
  // on swipe-back. Check for a painted intermediate frame and the landing.
  const swipe=await swipeGesture(page)
  await swipe(-115)
  await expect(card).not.toHaveAttribute('data-scene','giant-coin')
  await swipe(115)
  await expect(card).toHaveAttribute('data-scene','giant-coin')
  await expect.poll(()=>card.locator('canvas').evaluate((c,end)=>
    c.getContext('2d')!.getImageData(0,0,c.width,c.height).data.some(a=>a>0)&&c.toDataURL()!==end,end)).toBe(true)
  await expect.poll(async()=>await still()===end).toBe(true)
  await update(18200,4)
  await show('bill-surf','$18')
  await page.setViewportSize({width:320,height:700})
  await page.screenshot({path:info.outputPath('small.png')})
  await page.setViewportSize({width:1440,height:920})
  await page.screenshot({path:info.outputPath('large.png')})
  await update(16000,5)
  await show('bill-surf','$40')
  await expect(card).toHaveAttribute('data-event','breathing-room')
  // The server clock may be in the second half of the month. Simulate
  // a day-ten confirmation in this disposable browser and its sync response.
  const early=month+'-10T16:00:00Z'
  await page.clock.setFixedTime(new Date(early))
  const extra=await command(request,'purchase.create',{transaction_date:month+'-10',category_id:phone,
    amount_minor:20605,item:'Phone repair'},alex.id)
  await page.route('**/api/v1/sync/pull?*',async route=>{
    const response=await route.fetch()
    const body=await response.json() as ChangePage
    for(const change of body.changes)if(change.record.id===extra.id)change.record.updated_at=early
    await route.fulfill({response,json:body})
  })
  await page.evaluate(()=>{document.documentElement.dataset.theme='dark'})
  await show('thinking-chart','$375')
  await page.clock.setFixedTime(new Date(month+'-11T16:01:00Z'))
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
  await expect(card).toContainText('$375')
  await page.clock.setFixedTime(new Date(month+'-16T16:01:00Z'))
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
  await expect(card).not.toHaveAttribute('data-event','thinking-chart')
  await expect(card).toBeVisible()
  expect(errors).toEqual([])
})

test.describe('installed app',()=>{
  test.use({serviceWorkers:'allow'})
  test('waiting purchases do not trigger a card, confirmed cards reopen offline',async({page,context,request})=>{
    test.setTimeout(60000)
    const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
    const month=date.slice(0,7)
    const snapshot=async()=>(await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot).records
    if(!(await snapshot()).household.length)await command(request,'household.initialize',{name:'Test home'})
    const actor=await command(request,'user.create',{name:'Offline profile'})
    const data=await snapshot()
    const food=data.categories.find(c=>c.name==='Food')!
    const plan=data['budget-months'].find(b=>b.month===month)
    const spent=data.purchases.filter(p=>!p.deleted&&p.category_id===food.id&&p.transaction_date.startsWith(month)).reduce((n,p)=>n+p.amount_minor,0)
    await command(request,'budget.set',{month,expected_revision:plan?.revision??0,expected_income_minor:420000,
      // Cover confirmed savings from the previous scenario so the household
      // is in budget before the offline purchase crosses the Food limit.
      allocations:[{category_id:food.id,amount_minor:spent+1000},
        {category_id:data.categories.find(c=>c.name==='Savings')!.id,amount_minor:85000},
        {category_id:data.categories.find(c=>c.name==='Phone')!.id,amount_minor:100000}]},actor.id,plan?.id)
    await page.setViewportSize({width:390,height:844})
    await page.goto('/profiles')
    await page.getByRole('button',{name:/Offline profile/}).click()
    await expect(page.getByRole('heading',{name:'Ask Sir Pennysworth',exact:true})).toBeVisible()
    await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true)
    await context.setOffline(true)
    await page.reload()
    await page.getByRole('navigation',{name:'Mobile navigation'}).getByRole('link',{name:'Purchases',exact:true}).click()
    await page.getByRole('button',{name:'New purchase',exact:true}).click()
    await page.getByRole('button',{name:'Enter manually',exact:true}).click()
    await page.getByLabel('Item or service').fill('Offline groceries')
    await page.getByLabel('Amount ($)',{exact:true}).fill('15.50')
    await page.getByRole('dialog').getByRole('combobox',{name:'Category',exact:true}).selectOption({label:'Food'})
    await page.getByRole('button',{name:'Save',exact:true}).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByRole('link',{name:'PigPen home',exact:true}).click()
    await expect(page.getByText('1 purchase waiting to sync.',{exact:true})).toBeVisible()
    // In a fresh household $5.50 is 55% of the $10 allocation. With earlier
    // groceries in the same month it can fall below the 25% threshold.
    const expectedScene=550 >= (spent+1000)*0.25 ? 'wrecking-coin' : 'giant-coin'
    const alert=page.locator(`[data-scene="${expectedScene}"]`)
    await expect(page.locator('[data-scene="giant-coin"], [data-scene="wrecking-coin"]')).toHaveCount(0)
    await context.setOffline(false)
    await expect(alert).toContainText('$5.50')
    await context.setOffline(true)
    await page.reload()
    await expect(alert).toContainText('$5.50')
    await expect.poll(()=>page.locator('.moment canvas').evaluate(c=>c.getContext('2d')!.getImageData(0,0,c.width,c.height).data.some(a=>a>0))).toBe(true)
    await expect(page.locator('.moment canvas')).toHaveCount(1)
  })
})

test('Home recovers an existing category overage after the earlier recovery ran with no active card',async({page,request},info)=>{
  test.setTimeout(45000)
  const month='2034-12',date=month+'-19'
  await page.clock.setFixedTime(new Date(date+'T15:41:00Z'))
  await page.setViewportSize({width:393,height:852})
  const snapshot=async()=>(await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot).records
  if(!(await snapshot()).household.length)await command(request,'household.initialize',{name:'Test home'})
  const actor=await command(request,'user.create',{name:'Casey'})
  const category=await command(request,'category.create',{name:'Large expenses',month},actor.id)
  const data=await snapshot()
  const food=data.categories.find(c=>c.name==='Food')!
  await command(request,'budget.set',{month,expected_income_minor:1657333,allocations:[
    {category_id:category.id,amount_minor:50000},{category_id:food.id,amount_minor:807333},
    {category_id:data.categories.find((c:{name:string})=>c.name==='Phone')!.id,amount_minor:800000}]},actor.id)
  await command(request,'purchase.create',{transaction_date:date,category_id:category.id,amount_minor:108649,item:'Repair'},actor.id)
  await command(request,'purchase.create',{transaction_date:date,category_id:food.id,amount_minor:76731,item:'Groceries'},actor.id)
  await command(request,'purchase.create',{transaction_date:date,category_id:data.categories.find((c:{name:string})=>c.name==='Phone')!.id,amount_minor:80000,item:'Phone'},actor.id)
  const key='pigpen-moments-v1/'+data.household[0]!.id+'/'+actor.id
  await page.addInitScript(({key,month})=>{
    if(localStorage.getItem(key)===null)
      localStorage.setItem(key,JSON.stringify({month,visited:true,seen:[],rotations:{}}))
    localStorage.setItem('pigpen-month',month)
  },{key,month})
  await page.goto('/profiles')
  await page.getByRole('button',{name:/Casey/}).click()
  const card=page.getByRole('region',{name:'Budget update'})
  await expect(card).toBeInViewport()
  await expect(card).toHaveAttribute('data-scene','giant-coin')
  await expect(card).toContainText('Large expenses')
  await expect(card).toContainText('$586.49 over budget')
  await expect(card).toContainText('$1,086.49 against a $500 budget')
  await expect(card.locator('button')).toHaveCount(0)
  await expect.poll(()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)!).active?.landed,key)).toBe(true)
  await page.screenshot({path:info.outputPath('current-budget.png')})
  const texture=/\/coin-pile(?:-[\w-]+)?\.png(?:\?.*)?$/
  let release!:()=>void
  const gate=new Promise<void>(resolve=>{release=resolve})
  await page.route(texture,async route=>{await gate;await route.continue()})
  const requested=page.waitForRequest(texture)
  try {
    await page.reload({waitUntil:'domcontentloaded'})
    await requested
    await page.waitForTimeout(2700)
    await expect(page.locator('.startup-loading')).toBeVisible({timeout:500})
  } finally {release()}
  await expect(page.locator('.startup-loading')).toHaveCount(0)
  expect(await card.locator('canvas').evaluate(c=>
    c.getContext('2d')!.getImageData(0,0,c.width,c.height).data.some(channel=>channel>0))).toBe(true)
  await expect(card).toContainText('$586.49 over budget')
  await expect(card).toBeInViewport()
  await page.getByRole('link',{name:'Budget',exact:true}).click()
  await expect(page.getByTestId('remaining')).toContainText('$13,919.53')
})

test.describe('Home carousel',()=>{
  test.use({serviceWorkers:'allow',hasTouch:true})
  test('swipes through three distinct scenes, remembers a choice offline and retires a stale choice',async({page,context,request},info)=>{
    test.setTimeout(60000)
    await page.setViewportSize({width:390,height:844})
    const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
    const snapshot=async()=>(await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot).records
    if(!(await snapshot()).household.length)await command(request,'household.initialize',{name:'Test home'})
    const a=await command(request,'user.create',{name:'Rowan'})
    const b=await command(request,'user.create',{name:'Hayden'})
    const data=await snapshot()
    const food=data.categories.find(c=>c.name==='Food')!
    for(const actor of [a,b,a])await command(request,'income.create',{transaction_date:date,amount_minor:1500,description:'Pay'},actor.id)
    await command(request,'savings.create',{transaction_date:date,amount_minor:100,kind:'contribution',description:'Deposit'},a.id)
    await command(request,'purchase.create',{transaction_date:date,amount_minor:26000,item:'Coat',category_id:food.id},a.id)
    await page.goto('/profiles')
    await page.getByRole('button',{name:/Rowan/}).click()
    const card=page.locator('.moment'),position=card.locator('.sr-only')
    const previous=card.getByRole('button',{name:'Previous update'})
    const next=card.getByRole('button',{name:'Next update'})
    await expect(card).toBeInViewport()
    const wish={name:'Kayak',price_minor:10000}
    const created=await command(request,'wishlist.create',wish,a.id)
    const sync=()=>page.evaluate(()=>window.dispatchEvent(new Event('focus')))
    await sync()
    await expect(card).toContainText('Kayak')
    await expect(position).toHaveText('1 of 3')
    await expect(card.getByRole('button')).toHaveCount(2)
    await expect(card.locator('.dot')).toHaveCount(0)
    for(const width of [320,1440,390]){
      await page.setViewportSize({width,height:844})
      const bounds=(await card.boundingBox())!
      const left=(await previous.boundingBox())!,right=(await next.boundingBox())!
      const slide=(await card.locator('.slide').boundingBox())!
      expect(left.x+left.width).toBeLessThanOrEqual(right.x)
      expect(Math.abs((left.x+right.x+right.width)/2-(bounds.x+bounds.width/2))).toBeLessThan(1)
      for(const button of [left,right]){
        expect(button.y).toBeGreaterThanOrEqual(slide.y+slide.height-1)
        expect(Math.abs(bounds.y+bounds.height-button.y-button.height)).toBeLessThan(3)
        expect(button.width).toBeGreaterThanOrEqual(44)
        expect(button.height).toBeGreaterThanOrEqual(44)
      }
      await card.screenshot({path:info.outputPath('chevrons-'+width+'.png')})
    }
    const swipe=await swipeGesture(page)
    const originalColor=await card.getAttribute('data-tone')
    await swipe(-16)
    await expect(card).toContainText('Kayak')
    await expect(card).toHaveAttribute('data-tone',originalColor!)
    await swipe(-115)
    await expect(position).toHaveText('2 of 3')
    await expect(page.locator('.refresh-host')).toHaveCSS('--pull-distance','0px')
    const secondColor=await card.getAttribute('data-tone')
    const scenes=new Set([await card.getAttribute('data-scene')])
    await swipe(115)
    await expect(card).toContainText('Kayak')
    await expect(card).toHaveAttribute('data-tone',originalColor!)
    await previous.click()
    await expect(position).toHaveText('3 of 3')
    await next.press('ArrowRight')
    await expect(card).toContainText('Kayak')
    await expect(card).toHaveAttribute('data-tone',originalColor!)
    const colors=new Set<string>()
    for(let i=0;i<3;i++){
      if(i)await next.click()
      if(i===1)await expect(card).toHaveAttribute('data-tone',secondColor!)
      const color=await card.getAttribute('data-tone')
      expect(['sage','rose','gold','aqua','lavender','clay']).toContain(color)
      colors.add(color!)
      await card.screenshot({path:info.outputPath('slide-'+i+'.png')})
      await expect(position).toHaveText(`${i+1} of 3`)
      scenes.add(await card.getAttribute('data-scene'))
      await expect(card.locator('canvas')).toHaveCount(1)
    }
    expect(scenes.size).toBe(3)
    expect(colors.size).toBe(3)
    await swipe(-120)
    await expect(card).toContainText('Kayak')
    await expect(card).toHaveAttribute('data-tone',originalColor!)
    await command(request,'savings.create',{transaction_date:date,amount_minor:2300,kind:'contribution',description:'Second deposit'},b.id)
    await sync()
    await expect(position).toHaveText('2 of 3')
    await expect(card).toContainText('Kayak')
    await expect(card).toHaveAttribute('data-tone',originalColor!)
    await page.goto('/profiles')
    await page.getByRole('button',{name:/Hayden/}).click()
    await expect(card).toBeVisible()
    await expect(card).not.toContainText('Kayak')
    await page.goto('/profiles')
    await page.getByRole('button',{name:/Rowan/}).click()
    await expect(card).toContainText('Kayak')
    await expect(card).toHaveAttribute('data-tone',originalColor!)
    await expect.poll(()=>page.evaluate(()=>!!navigator.serviceWorker.controller)).toBe(true)
    await context.setOffline(true)
    await page.reload()
    await expect(card).toContainText('Kayak')
    await expect(card).toHaveAttribute('data-tone',originalColor!)
    await expect(position).toHaveText('2 of 3')
    await card.screenshot({path:info.outputPath('remembered.png')})
    await context.setOffline(false)
    await command(request,'wishlist.update',{...wish,status:'archived',expected_revision:created.revision},a.id,created.id)
    await sync()
    await expect(card).not.toContainText('Kayak')
    await expect(position).toHaveText(/^1 of /)
    const remaining=Number((await position.textContent())!.split(' of ')[1])
    for(let i=1;i<remaining;i++){
      await next.click()
      await expect(card).not.toContainText('Kayak')
    }
  })
})
