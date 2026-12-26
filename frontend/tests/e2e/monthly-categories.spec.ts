import {test,expect,type Page,type APIRequestContext} from '@playwright/test'
import {seed,command} from './helpers'
import type {Snapshot} from '../../src/api/models'
import {OTHER_CATEGORY_ID} from '../../src/lib/categoryMonths'
async function snapshot(request:APIRequestContext){return await(await request.get('/api/v1/sync/snapshot')).json() as Snapshot}
async function include(request:APIRequestContext,actor:string,id:string,month:string,included:boolean){const state=(await snapshot(request)).records['category-months'].find(x=>x.month===month);return command(request,'category.include',{month,included,expected_revision:state?.revision??0},actor,id)}
async function manual(page:Page){await page.goto('/purchases');await page.getByRole('button',{name:'New purchase',exact:true}).click();await page.getByRole('button',{name:'Enter manually',exact:true}).click()}
test('monthly management removes clutter, preserves allocations and reuses an existing category',async({page,request},info)=>{
 const actor=await seed(page,request,'Monthly management')
 const category=await command(request,'category.create',{name:'Monthly renovation',month:'2050-01'},actor.id)
 await command(request,'budget.set',{month:'2050-01',expected_income_minor:10000,allocations:[{category_id:category.id,amount_minor:3000}]},actor.id)
 await command(request,'purchase.create',{item:'Renovation history',amount_minor:1250,category_id:category.id,transaction_date:'2050-01-10'},actor.id)
 await page.goto('/budget');await page.getByLabel('Budget month').fill('2050-02')
 await page.getByRole('button',{name:'Manage categories',exact:true}).click()
 await page.getByRole('button',{name:'Edit name of Monthly renovation',exact:true}).click()
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:844})
  const save=(await page.getByRole('button',{name:'Save category',exact:true}).boundingBox())!
  const remove=(await page.getByRole('button',{name:'Remove',exact:true}).boundingBox())!
  expect(remove.x).toBe(save.x)
  expect(remove.width).toBe(save.width)
  expect(remove.y-(save.y+save.height)).toBeCloseTo(8)
 }
 await page.getByRole('button',{name:'Remove',exact:true}).click()
 await page.getByRole('button',{name:'Cancel',exact:true}).click()
 await expect(page.getByLabel('Category name',{exact:true})).toHaveValue('Monthly renovation')
 await page.getByRole('button',{name:'Remove',exact:true}).click();await page.getByRole('button',{name:'Remove',exact:true}).click()
 await expect(page.locator('.category-row').filter({hasText:'Monthly renovation'})).toHaveCount(0)
 await expect(page.getByRole('dialog')).not.toContainText('Archived')
 await page.getByRole('button',{name:'Add category',exact:true}).click();await page.getByLabel('Category name',{exact:true}).fill('Monthly renovation')
 await page.getByRole('button',{name:'Add Monthly renovation',exact:true}).click()
 await expect(page.locator('.category-row').filter({hasText:'Monthly renovation'})).toHaveCount(1)
 const state=await snapshot(request)
 expect(state.records.categories.filter(c=>c.name==='Monthly renovation')).toHaveLength(1)
 expect(state.records['category-months'].find(x=>x.month==='2050-01')?.category_ids).toContain(category.id)
 const history=await(await request.get('/api/v1/budget-months/2050-01')).json()
 expect(history.allocated_minor).toBe(3000);expect(history.spent_minor).toBe(1250)
 const manager=page.getByRole('dialog',{name:'Manage categories'})
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:844})
  const month=(await manager.getByText('2050-02',{exact:true}).boundingBox())!
  const add=(await manager.getByRole('button',{name:'Add category',exact:true}).boundingBox())!
  expect(month.x+month.width).toBeLessThan(add.x)
  expect(month.y+month.height/2).toBeCloseTo(add.y+add.height/2,0)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
 }
 await page.screenshot({path:info.outputPath('monthly-management.png')})
})
test('purchase dates select monthly choices; Other is last and requires a separate explanation',async({page,request},info)=>{
 const actor=await seed(page,request,'Monthly purchase')
 const category=await command(request,'category.create',{name:'Seasonal project',month:'2051-01'},actor.id)
 await include(request,actor.id,category.id,'2051-02',false)
 await manual(page)
 const dialog=page.getByRole('dialog');const select=dialog.getByRole('combobox',{name:'Category',exact:true})
 await dialog.getByLabel('Item or service').fill('Permit for project');await dialog.getByLabel('Amount ($)',{exact:true}).fill('7.25')
 await dialog.getByLabel('Transaction date',{exact:true}).fill('2051-01-10')
 await select.selectOption(category.id)
 await dialog.getByLabel('Transaction date',{exact:true}).fill('2051-02-10')
 await expect(dialog.getByText('This category is not available for 2051-02. Choose another category or add it.',{exact:true})).toBeVisible()
 await expect(select.locator('option').last()).toHaveText('Other')
 await select.selectOption(OTHER_CATEGORY_ID)
 await expect(dialog.getByLabel('Please explain')).toBeVisible()
 await dialog.getByRole('button',{name:'Save',exact:true}).click();await expect(dialog).toBeVisible()
 await dialog.getByLabel('Please explain').fill('   ');await dialog.getByRole('button',{name:'Save',exact:true}).click();await expect(dialog.getByRole('alert')).toContainText('Please explain')
 await dialog.getByLabel('Please explain').fill('One-time permit');await dialog.getByLabel('Description',{exact:true}).fill('Keep these original notes')
 for(const width of [320,390,1440]){await page.setViewportSize({width,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)}
 await page.screenshot({path:info.outputPath('other-explanation.png')})
 await dialog.getByRole('button',{name:'Save',exact:true}).click();await expect(dialog).toHaveCount(0)
 const purchase=(await snapshot(request)).records.purchases.find(x=>x.item==='Permit for project')!
 expect(purchase.category_id).toBe(OTHER_CATEGORY_ID);expect(purchase.category_explanation).toBe('One-time permit');expect(purchase.description).toBe('Keep these original notes')
 await page.goto('/purchases?detail='+purchase.id);await expect(page.getByRole('dialog')).toContainText('One-time permit')
 await page.getByRole('button',{name:'Edit purchase',exact:true}).click();await expect(page.getByLabel('Please explain')).toHaveValue('One-time permit')
 await expect(select).toHaveValue(OTHER_CATEGORY_ID)
 await select.selectOption({label:'Food'});await expect(page.getByLabel('Please explain')).toHaveCount(0)
 await dialog.getByRole('button',{name:'Save changes',exact:true}).click();await expect(dialog).toHaveCount(0)
 const updated=(await snapshot(request)).records
 expect(updated.purchases.find(x=>x.id===purchase.id)?.category_id).toBe(updated.categories.find(c=>c.name==='Food')!.id)
})
test('offline removal conflict preserves purchase and explicitly re-adds before one retry',async({page,context,request})=>{
 const actor=await seed(page,request,'Monthly offline')
 const category=await command(request,'category.create',{name:'Offline project',month:'2052-01'},actor.id)
 await manual(page);const dialog=page.getByRole('dialog')
 await dialog.getByLabel('Item or service').fill('Retained offline purchase');await dialog.getByLabel('Amount ($)',{exact:true}).fill('2.50');await dialog.getByLabel('Transaction date',{exact:true}).fill('2052-01-10');await dialog.getByRole('combobox',{name:'Category',exact:true}).selectOption(category.id)
 await context.setOffline(true);await dialog.getByRole('button',{name:'Save',exact:true}).click();await expect(dialog).toHaveCount(0)
 await include(request,actor.id,category.id,'2052-01',false)
 await context.setOffline(false);await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
 await expect(page.getByRole('button',{name:'Add category and retry purchase',exact:true})).toBeVisible()
 expect((await snapshot(request)).records.purchases.filter(p=>p.item==='Retained offline purchase')).toHaveLength(0)
 await page.getByRole('button',{name:'Add category and retry purchase',exact:true}).click()
 await expect(page.getByRole('button',{name:'Add category and retry purchase',exact:true})).toHaveCount(0)
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
 await expect.poll(async()=>(await snapshot(request)).records.purchases.filter(p=>p.item==='Retained offline purchase').length).toBe(1)
 const p=(await snapshot(request)).records.purchases.find(p=>p.item==='Retained offline purchase')!
 expect(p.purchaser_id).toBe(actor.id);expect(p.transaction_date).toBe('2052-01-10')
})

test('approved subcategory proposals keep the established parent selection behavior',async({page,request})=>{
 const actor=await seed(page,request,'Monthly approval')
 const parent=await command(request,'category.create',{name:'Approved shared parent',allows_subcategories:true},actor.id)
 const child=await command(request,'category.create',{name:'Approved child',parent_id:parent.id},actor.id)
 const proposal=await command(request,'request.create',{item:'Monthly approved item',amount_minor:300,category_id:child.id},actor.id)
 for(const reviewer of (await snapshot(request)).records.users.filter(u=>u.active&&u.id!==actor.id))await command(request,'vote.set',{request_id:proposal.id,request_revision:proposal.revision,approved:true},reviewer.id)
 await page.goto('/approvals');await page.getByRole('article',{name:'Monthly approved item',exact:true}).getByRole('button',{name:'Record approved purchase',exact:true}).click()
 await expect(page.getByRole('dialog').getByRole('combobox',{name:'Category',exact:true})).toHaveValue(parent.id)
 await page.getByRole('dialog').getByRole('button',{name:'Save',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0)
 expect((await snapshot(request)).records.purchases.find(p=>p.request_id===proposal.id)?.category_id).toBe(parent.id)
})

test('category choices keep shared and personal budgets separate on phones',async({page,request},info)=>{
 const actor=await seed(page,request,'Avery')
 const other=await command(request,'user.create',{name:'Blair'})
 const shared=await command(request,'category.create',{name:'Home projects',allows_subcategories:true},actor.id)
 const {records}=await snapshot(request)
 const personal=records.categories.find(c=>c.owner_id===actor.id&&!c.parent_id)!
 const otherPersonal=records.categories.find(c=>c.owner_id===other.id&&!c.parent_id)!
 await page.goto('/budget')
 await page.getByRole('button',{name:'Manage categories',exact:true}).click()
 const add=page.getByRole('button',{name:'Add category',exact:true})
 await add.click()
 const form=page.getByRole('dialog',{name:'Add category',exact:true})
 const sharedChild=form.getByRole('radio',{name:/Shared subcategory/})
 const myChild=form.getByRole('radio',{name:/Personal subcategory/})
 const select=form.getByRole('combobox',{name:'Parent category'})
 const save=form.getByRole('button',{name:'Save category'})
 await expect(form.getByRole('radio',{name:/Shared category/})).toBeChecked()
 await expect(form.getByRole('radio')).toHaveCount(3)
 await expect(form).toContainText(personal.name)
 await expect(form).not.toContainText(otherPersonal.name)
 await form.getByLabel('Category name').fill('Large expenses')
 for(const width of [320,390,1440]){
  await page.setViewportSize({width,height:844})
  expect(await form.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true)
  if(width===390)await page.screenshot({path:info.outputPath('category-choices.png'),animations:'disabled'})
 }
 await page.setViewportSize({width:390,height:844})
 await form.getByLabel('Allow subcategories').check()
 await sharedChild.check()
 await expect(form.getByLabel('Allow subcategories')).toHaveCount(0)
 await expect(select).toHaveValue('')
 await save.click()
 await expect(select).toBeFocused()
 await select.selectOption(shared.id)
 await myChild.check()
 await expect(select).toHaveCount(0)
 await expect(form.getByLabel('Category name')).toHaveValue('Large expenses')
 await save.click()
 await expect(add).toBeVisible()
 expect((await snapshot(request)).records.categories.find(c=>c.name==='Large expenses')).toMatchObject({
  kind:'personal',owner_id:actor.id,parent_id:personal.id,allows_subcategories:false,
 })
 await add.click()
 await form.getByLabel('Category name').fill('New roof')
 await sharedChild.check()
 await select.selectOption(shared.id)
 await page.screenshot({path:info.outputPath('category-shared.png'),animations:'disabled'})
 await save.click()
 await expect(add).toBeVisible()
 expect((await snapshot(request)).records.categories.find(c=>c.name==='New roof')).toMatchObject({
  kind:'expense',owner_id:null,parent_id:shared.id,allows_subcategories:false,
 })
})

test('the only shared parent is named automatically and unavailable choices disappear',async({page,request},info)=>{
 const actor=await seed(page,request,'Morgan')
 const month='2047-09'
 const {records}=await snapshot(request)
 const parents=records.categories.filter(c=>c.kind==='expense'&&!c.parent_id&&c.allows_subcategories)
 const subscriptions=parents.find(c=>c.name==='Subscriptions')!
 for(const parent of parents)await include(request,actor.id,parent.id,month,parent.id===subscriptions.id)
 await page.evaluate(()=>localStorage.setItem('pigpen-dark-mode','true'))
 async function openForm(){
  await page.goto('/budget')
  await page.getByLabel('Budget month').fill(month)
  await page.getByRole('button',{name:'Manage categories',exact:true}).click()
  await page.getByRole('button',{name:'Add category',exact:true}).click()
 }
 await openForm()
 const form=page.getByRole('dialog',{name:'Add category',exact:true})
 const shared=form.getByRole('radio',{name:/Shared subcategory/})
 await expect(shared).toHaveAccessibleName(/Subscriptions/)
 await shared.check()
 await expect(form.getByRole('combobox')).toHaveCount(0)
 await form.getByLabel('Category name').fill('Music membership')
 await page.screenshot({path:info.outputPath('category-single-dark.png'),animations:'disabled'})
 await form.getByRole('button',{name:'Save category'}).click()
 await expect(page.getByRole('dialog',{name:'Manage categories'})).toBeVisible()
 const child=(await snapshot(request)).records.categories.find(c=>c.name==='Music membership')!
 expect(child.parent_id).toBe(subscriptions.id)
 await include(request,actor.id,subscriptions.id,month,false)
 await openForm()
 await expect(form).toBeVisible()
 await expect(shared).toHaveCount(0)
 await form.getByLabel('Category name').fill('Music membership')
 await form.getByRole('button',{name:'Add Music membership under Subscriptions'}).click()
 await expect(page.getByRole('dialog',{name:'Manage categories'})).toContainText('Music membership')
 expect((await snapshot(request)).records['category-months'].find(m=>m.month===month)?.category_ids).toEqual(expect.arrayContaining([subscriptions.id,child.id]))
})
