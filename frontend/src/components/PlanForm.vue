<script setup lang="ts">
import { coinSparksOnSuccess } from '../lib/coinSparks'
import AppLoading from './AppLoading.vue'
import { monthCategories,OTHER_CATEGORY_ID } from '../lib/categoryMonths'
import { ref,computed } from 'vue'
import type { Wish,Request } from '../api/models'
import { rows,mutate,state } from '../state/household'
import { inputMoney,parseMoney,today } from '../lib/money'
import { useSubmission } from '../lib/submission'
import AppDialog from './AppDialog.vue'
const props=defineProps<{kind:'wish'|'request';wish?:Wish;request?:Request;prefill?:Wish}>(),emit=defineEmits<{close:[];created:[]}>()
const initialAmount=props.wish?.price_minor??props.request?.amount_minor??props.prefill?.price_minor
const name=ref(props.wish?.name??props.request?.item??props.prefill?.name??''),amount=ref(initialAmount===undefined?'':inputMoney(initialAmount)),description=ref(props.wish?.description??props.request?.description??props.prefill?.description??''),url=ref(props.wish?.url??props.request?.url??props.prefill?.url??''),category=ref(props.request?.category_id??''),status=ref(props.wish?.status??'active')
const categories=computed(()=>{const options=monthCategories(state.records,today().slice(0,7)).filter(x=>x.kind!=='savings'&&x.id!==OTHER_CATEGORY_ID);const existing=rows('categories').find(x=>x.id===props.request?.category_id);if(existing&&!options.some(x=>x.id===existing.id))options.push(existing);return options})
const {saving,error,retryId,run}=useSubmission()
async function save(event:SubmitEvent){
 const celebrate=props.kind==='request'&&!props.request ? coinSparksOnSuccess(event) : undefined
 await run(()=>{
 if(props.kind==='wish'){const data={name:name.value,price_minor:parseMoney(amount.value),description:description.value,url:url.value||null};return props.wish?mutate('wishlist.update',{...data,status:status.value,expected_revision:props.wish.revision},props.wish.id):mutate('wishlist.create',data)}
 const data={item:name.value,amount_minor:parseMoney(amount.value,false),description:description.value,url:url.value||null,category_id:category.value||null}
 return props.request?mutate('request.update',{...data,expected_revision:props.request.revision},props.request.id):mutate('request.create',data)
},result=>{
  celebrate?.(result)
  if(result&&!props.request&&!props.wish)emit('created')
  emit('close')
 })
}
</script>
<template><AppDialog :title="kind==='wish'?(wish?'Edit wish':'Add wish'):(request?'Edit request':'Request approval')" @close="emit('close')"><AppLoading v-if="saving" compact /><form @submit.prevent="save"><div v-if="error" class="notice error" role="alert">{{error}}</div><fieldset :disabled="saving||!!retryId"><label>{{kind==='wish'?'Wish name':'Proposed purchase'}}<input v-model="name" required maxlength="200" /></label><label>{{kind==='wish'?'Price ($)':'Estimated amount ($)'}}<input v-model="amount" inputmode="decimal" placeholder="0.00" required /></label><label>Description<textarea v-model="description" maxlength="4000" /></label><label>Link <span class="form-help">Optional</span><input v-model="url" type="url" placeholder="https://" /></label><label v-if="kind==='request'">Proposed category<select v-model="category"><option value="">Decide when purchased</option><option v-for="c in categories" :key="c.id" :value="c.id">{{c.name}}</option></select></label><label v-if="wish&&kind==='wish'">Wish status<select v-model="status"><option value="active">Active</option><option value="purchased">Purchased</option><option value="archived">Archived</option></select></label></fieldset><p class="text-small">{{kind==='wish'?'Saving a wish does not record spending.':'Every other active profile must approve. Approval does not reserve or spend money.'}}</p><button class="button primary" :disabled="saving">{{saving?'Saving…':retryId?'Retry saved submission':kind==='wish'?'Save wish':request?'Save revised request':'Submit request'}}</button></form></AppDialog></template>
