<script setup lang="ts">
import WishOrderList from '../components/WishOrderList.vue'
import {orderWishes,mergeWishOrder} from '../lib/wishlistOrder'
import SwipeWish from '../components/SwipeWish.vue'
import AppLoading from '../components/AppLoading.vue'
import { useSubmission } from '../lib/submission'
import AppIcon from '../components/AppIcon.vue'
import PurchaseEmptyState from '../components/PurchaseEmptyState.vue'
import { computed,ref,watch } from 'vue'
import { useRoute } from 'vue-router'
import { rows,state,activeUser,household,mutate } from '../state/household'
import type { Wish } from '../api/models'
import { money } from '../lib/money'
import PlanForm from '../components/PlanForm.vue'
import PurchaseForm from '../components/PurchaseForm.vue'
import AppDialog from '../components/AppDialog.vue'
import PigAvatar from '../components/PigAvatar.vue'
import CommentThread from '../components/CommentThread.vue'
const emit=defineEmits<{ requested:[] }>()
const openId=ref(''),deleting=ref<Wish>()
const {saving,error,retryId,run}=useSubmission()
function requestDelete(wish:Wish){if(saving.value||retryId.value)return;error.value='';selected.value='';deleting.value=wish}
async function deleteWish(){
 const wish=deleting.value
 if(!wish)return
 await run(()=>mutate('wishlist.delete',{expected_revision:wish.revision},wish.id),()=>{deleting.value=undefined;openId.value=''})
}
const owner=defineModel<string>('owner',{required:true})
const status=defineModel<string>('status',{required:true})
const adding=ref(false),editing=ref<Wish>(),selected=ref(String(useRoute().query.detail??'')),prefill=ref<Wish>(),purchase=ref<Wish>()
const ordered=computed(()=>orderWishes(rows('wishlist-items'),household.value?.wishlist_order))
const wishes=computed(()=>ordered.value.filter(x=>(!owner.value||x.owner_id===owner.value)&&(!status.value||x.status===status.value)))
async function retryOrder(){await run(()=>Promise.resolve(),()=>{})}
async function reorder(ids:string[]){
 const shared=household.value
 if(!shared)return
 openId.value=''
 const item_ids=mergeWishOrder(ordered.value,ids)
 await run(()=>mutate('wishlist.reorder',{expected_revision:shared.revision,item_ids},shared.id),()=>{})
}
const detail=computed(()=>rows('wishlist-items').find(x=>x.id===selected.value))
const route=useRoute()
watch(()=>route.query.detail,id=>selected.value=String(id??''))
const user=(id:string)=>rows('users').find(x=>x.id===id)
</script>
<template>
 <div class="request-filters">
  <select v-model="owner" aria-label="Wish-list owner">
   <option value="">Everyone</option>
   <option v-for="u in rows('users')" :key="u.id" :value="u.id">{{u.name}}</option>
  </select>
  <select v-model="status" aria-label="Wish status">
   <option value="active">Active wishes</option>
   <option value="purchased">Purchased</option>
   <option value="archived">Archived</option>
   <option value="">All wishes</option>
  </select>
  <button class="button primary icon-only request-add" aria-label="Add wish" title="Add wish" :disabled="!state.online" @click="adding=true">
   <AppIcon name="plus" />
  </button>
 </div>
 <section v-if="!wishes.length" class="empty"><PurchaseEmptyState /></section>
 <div v-if="error&&!deleting" class="notice error" role="alert">{{error}}<button v-if="retryId" class="button" :disabled="saving" @click="retryOrder">Retry saved action</button></div><WishOrderList :rows="wishes" :disabled="!state.online||saving||!!retryId" @reorder="reorder"><template #default="{wish,reorderDisabled,startReorder,moveWithKeyboard}"><SwipeWish :id="wish.id" :name="wish.name" :enabled="wish.owner_id===activeUser?.id" :open="openId===wish.id" @reveal="id=>openId=id" @delete="requestDelete(wish)"><article class="card plan-card wish-card"><div class="plan-card-top"><PigAvatar :avatar="user(wish.owner_id)?.avatar" :size="38" /><small>{{user(wish.owner_id)?.name}}’s wish</small><span v-if="wish.status!=='active'" class="pill">{{wish.status}}</span></div><div class="wish-card-summary"><h2><button class="title-button wish-card-open" aria-haspopup="dialog" @click="selected=wish.id">{{wish.name}}</button></h2><strong class="plan-price">{{money(wish.price_minor)}}</strong></div><p v-if="wish.description" class="plan-description">{{wish.description}}</p></article><button type="button" class="wish-drag-handle" data-touch-interactive :disabled="reorderDisabled" :aria-label="'Reorder '+wish.name" title="Drag to reorder; use arrow keys to move" @pointerdown="startReorder($event,wish.id)" @keydown="moveWithKeyboard($event,wish.id)">⠿</button></SwipeWish></template></WishOrderList><AppDialog v-if="deleting" centered title="Delete wish?" @close="!saving&&!retryId&&(deleting=undefined)"><AppLoading v-if="saving" compact /><p>Delete “{{deleting.name}}” from the wish list?</p><div v-if="error" class="notice error" role="alert">{{error}}</div><p v-if="!state.online" class="notice">Reconnect to delete this wish.</p><div class="actions"><button class="button" :disabled="saving||!!retryId" @click="deleting=undefined">Cancel</button><button class="button danger" :disabled="!state.online||saving" @click="deleteWish">{{saving?'Deleting…':retryId?'Retry saved submission':'Delete wish'}}</button></div></AppDialog><PlanForm v-if="adding||editing" kind="wish" :wish="editing" @created="owner='';status='active'" @close="adding=false;editing=undefined" /><PlanForm v-if="prefill" kind="request" :prefill="prefill" @created="emit('requested')" @close="prefill=undefined" /><PurchaseForm v-if="purchase" :wish="purchase" @close="purchase=undefined" /><AppDialog v-if="detail" centered :title="detail.name" @close="selected='' "><strong class="plan-price">{{money(detail.price_minor)}}</strong><p v-if="detail.description" style="white-space:pre-wrap;overflow-wrap:anywhere">{{detail.description}}</p><p v-if="detail.url"><a :href="detail.url" target="_blank" rel="noopener noreferrer">Visit item link ↗</a></p><div class="actions"><button v-if="detail.owner_id===activeUser?.id" class="button" :disabled="!state.online" @click="editing=detail;selected=''">Edit wish</button><button v-if="detail.owner_id===activeUser?.id" class="button danger" @click="requestDelete(detail)">Delete wish</button><button class="button" :disabled="!state.online" @click="prefill=detail;selected=''">Ask for approval</button><button class="button" @click="purchase=detail;selected=''">Record purchase</button></div><CommentThread resource="wishlist-items" :id="detail.id" /></AppDialog></template>
