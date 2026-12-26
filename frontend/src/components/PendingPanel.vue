<script setup lang="ts">
import AppLoading from './AppLoading.vue'
import { computed,ref } from 'vue'
import { state,submittingOperations,rows,retryPending,discardBlocked,refresh,setError } from '../state/household'
import { monthRevision } from '../lib/categoryMonths'
import type { Pending } from '../lib/storage'
import { mutate,activeUser } from '../state/household'
import { money } from '../lib/money'
import { shell } from '../state/shell'
const working=ref('')
const visiblePending=computed(()=>state.pending.filter(item=>!((item.operation.kind==='wishlist.reorder'||item.operation.kind==='budget.set')&&state.online&&submittingOperations.has(item.operation.operation_id))))
const pendingSummary=computed(()=>{
 const items=visiblePending.value
 const count=items.length
 const blocked=items.some(item=>item.state==='blocked')
 if(!blocked&&items.every(item=>item.operation.kind==='purchase.create')){
  return count===1?'1 purchase waiting to sync.':count+' purchases waiting to sync.'
 }
 const label=count===1?'1 change':count+' changes'
 return label+' saved on this device · '+(blocked?'Review needed':'Waiting to sync')
})
async function retry(id:string){working.value=id;try{await retryPending(id)}catch(e){setError(e)}finally{working.value=''}}
async function review(){try{await refresh();state.notice='Latest records loaded. Review the changed item, discard the rejected action, and submit a new action with your intended changes.'}catch(e){setError(e)}}
async function discard(id:string){if(!confirm('Discard this rejected action from this device? Confirmed server records will remain.'))return;try{await discardBlocked(id)}catch(e){setError(e)}}
function unavailable(item:Pending):{month:string;category_id:string}|undefined{
 const details=item.details as {month?:string;category_id?:string}|undefined
 if(item.operation.kind!=='purchase.create'||item.operation.actor_id!==activeUser.value?.id||!details||details.category_id!==item.operation.data.category_id||details.month!==item.operation.data.transaction_date.slice(0,7))return
 return {month:details.month,category_id:details.category_id}
}
async function addAndRetry(item:Pending){
 const details=unavailable(item);if(!details)return
 working.value=item.operation.operation_id
 try{await refresh();await mutate('category.include',{month:details.month,included:true,expected_revision:monthRevision(state.records,details.month)},details.category_id);await retryPending(item.operation.operation_id)}catch(e){setError(e)}finally{working.value=''}
}
function label(kind:string){return kind==='purchase.create'?'Purchase':kind==='request.create'?'Approval request':kind==='vote.set'?'Approval change':kind==='budget.set'?'Budget change':'Saved change'}
</script>
<template><section v-if="visiblePending.length" class="notice pending-panel"><AppLoading v-if="working" compact /><details :open="visiblePending.some(x=>x.state==='blocked')"><summary>{{pendingSummary}}</summary><div v-for="item in visiblePending" :key="item.operation.operation_id" class="row"><div class="row-main"><strong>{{label(item.operation.kind)}}</strong><p>{{rows('users').find(x=>x.id===item.operation.actor_id)?.name??'Household setup'}} · {{'item' in item.operation.data?item.operation.data.item:'name' in item.operation.data?item.operation.data.name:item.operation.kind==='budget.set'?item.operation.data.month:''}} <template v-if="'amount_minor' in item.operation.data&&typeof item.operation.data.amount_minor==='number'"> · {{money(item.operation.data.amount_minor)}}</template></p><p>{{item.error??'Not yet confirmed by the household server.'}}</p><small>{{item.state==='blocked'?'This action was rejected; review the latest records before submitting a replacement.':'The original actor, date and submission are preserved.'}}</small></div><div class="actions"><template v-if="item.state==='blocked'"><button v-if="unavailable(item)" class="button small" :disabled="!!working||!state.online" @click="addAndRetry(item)">Add category and retry purchase</button><button v-if="item.operation.kind!=='budget.set'" class="button small" @click="review">Load latest records</button><RouterLink v-else class="button small" to="/budget" @click="shell.month=item.operation.data.month">Open budget</RouterLink><button class="button small" @click="discard(item.operation.operation_id)">Discard rejected action</button></template><button v-else class="button small" :disabled="working===item.operation.operation_id||item.operation.kind==='budget.set'&&!state.online" @click="retry(item.operation.operation_id)">Retry saved action</button></div></div></details></section></template>
