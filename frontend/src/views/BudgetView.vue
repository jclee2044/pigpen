<script setup lang="ts">
import AppLoading from '../components/AppLoading.vue'
import { computed,ref } from 'vue'
import { activeUser,message,mutate,pullChanges,state,submittingOperations } from '../state/household'
import { shell } from '../state/shell'
import { summary } from '../lib/selectors'
import { monthPlan,monthRevision,OTHER_CATEGORY_ID } from '../lib/categoryMonths'
import { orderCategories } from '../lib/categoryOrder'
import { amountToPercent,percentToAmount } from '../lib/budgetPercent'
import { exactMoney,inputMoney,money,parseMoney } from '../lib/money'
import MonthPager from '../components/MonthPager.vue'
import { isBudgetPending } from '../lib/storage'
import AppDialog from '../components/AppDialog.vue'
import { useSubmission } from '../lib/submission'
import FinancePanel from '../components/FinancePanel.vue'
import BudgetMoneyInput from '../components/BudgetMoneyInput.vue'
import FitMoney from '../components/FitMoney.vue'
import { BUFFER, lockedTotal, percentageAmounts, split, total, validateBudget, type Slice } from '../lib/budgetAllocator'
import BudgetAllocator from '../components/BudgetAllocator.vue'
import AppIcon from '../components/AppIcon.vue'
import BudgetDonut from '../components/BudgetDonut.vue'
import BudgetTable from '../components/BudgetTable.vue'
import CategoryForm from '../components/CategoryForm.vue'
import CategoryManager from '../components/CategoryManager.vue'
import CategoryOrderList from '../components/CategoryOrderList.vue'
import SwipeWish from '../components/SwipeWish.vue'
import type { Category } from '../api/models'
import type { BudgetSet } from '../api/generated'

const pendingBudget=computed(()=>state.pending.filter(isBudgetPending).find(item=>item.operation.data.month===shell.month))
const pendingStatus=computed(()=>{
 const item=pendingBudget.value
 if(!item||submittingOperations.has(item.operation.operation_id))return ''
 return item.state==='blocked'?'Saved budget needs review. The shared budget is shown below.':'Budget saved on this device · Waiting to sync'
})
const canEdit=computed(()=>{
 const item=pendingBudget.value
 return !item||(item.operation.actor_id===activeUser.value?.id&&(item.budgetDraft||item.state==='blocked'&&state.online))
})
const confirmedTotals=computed(()=>summary(state.records,shell.month))
const totals=computed(()=>{
 const item=pendingBudget.value
 return item&&item.state!=='blocked'?summary(state.records,shell.month,item.operation.data):confirmedTotals.value
})
const editing=ref(false),expected=ref('0.00'),values=ref<Record<string,string>>({})
const managingCategories=ref(false)
const confirmingClose=ref(false),originalDraft=ref('')
const editingMonth=ref(''),previousBudgetId=ref<string>(),reviewedBudget=ref<BudgetSet>(),loadingReview=ref(false)
const reviewedAllocations=computed(()=>{
 const current=new Map(confirmedTotals.value.rows.map(row=>[row.id,row.allocated]))
 const names=new Map(state.records.categories.map(category=>[category.id,category.name]))
 return (reviewedBudget.value?.allocations??[]).filter(a=>a.amount_minor!==(current.get(a.category_id)??0))
  .map(a=>({id:a.category_id,name:names.get(a.category_id)??'Unavailable category',amount:a.amount_minor}))
})
function draftSignature(){
 return JSON.stringify([[...locks.value].sort(),Object.entries(rates.value).sort(),Number(expected.value),Object.entries(values.value).sort(([a],[b])=>a.localeCompare(b)).map(([id,value])=>[id,Number(value)])])
}
function closeEditor(){
 if(saving.value)return
 if(retryId.value||draftSignature()!==originalDraft.value)confirmingClose.value=true
 else editing.value=false
}

