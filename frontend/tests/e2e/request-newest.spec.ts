import { test,expect } from '@playwright/test'
import { seed,command } from './helpers'
import type { Household,Request,Wish,User,Snapshot } from '../../src/api/models'

test('new wishes lead the shared order and recent approvals raise older requests',async({page,request})=>{
 const owner=await seed(page,request,'Newest owner')
 const reviewer=await command(request,'user.create',{name:'Newest reviewer'}) as User
 const first=await command(request,'wishlist.create',{name:'First wish',price_minor:100},owner.id) as Wish
 const second=await command(request,'wishlist.create',{name:'Second wish',price_minor:100},owner.id) as Wish
 const snapshot=await (await request.get('/api/v1/sync/snapshot')).json() as Snapshot
 const household=snapshot.records.household[0] as Household
 await command(request,'wishlist.reorder',{expected_revision:household.revision,item_ids:[first.id,second.id]},owner.id,household.id)
 const third=await command(request,'wishlist.create',{name:'Third wish',price_minor:100},owner.id) as Wish
 await page.goto('/requests')
 await expect(page.locator('.wish-card h2')).toHaveText([third.name,first.name,second.name])
 const older=await command(request,'request.create',{item:'Older request',amount_minor:100},owner.id) as Request
 const newer=await command(request,'request.create',{item:'Newer request',amount_minor:100},owner.id) as Request
 await page.getByRole('button',{name:'Approvals',exact:true}).click()
 await page.reload()
 await expect(page.locator('.request-card h2')).toHaveText([newer.item,older.item])
 await command(request,'vote.set',{request_id:older.id,request_revision:older.revision,approved:true},reviewer.id)
 await page.reload()
 await expect(page.locator('.request-card h2')).toHaveText([older.item,newer.item])
})
