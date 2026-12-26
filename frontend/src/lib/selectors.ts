import type { Records,Request,Purchase } from '../api/models'
import type { BudgetSet } from '../api/generated'
import { monthPlan,OTHER_CATEGORY_ID } from './categoryMonths'
import { orderCategories } from './categoryOrder'
export function summary(records:Records,month:string,localBudget?:BudgetSet){
 const budget=records['budget-months'].find(x=>x.month===month&&!x.deleted)
 const plan=monthPlan(records,month)
 const allocations=new Map((localBudget?.allocations??plan.allocations).map(a=>[a.category_id,a.amount_minor]))
 const categories=orderCategories(records.categories.filter(x=>!x.deleted),records.household[0]?.category_order)
 const parents=new Map(categories.map(c=>[c.id,c.parent_id??c.id]))
 const spending=new Map<string,number>()
 let spent=0
 for(const p of records.purchases){
  if(p.deleted||!p.transaction_date.startsWith(month))continue
  const parent=parents.get(p.category_id)??p.category_id
  spending.set(parent,(spending.get(parent)??0)+p.amount_minor)
  spent+=p.amount_minor
 }
 const savings=records.savings.filter(x=>!x.deleted&&x.transaction_date.slice(0,7)===month&&x.kind!=='opening')
 const netSavings=savings.reduce((n,x)=>n+(x.kind==='withdrawal'?-x.amount_minor:x.amount_minor),0)
 const rows=categories.filter(x=>!x.parent_id).map(category=>{
  const allocated=allocations.get(category.id)??0
  const actual=category.kind==='savings'?netSavings:spending.get(category.id)??0
  return {...category,active:plan.ids.has(category.id),allocated,actual,remaining:allocated-actual}
 }).filter(x=>(x.active&&x.id!==OTHER_CATEGORY_ID)||x.allocated!==0||x.actual!==0)
 const allocated=rows.reduce((n,x)=>n+x.allocated,0)
 return {budget,rows,allocated,spent,remaining:rows.reduce((n,x)=>n+x.remaining,0),expected:localBudget?.expected_income_minor??plan.expected,
  actualIncome:records.income.filter(x=>!x.deleted&&x.transaction_date.slice(0,7)===month).reduce((n,x)=>n+x.amount_minor,0),
  savingsBalance:records.savings.filter(x=>!x.deleted&&x.transaction_date.slice(0,7)<=month).reduce((n,x)=>n+(x.kind==='withdrawal'?-x.amount_minor:x.amount_minor),0),netSavings}
}
export function approvalLookup(records:Records){
 const voters=records.users.filter(user=>user.active&&!user.deleted)
 const votes=new Map(records['approval-votes'].filter(v=>!v.deleted).map(v=>[v.request_id+'/'+v.reviewer_id,v]))
 const voteFor=(request:Request,id?:string)=>votes.get(request.id+'/'+id)
 function hasApproved(request:Request,id?:string){
  const vote=voteFor(request,id)
  return !!vote?.approved&&vote.request_revision===request.revision
 }
 function approved(request:Request){
  if(request.status==='purchased')return true
  if(request.status!=='open'||!records.users.some(x=>x.id===request.requester_id&&x.active))return false
  const reviewers=voters.filter(user=>user.id!==request.requester_id)
  return reviewers.length>0&&reviewers.every(user=>hasApproved(request,user.id))
 }
 return {voteFor,hasApproved,approved}
}
/** Show requests with the most recent creation or current approval first. */
export function recentApprovals(requests:Request[],records:Records){
 const activity=new Map<string,string>()
 const byId=new Map(requests.map(request=>[request.id,request]))
 for(const vote of records['approval-votes']){
  const request=byId.get(vote.request_id)
  if(!request||vote.deleted||!vote.approved||vote.request_revision!==request.revision)continue
  const previous=activity.get(request.id)??request.created_at
  if(vote.updated_at>previous)activity.set(request.id,vote.updated_at)
 }
 return [...requests].sort((a,b)=>(activity.get(b.id)??b.created_at).localeCompare(activity.get(a.id)??a.created_at)
  ||b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id))
}
export const newest=<T extends {id:string;created_at:string}>(items:T[])=>[...items].sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id))
export const recent=(purchases:Purchase[])=>[...purchases].sort((a,b)=>b.transaction_date.localeCompare(a.transaction_date)||b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id))
export function occurrences(records:Records,month:string){
 const year=Number(month.slice(0,4)),number=Number(month.slice(5,7)),lastDay=new Date(Date.UTC(year,number,0)).getUTCDate()
 return records['recurring-bills'].filter(b=>!b.deleted).flatMap(b=>{
  const existing=records['bill-occurrences'].find(x=>!x.deleted&&'bill_id' in x&&(x as unknown as {bill_id:string}).bill_id===b.id&&'due_date' in x&&String((x as unknown as {due_date:string}).due_date).startsWith(month)) as unknown as {due_date:string;expected_minor:number;purchase_id:string}|undefined
  const due=existing?.due_date??`${month}-${String(Math.min(lastDay,b.due_day)).padStart(2,'0')}`
  return !existing&&(!b.active||due<b.start_date)?[]:[{id:b.id+'/'+due,bill_id:b.id,name:b.name,due_date:due,expected_minor:existing?.expected_minor??b.amount_minor,purchase_id:existing?.purchase_id??null}]
 }).sort((a,b)=>a.due_date.localeCompare(b.due_date))
}