const locks=ref<string[]>([])
const rates=ref<Record<string,number>>({})
const lockedBuffer=ref(0)
const dragging=ref(false)
const precise=ref(false)
const allocationMode=ref<'dollars'|'percentages'>('dollars')
const incomeMinor=computed(()=>{try{return parseAmount(expected.value)}catch{return 0}})
function switchAllocationTab(event:KeyboardEvent){
 if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return
 event.preventDefault()
 allocationMode.value=event.key==='Home'?'dollars':event.key==='End'?'percentages':allocationMode.value==='dollars'?'percentages':'dollars'
 const tabs=event.currentTarget as HTMLElement
 tabs.querySelector<HTMLButtonElement>(allocationMode.value==='dollars'?'#dollar-tab':'#percentage-tab')?.focus()
}
function allocationValue(id:string){
 const amount=values.value[id]??'0.00'
 if(allocationMode.value==='dollars')return amount
 if(rates.value[id]!==undefined)return inputMoney(rates.value[id])
 try{return amountToPercent(parseAmount(amount),incomeMinor.value)}catch{return '0.00'}
}
function setAllocation(id:string,value:string){
 values.value[id]=allocationMode.value==='dollars'?value:inputMoney(percentToAmount(value,incomeMinor.value))
}
const {saving,error,retryId,run}=useSubmission()
const budgetId=ref<string>(),budgetRevision=ref(0),addingCategory=ref(false)
const categorySubmission=useSubmission()
const orderSubmission=useSubmission(),orderDraft=ref<string[]>()
const orderedRows=computed(()=>{
 const order=orderDraft.value??state.records.household[0]?.category_order??[]
 return orderCategories(totals.value.rows,order)
})
const parsed=computed(()=>{
 try {
  const amounts=Object.fromEntries(Object.entries(values.value).map(([id,n])=>[id,parseAmount(n)]))
  const income=parseAmount(expected.value)
  return {amounts,income,allocated:total(Object.values(amounts))}
 }catch{return null}
})
const reserve=computed(()=>locks.value.includes(BUFFER)?lockedBuffer.value:Math.max(0,incomeMinor.value-(parsed.value?.allocated??0)))
const imbalance=computed(()=>(parsed.value?.allocated??0)+reserve.value-incomeMinor.value)
const balanced=computed(()=>!!parsed.value&&!imbalance.value)
const slices=computed<Slice[]>(()=>{
 const rows=orderedRows.value.filter(row=>row.id in values.value).map(row=>({
  id:row.id,name:row.name.toLowerCase()==='buffer'?row.name+' (category)':row.name,
  amount:parsed.value?.amounts[row.id]??0,kind:String(row.kind),
  locked:!row.active||locks.value.includes(row.id),removed:!row.active,basisPoints:rates.value[row.id],
 }))
 const personal=rows.findIndex(r=>r.kind==='personal')
 rows.splice(personal<0?rows.length:personal,0,{
  id:BUFFER,name:'Buffer',kind:'buffer',amount:reserve.value,locked:locks.value.includes(BUFFER),removed:false,basisPoints:rates.value[BUFFER],
 })
 return rows
})
const canBalance=computed(()=>!!parsed.value&&lockedTotal(slices.value)<=incomeMinor.value&&slices.value.some(r=>!r.locked))
const canSave=computed(()=>balanced.value&&!dragging.value&&!saving.value&&!categorySubmission.saving.value)
function changeIncome(value:string){
 const previous=incomeMinor.value
 expected.value=value
 if(previous===incomeMinor.value||!Object.keys(rates.value).length)return
 const targets=percentageAmounts(incomeMinor.value,rates.value)
 for(const [id,amount] of Object.entries(targets)){
  if(id===BUFFER)lockedBuffer.value=amount
  else values.value[id]=inputMoney(amount)
 }
}
function snapshot(){
 return {values:{...values.value},expected:expected.value,locks:[...locks.value],rates:{...rates.value},buffer:lockedBuffer.value}
}
type Draft=ReturnType<typeof snapshot>
const history=ref<Draft[]>([])
let beforeInput:Draft|undefined
function remember(draft=snapshot()){
 history.value.push(draft)
 if(history.value.length>32)history.value.shift()
}
function watchField(event:FocusEvent){
 if(event.target instanceof HTMLInputElement && event.target.type==='text')beforeInput=snapshot()
}
function finishField(){
 if(beforeInput&&(Number(beforeInput.expected)!==Number(expected.value)||Object.entries(beforeInput.values).some(([id,value])=>Number(value)!==Number(values.value[id]))))remember(beforeInput)
 beforeInput=undefined
}
function undo(){
 const last=history.value.pop()
 if(!last)return
 values.value=last.values
 expected.value=last.expected
 locks.value=last.locks
 rates.value=last.rates
 lockedBuffer.value=last.buffer
}
function toggleLock(id:string){
 remember()
 if(locks.value.includes(id)){
  locks.value=locks.value.filter(key=>key!==id)
  delete rates.value[id]
 }else{
  if(id===BUFFER)lockedBuffer.value=reserve.value
  locks.value.push(id)
 }
}
function adjust(amounts:number[]|null,fixedId?:string,basisPoints?:number){
 const rows=slices.value
 if(!amounts||amounts.length!==rows.length||total(amounts)!==incomeMinor.value)return
 remember()
 const next={...values.value}
 rows.forEach((row,i)=>{
  if(row.id===BUFFER){
   if(fixedId===BUFFER||row.basisPoints!==undefined)lockedBuffer.value=amounts[i]!
  }else if(!row.locked||row.id===fixedId||row.basisPoints!==undefined)next[row.id]=inputMoney(amounts[i]!)
 })
 if(fixedId){
  if(!locks.value.includes(fixedId))locks.value.push(fixedId)
  if(basisPoints===undefined)delete rates.value[fixedId]
  else rates.value[fixedId]=basisPoints
 }
 values.value=next
 error.value=''
}
function rebalance(){adjust(split(slices.value,incomeMinor.value))}
async function reorderCategories(ids:string[]){
 orderDraft.value=ids
 const household=state.records.household[0]
 if(!household)return
 await orderSubmission.run(()=>mutate('category.reorder',{expected_revision:household.revision,category_ids:ids},household.id),()=>{orderDraft.value=undefined})
}
const deletingCategory=ref<Category>(),openCategoryId=ref(''),removeRevision=ref(0)
function askRemove(category:Category){removeRevision.value=monthRevision(state.records,shell.month);deletingCategory.value=category}
function canDeleteCategory(category:Category){
 return category.active&&category.id!==OTHER_CATEGORY_ID&&category.kind!=='personal'&&state.online&&!saving.value&&!retryId.value&&!categorySubmission.saving.value&&!categorySubmission.retryId.value&&!orderSubmission.saving.value&&!orderSubmission.retryId.value
}
function closeCategoryDeletion(){
 if(!categorySubmission.saving.value&&!categorySubmission.retryId.value)deletingCategory.value=undefined
}
async function deleteCategory(){
 const category=deletingCategory.value
 if(!category)return
 await categorySubmission.run(()=>mutate('category.include',{month:shell.month,included:false,expected_revision:removeRevision.value},category.id),()=>{
  const original=totals.value.rows.find(x=>x.id===category.id)?.allocated??0
  if(original)values.value[category.id]=inputMoney(original)
  else delete values.value[category.id]
  history.value=[]
  locks.value=locks.value.filter(id=>id!==category.id)
  delete rates.value[category.id]
  deletingCategory.value=undefined
 })
}
function categoryAdded(){
 addingCategory.value=false
 history.value=[]
 precise.value=true
 for(const row of totals.value.rows.filter(x=>x.active))if(!(row.id in values.value))values.value[row.id]='0.00'
}
function parseAmount(value:string){const [whole,fraction='']=value.split('.');return parseMoney((whole?.replace(/^0+(?=\d)/,'')||'0')+'.'+fraction.padEnd(2,'0'))}
async function edit(){
 const item=pendingBudget.value
 const month=shell.month
 error.value=''
 if(item?.state==='blocked'){
  loadingReview.value=true
  try{await pullChanges()}catch(e){error.value=message(e);return}finally{loadingReview.value=false}
  if(shell.month!==month||pendingBudget.value?.operation.operation_id!==item.operation.operation_id)return
 }
 const plan=totals.value
 const draft=item?.budgetDraft?item.operation:undefined
 openCategoryId.value=''
 allocationMode.value='dollars'
 precise.value=false
 history.value=[]
 beforeInput=undefined
 dragging.value=false
 editingMonth.value=month
 previousBudgetId.value=item?.operation.operation_id
 reviewedBudget.value=item?.state==='blocked'?item.operation.data:undefined
 budgetId.value=draft?.entity_id??plan.budget?.id
 budgetRevision.value=draft?.data.expected_revision??plan.budget?.revision??0
 retryId.value=''
 const savedCategories=new Set(state.records.allocations.filter(a=>!a.deleted&&a.budget_month_id===plan.budget?.id).map(a=>a.category_id))
 values.value=Object.fromEntries(plan.rows.filter(row=>row.active||row.allocated||savedCategories.has(row.id)).map(row=>[row.id,inputMoney(row.allocated)]))
 const source=monthPlan(state.records,month)
 locks.value=(draft?.data.budget_locks??source.locks).filter(id=>id===BUFFER||id in values.value)
 rates.value=Object.fromEntries((draft?.data.percentage_locks??source.percentages)
  .filter(p=>locks.value.includes(p.category_id)&&(p.category_id===BUFFER||source.ids.has(p.category_id)))
  .map(p=>[p.category_id,p.basis_points]))
 lockedBuffer.value=Math.max(0,plan.expected-plan.allocated)
 // A removed category may have freed money in an inherited month.
 const bufferRate=rates.value[BUFFER]
 if(bufferRate!==undefined && Math.abs(lockedBuffer.value-plan.expected*bufferRate/10000)>=1)
  lockedBuffer.value=percentageAmounts(plan.expected,rates.value)[BUFFER]!
 expected.value=inputMoney(plan.expected)
 confirmingClose.value=false
 originalDraft.value=draftSignature()
 editing.value=true
}
async function save(){
 if(!canSave.value||!parsed.value)return
 validateBudget(parsed.value.income,Object.values(parsed.value.amounts))
 await run(()=>mutate('budget.set',{
  budget_locks:[...locks.value],
  percentage_locks:Object.entries(rates.value).map(([category_id,basis_points])=>({category_id,basis_points})),
  month:editingMonth.value,
  expected_revision:budgetRevision.value,
  expected_income_minor:parseAmount(expected.value),
  allocations:Object.entries(values.value).map(([category_id,value])=>({category_id,amount_minor:parseAmount(value)})),
 },budgetId.value,previousBudgetId.value),()=>{editing.value=false})
}

