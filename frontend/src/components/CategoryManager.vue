<script setup lang="ts">
import AppIcon from './AppIcon.vue'
import { computed,ref } from 'vue'
import type { Category } from '../api/models'
import { activeUser,state } from '../state/household'
import { monthCategories,OTHER_CATEGORY_ID } from '../lib/categoryMonths'
import AppDialog from './AppDialog.vue'
import CategoryForm from './CategoryForm.vue'
import CategoryDeleteDialog from './CategoryDeleteDialog.vue'
import SwipeWish from './SwipeWish.vue'
const props=defineProps<{month:string}>()
const emit=defineEmits<{close:[]}>()
const groups=computed(()=>{
 const categories=monthCategories(state.records,props.month).filter(c=>c.id!==OTHER_CATEGORY_ID)
 return categories.filter(c=>!c.parent_id).map(parent=>({parent,items:[parent,...categories.filter(c=>c.parent_id===parent.id)]}))
})
const editing=ref<Category>(),adding=ref(false),parent=ref<Category>()
const deleting=ref<Category>(),openId=ref('')
function canEdit(category:Category){return !category.owner_id||category.owner_id===activeUser.value?.id}
function canRemove(category:Category){return canEdit(category)&&!(category.kind==='personal'&&!category.parent_id)}
</script>
<template>
 <CategoryDeleteDialog v-if="deleting" :category="deleting" :month="month" @close="deleting=undefined" @deleted="deleting=undefined" />
 <CategoryForm v-else-if="editing||adding" :month="month" :category="editing" :parent-category="parent" @close="editing=undefined;adding=false;parent=undefined" />
 <AppDialog v-else title="Manage categories" @close="emit('close')">
  <div class="category-toolbar">
   <small>{{month}}</small>
   <button class="button primary icon-only" aria-label="Add category" title="Add category" :disabled="!state.online" @click="adding=true"><AppIcon name="plus" /></button>
  </div>
  <div class="category-list"><div v-for="group in groups" :key="group.parent.id" class="category-group" :aria-label="group.parent.name">
   <SwipeWish v-for="category in group.items" :key="category.id" :id="category.id" :name="category.name+' category'" action-label="Remove" :enabled="canRemove(category)&&state.online" :open="openId===category.id" @reveal="openId=$event" @delete="deleting=category">
    <div class="category-row" :class="{'subcategory-row':category.parent_id}">
     <div class="row-main"><strong>{{category.name}}</strong></div>
     <div v-if="canEdit(category)" class="actions"><button class="button icon-only category-edit" :aria-label="'Edit name of '+category.name" :title="'Edit '+category.name" :disabled="!state.online" @click="editing=category"><AppIcon name="edit" /></button></div>
    </div>
   </SwipeWish>
   <div v-if="canEdit(group.parent)&&(group.parent.allows_subcategories||group.parent.kind==='personal')" class="category-footer"><button class="button small" :aria-label="'Add subcategory to '+group.parent.name" :disabled="!state.online" @click="parent=group.parent;adding=true">+ Add subcategory</button></div>
  </div></div>
 </AppDialog>
</template>
<style scoped>
.category-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
.category-list{display:grid;gap:12px}
.category-group{background:var(--paper);border:1px solid var(--line);border-radius:14px;padding:0 12px;min-width:0}
.category-group :deep(.wish-swipe){border-radius:0}
.category-row{background:var(--paper);display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:12px;padding:12px 0}
.subcategory-row{margin-left:16px;padding:8px 0;border-top:1px solid var(--line)}
.subcategory-row strong{font-size:14px;font-weight:400}
.row-main{min-width:0;flex:1 1 100px;overflow-wrap:anywhere}
.row-main p{margin:4px 0 0}
.actions{justify-content:flex-end}
.category-footer{padding:8px 0 12px}
.category-edit{width:35.2px;height:35.2px;min-height:35.2px;padding:8px;border-radius:8.8px}
.category-edit svg{width:14.4px;height:14.4px}
</style>
