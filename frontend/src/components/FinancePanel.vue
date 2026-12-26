<script setup lang="ts">
import AppLoading from './AppLoading.vue'
import PurchaseEmptyState from './PurchaseEmptyState.vue'
import { computed,ref } from 'vue'
import { rows,state,mutate,setError } from '../state/household'
import { shell } from '../state/shell'
import { monthPlan,monthRevision } from '../lib/categoryMonths'
import { type summary,occurrences } from '../lib/selectors'
import { money,inputMoney,parseMoney,today } from '../lib/money'
import type { Bill,Income,Occurrence } from '../api/models'
import FinanceForm from './FinanceForm.vue'
import FitMoney from './FitMoney.vue'
import AppDialog from './AppDialog.vue'
import { useSubmission } from '../lib/submission'
defineProps<{totals:ReturnType<typeof summary>}>()
const due=computed(()=>occurrences(state.records,shell.month))
const form=ref<'income'|'bill'>(),editIncome=ref<Income>(),editBill=ref<Bill>(),paying=ref<Occurrence>(),payAmount=ref(''),payDate=ref(today()),linkedPurchase=ref('')
const paymentCategory=computed(()=>rows('recurring-bills').find(b=>b.id===paying.value?.bill_id)?.category_id)
const needsCategory=computed(()=>!!paymentCategory.value&&!linkedPurchase.value&&!monthPlan(state.records,payDate.value.slice(0,7)).ids.has(paymentCategory.value))
async function addPaymentCategory(){await run(()=>mutate('category.include',{month:payDate.value.slice(0,7),included:true,expected_revision:monthRevision(state.records,payDate.value.slice(0,7))},paymentCategory.value),()=>{})}
const {saving,error,retryId,run}=useSubmission()
function open(kind:'income'|'bill',entry?:Income,bill?:Bill){editIncome.value=entry;editBill.value=bill;form.value=kind}
function pay(item:Occurrence){paying.value=item;payAmount.value=inputMoney(item.expected_minor);payDate.value=today();linkedPurchase.value='';error.value=''}
async function recordPayment(){await run(()=>mutate('bill.pay',{bill_id:paying.value!.bill_id,due_date:paying.value!.due_date,transaction_date:payDate.value,amount_minor:parseMoney(payAmount.value,false),purchase_id:linkedPurchase.value||null}),()=>{paying.value=undefined})}
async function remove(id:string,revision:number){if(!confirm('Remove this entry? Its change history will remain.'))return;try{await mutate('income.delete',{expected_revision:revision},id)}catch(e){setError(e)}}
</script>
<template>
 <div class="section-heading"><h2>Income, savings &amp; bills</h2></div>
 <div class="card finances">
 <details>
  <summary><span>Income entries</span><FitMoney :amount="totals.actualIncome" /></summary>
  <button class="button small" :disabled="!state.online" @click="open('income')">+ Record income</button><div v-for="entry in rows('income').filter(x=>x.transaction_date.startsWith(shell.month))" :key="entry.id" class="row"><div class="row-main"><strong>{{entry.description}}</strong><p>{{entry.transaction_date}} · {{rows('users').find(x=>x.id===entry.user_id)?.name}}</p></div><strong>{{money(entry.amount_minor)}}</strong><button class="button small" :disabled="!state.online" @click="open('income',entry)">Edit income</button><button class="icon-button" :disabled="!state.online" :aria-label="'Delete income '+entry.description" @click="remove(entry.id,entry.revision)">×</button></div><PurchaseEmptyState v-if="!rows('income').some(x=>x.transaction_date.startsWith(shell.month))" /></details>
 <div class="savings-balance">
  <span>Savings balance</span><FitMoney :amount="totals.savingsBalance" />
 </div>
 <details><summary><span>Monthly bills</span></summary><button class="button small" :disabled="!state.online" @click="open('bill')">+ Add monthly bill</button><PurchaseEmptyState v-if="!due.length" /><div v-for="item in due" :key="item.id" class="row"><div class="row-main"><strong>{{item.name}}</strong><p>Due {{item.due_date}}</p></div><strong>{{money(item.expected_minor)}}</strong><span v-if="item.purchase_id" class="pill">Recorded</span><button v-else class="button small" :disabled="!state.online" @click="pay(item)">Record payment</button></div><details class="section-space"><summary>Manage bill definitions</summary><PurchaseEmptyState v-if="!rows('recurring-bills').length" /><div v-for="bill in rows('recurring-bills')" :key="bill.id" class="row"><div class="row-main"><strong>{{bill.name}}</strong><p>{{bill.active?'Active':'Inactive'}} · Day {{bill.due_day}} each month</p></div><button class="button small" :disabled="!state.online" @click="open('bill',undefined,bill)">Edit bill</button></div></details></details>
 </div><FinanceForm v-if="form" :kind="form" :entry="editIncome" :bill="editBill" @close="form=undefined" /><AppDialog v-if="paying" title="Record a bill payment" @close="paying=undefined"><AppLoading v-if="saving" compact /><form @submit.prevent="recordPayment"><div v-if="error" class="notice error" role="alert">{{error}}</div><fieldset :disabled="saving||!!retryId"><p>{{paying.name}} · Due {{paying.due_date}}</p><label>Payment amount ($)<input v-model="payAmount" inputmode="decimal" required /></label><label>Payment date<input v-model="payDate" type="date" required /></label><label>Link an existing purchase<select v-model="linkedPurchase"><option value="">Create a new purchase</option><option v-for="p in rows('purchases').filter(x=>!x.bill_id&&x.category_id===rows('recurring-bills').find(b=>b.id===paying?.bill_id)?.category_id)" :key="p.id" :value="p.id">{{p.item}} · {{money(p.amount_minor)}}</option></select></label><div v-if="needsCategory" class="notice">This bill's category is not available for the payment month.<button type="button" class="button small" @click="addPaymentCategory">Add category</button></div></fieldset><button class="button primary" :disabled="saving">{{saving?'Saving…':retryId?'Retry saved submission':'Record payment'}}</button></form></AppDialog></template>

<style scoped>
.finances{padding:0 20px}
.finances>*+*{border-top:1px solid var(--line)}
.finances>details>summary,.savings-balance{display:grid;grid-template-columns:1fr minmax(0,auto) 14px;align-items:center;gap:8px;min-height:58px;font-size:14px;font-weight:700}
.finances>details>summary::-webkit-details-marker{display:none}
.finances>details>summary::after{content:'';grid-column:3;width:7px;height:7px;border-right:2px solid var(--muted);border-bottom:2px solid var(--muted);transform:rotate(45deg);justify-self:center}
.finances>details[open]>summary::after{transform:rotate(225deg)}
.finances>details[open]{padding-bottom:16px}
.fit-money{font:20px Georgia,serif;text-align:right}
@media(max-width:420px){.finances{padding:0 14px}.fit-money{font-size:18px}}
</style>