function changeMonth(event:Event) {
 const input=event.target as HTMLInputElement
 if(input.validity.valid && /^\d{4}-(0[1-9]|1[0-2])$/.test(input.value) && input.value >= '0001-01') shell.month=input.value
 else input.value=shell.month
}
</script>

<template>
<div class="budget-page">
 <div class="page-heading">
  <h1>Budget</h1>
  <button v-if="pendingBudget?.state==='blocked'" class="button primary" :disabled="!canEdit||loadingReview" @click="edit">Review saved budget</button>
  <button v-else class="button primary icon-only" type="button" aria-label="Edit" title="Edit budget" :disabled="!canEdit||loadingReview" @click="edit"><AppIcon name="edit" /></button>
 </div>
 <p v-if="pendingStatus" class="notice" role="status">{{pendingStatus}}</p>
 <div v-if="error&&!editing" role="alert" class="notice error">{{error}}</div>
 <section class="card budget-overview" aria-label="Monthly budget">
  <MonthPager v-model:month="shell.month" max-month="9999-12">
  <template #navigation="{ move, sliding }">
  <div class="budget-month">
   <button class="icon-button" aria-label="Previous month" :disabled="sliding || shell.month==='0001-01'" @click="move(-1)">‹</button>
   <input type="month" aria-label="Budget month" min="0001-01" max="9999-12" :value="shell.month" @change="changeMonth" />
   <button class="icon-button" aria-label="Next month" :disabled="sliding || shell.month==='9999-12'" @click="move(1)">›</button>
  </div>
  </template>
  <BudgetDonut :rows="orderedRows" :expected="totals.expected" :remaining="totals.remaining" />
  <div v-if="totals.allocated>totals.expected" class="rebalance-link"><button class="button" type="button" :disabled="!canEdit||loadingReview" @click="edit">Rebalance budget</button></div>
  <dl class="budget-metrics">
   <div><dt>Budgeted</dt><dd><FitMoney data-testid="allocated" :amount="totals.allocated" /></dd></div>
   <div><dt>Spent</dt><dd><FitMoney data-testid="spent" :amount="totals.spent" /></dd></div>
   <div><dt>Remaining</dt><dd :class="{negative:totals.remaining<0}"><FitMoney data-testid="remaining" :amount="totals.remaining" /></dd></div>
  </dl>
  <div v-if="totals.netSavings || totals.expected>totals.allocated" class="budget-notes">
   <span v-if="totals.netSavings">Remaining includes {{money(totals.netSavings)}} in net savings</span>
   <span v-if="totals.expected>totals.allocated">{{money(totals.expected-totals.allocated)}} in Buffer</span>
  </div>
  </MonthPager>
 </section>
 <div class="section-heading">
  <h2>Categories</h2>
  <button class="inline-link" :disabled="!state.online" @click="managingCategories=true">Manage categories</button>
 </div>
 <BudgetTable :rows="orderedRows" />
 <FinancePanel :totals="totals" />
</div>
<AppDialog v-if="editing&&!addingCategory&&!deletingCategory" budget-editor :title="confirmingClose?'Close without saving?':'Edit budget'" @close="confirmingClose?confirmingClose=false:closeEditor()"><AppLoading v-if="saving" compact /><div v-if="confirmingClose"><p>Your budget has unsaved changes.</p><div v-if="error" role="alert" class="notice error">{{error}}</div><div class="actions"><button type="button" class="button" :disabled="saving" @click="confirmingClose=false">Keep editing</button><button type="button" class="button danger" :disabled="saving" @click="editing=false">Close without saving</button><button type="button" class="button primary" :disabled="!canSave" @click="save">{{saving?'Saving…':'Save budget'}}</button></div></div><form v-else class="editor-form" @submit.prevent="save" @focusin="watchField" @focusout="finishField"><div v-if="error" role="alert" class="notice error">{{error}}</div>
<details v-if="reviewedBudget" class="notice" open>
 <summary>Saved budget amounts</summary>
 <p>The fields below show the latest shared budget. Enter any saved amounts you still want to apply.</p>
 <ul>
  <li>Expected income {{money(reviewedBudget.expected_income_minor??0)}}</li>
  <li v-for="allocation in reviewedAllocations" :key="allocation.id">{{allocation.name}} {{money(allocation.amount)}}</li>
 </ul>
</details>
<fieldset class="budget-fields" :disabled="saving||!!retryId||categorySubmission.saving.value"><div class="income-line">
  <label>Expected income ($)<BudgetMoneyInput :model-value="expected" @update:model-value="changeIncome" /></label>
  <span v-if="balanced&&incomeMinor" class="balanced"><AppIcon name="check"/>100% assigned</span>
 </div>
 <p v-if="!parsed" role="alert" class="notice error">Enter valid amounts within the allowed range.</p>
 <div v-else-if="!balanced" class="notice rebalance" role="status">
  <p v-if="canBalance">{{imbalance>0?'Reduce unlocked amounts by':'Distribute'}} {{exactMoney(Math.abs(imbalance))}}{{imbalance>0?' to fit your income':' across unlocked categories'}}. Review the result before saving.</p>
  <p v-else>Update income or unlock categories to rebalance. Removed amounts are fixed until you add those categories back.</p>
  <button v-if="canBalance" type="button" class="button small" @click="rebalance">Rebalance</button>
 </div>
 <BudgetAllocator :valid="!!parsed" :rows="slices" :income="incomeMinor" :balanced="balanced" :disabled="saving||!!retryId" @adjust="adjust" @lock="toggleLock" @busy="dragging=$event"/>
 <details :open="precise" @toggle="precise=($event.currentTarget as HTMLDetailsElement).open" class="precise">
 <summary>Exact amounts &amp; category order</summary>
 <div class="allocation-tabs" role="tablist" aria-label="Allocation units" @keydown="switchAllocationTab"><button id="dollar-tab" type="button" role="tab" :aria-selected="allocationMode==='dollars'" aria-controls="allocation-panel" :tabindex="allocationMode==='dollars'?0:-1" @click="allocationMode='dollars'">Dollars ($)</button><button id="percentage-tab" type="button" role="tab" :aria-selected="allocationMode==='percentages'" aria-controls="allocation-panel" :tabindex="allocationMode==='percentages'?0:-1" @click="allocationMode='percentages'">Percentages (%)</button></div><p v-if="allocationMode==='percentages'&&!incomeMinor" id="percentage-help" class="text-small">Enter expected income above $0 to edit percentages. Dollar amounts are kept.</p><p v-if="state.online" id="category-delete-help" class="text-small">Swipe left on a shared category to remove it, or focus its row and press Left Arrow.</p><div id="allocation-panel" role="tabpanel" :aria-labelledby="allocationMode==='dollars'?'dollar-tab':'percentage-tab'"><CategoryOrderList :rows="orderedRows.filter(x=>x.id in values)" :disabled="saving||!!retryId||orderSubmission.saving.value||!!orderSubmission.retryId.value||!state.online" @preview="orderDraft=$event" @reorder="reorderCategories"><template #default="{category:c}"><SwipeWish class="allocation-swipe" action-label="Remove" :id="c.id" :name="c.name+' category'" :enabled="canDeleteCategory(c)" :open="openCategoryId===c.id" @reveal="openCategoryId=$event" @delete="askRemove(c)"><div class="allocation-row" :tabindex="canDeleteCategory(c)?0:undefined" :aria-label="c.name+' allocation'" :aria-describedby="canDeleteCategory(c)?'category-delete-help':undefined"><label :for="'allocation-'+c.id">{{c.name}}<span v-if="!c.active"> · Removed</span></label><div class="allocation-input"><BudgetMoneyInput :key="allocationMode" :disabled="!c.active||locks.includes(c.id)||(allocationMode==='percentages'&&!incomeMinor)" :id="'allocation-'+c.id" :model-value="allocationValue(c.id)" :aria-describedby="allocationMode==='percentages'&&!incomeMinor?'percentage-help':undefined" @update:model-value="setAllocation(c.id,$event)" /><span v-if="allocationMode==='percentages'" aria-hidden="true">%</span></div></div></SwipeWish></template></CategoryOrderList></div><div v-if="orderSubmission.error.value" role="alert" class="notice error">{{orderSubmission.error.value}}<button type="button" class="button small" :disabled="orderSubmission.saving.value||!state.online" @click="reorderCategories(orderDraft??[])">Retry category order</button></div></details>
 <button type="button" class="button small" :disabled="!state.online" @click="addingCategory=true">Add category</button>
 </fieldset>
 <footer class="editor-actions">
  <button type="button" class="button subtle" :disabled="!history.length||dragging||saving||!!retryId" @click="undo"><AppIcon name="undo"/>Undo</button>
  <button class="button primary" :disabled="!canSave">{{saving?'Saving…':retryId?'Retry saved submission':'Save budget'}}</button></footer></form></AppDialog>
<CategoryManager :month="shell.month" v-if="managingCategories" @close="managingCategories=false" />
<CategoryForm :month="shell.month" v-if="addingCategory" shared-only @close="categoryAdded" />
<AppDialog v-if="deletingCategory" title="Remove category?" @close="closeCategoryDeletion"><AppLoading v-if="categorySubmission.saving.value" compact /><form @submit.prevent="deleteCategory"><p>Remove {{deletingCategory.name}}? Existing allocations and spending stay in the budget history.</p><div v-if="categorySubmission.error.value" role="alert" class="notice error">{{categorySubmission.error.value}}</div><div class="actions"><button type="button" class="button" :disabled="categorySubmission.saving.value||!!categorySubmission.retryId.value" @click="closeCategoryDeletion">Cancel</button><button class="button danger" :disabled="categorySubmission.saving.value||!state.online">{{categorySubmission.saving.value?'Removing…':categorySubmission.retryId.value?'Retry removal':'Remove'}}</button></div></form></AppDialog>
</template>
<style scoped>
.rebalance-link{text-align:center;margin:0 0 16px}
.editor-form{gap:12px;min-width:0}
.income-line{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}
.income-line label{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.income-line input{width:155px;margin:0;min-height:40px;padding:8px 10px}
.balanced{display:flex;align-items:center;gap:3px;color:var(--sage-ink);font-weight:700;font-size:13px}
.balanced svg,.editor-actions svg{width:18px;height:18px}
.rebalance p{color:inherit;margin:0}
.rebalance button{margin-top:6px}
.precise summary{padding:12px 0;color:var(--rose);font-weight:700;font-size:14px;cursor:pointer}
.editor-actions{display:flex;justify-content:space-between;gap:6px;position:sticky;bottom:-4px;z-index:4;padding:12px 0 16px;background:var(--page);border-top:1px solid var(--line)}
.editor-actions .primary{min-width:136px}
@media(max-width:600px){
 .income-line label{display:grid;gap:4px}
 .income-line input{width:138px}
 .balanced{font-size:12px}
 .editor-actions{bottom:-2px;padding:10px 0 12px}
 .editor-actions .button{padding:10px 12px}
}
.budget-page{max-width:1080px;margin-inline:auto}
.page-heading{align-items:center;margin-bottom:16px}
.page-heading h1{margin:0}
.budget-overview{padding:14px 24px 20px}
.budget-month{display:flex;align-items:center;justify-content:space-between;gap:4px}
.budget-month button{font-size:32px}
.budget-month input{
 width:auto;max-width:calc(100% - 96px);min-width:0;margin:0;padding:4px;
 background:none;border:0;cursor:pointer;text-align:center;
 color:var(--ink);font:24px Georgia,serif;letter-spacing:-.025em;
}
.budget-month input::-webkit-calendar-picker-indicator{font-size:16px;opacity:.65;cursor:pointer}
.budget-month input::-webkit-date-and-time-value{min-width:0;text-align:center}
.budget-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));text-align:center;margin:0;border-top:1px solid var(--line);padding-top:18px}
.budget-metrics>div{min-width:0;padding:0 10px}
.budget-metrics>div+div{border-left:1px solid var(--line)}
.budget-metrics dt{color:var(--muted);font-size:13px}
.budget-metrics dd{margin:6px 0 0}
.budget-metrics .fit-money{font:clamp(20px,3vw,32px) Georgia,serif;letter-spacing:-.025em}
.budget-notes{display:flex;justify-content:center;gap:4px 20px;flex-wrap:wrap;margin-top:16px;font-size:13px;color:var(--muted);text-align:center}
.section-heading{margin:20px 0 0;gap:8px}
.section-heading button{min-height:44px}
@media(max-width:760px){
 .page-heading{margin-bottom:8px}
 .budget-overview{padding:10px 12px 16px}
 .budget-month input{font-size:clamp(17px,5.5vw,23px)}
 .budget-metrics{padding-top:14px}
 .budget-metrics>div{padding:0 5px}
 .budget-metrics dt,.budget-notes{font-size:12px}
 .budget-notes{margin-top:12px}
 .budget-metrics .fit-money{font-size:clamp(18px,5vw,26px)}
}
.allocation-tabs{display:flex;gap:4px;padding:4px;border-radius:12px;background:var(--paper);border:1px solid var(--line);margin-bottom:8px}.allocation-tabs button{flex:1;min-height:44px;border:0;border-radius:8px;background:transparent;color:var(--ink);font:inherit;font-weight:700;cursor:pointer}.allocation-tabs button[aria-selected=true]{background:var(--blush);color:var(--ink)}.allocation-input{display:flex;align-items:center;gap:4px;min-width:0}.allocation-input input{min-width:0;width:100%}.allocation-input span{font-weight:700}.budget-fields{gap:8px}.budget-fields>label{margin-bottom:12px}.allocation-row{grid-template-columns:minmax(0,1fr) minmax(0,150px);padding:2px 0 2px 12px;border:0;gap:8px}.allocation-row label{overflow-wrap:anywhere}.allocation-row input{text-align:right}.allocation-swipe{border-radius:10px}.allocation-swipe :deep(.wish-surface){background:var(--paper)}.allocation-row:focus-visible{outline:2px solid var(--rose);outline-offset:-2px;border-radius:10px}.budget-fields>.button{justify-self:start;margin-top:12px}
@media(max-width:480px){.allocation-row{grid-template-columns:minmax(0,1fr) minmax(0,115px);gap:6px}}
</style>
