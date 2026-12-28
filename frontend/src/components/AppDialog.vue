<script setup lang="ts">
import { ref,onMounted,useId } from 'vue'
import AppIcon from './AppIcon.vue'
defineProps<{ title:string; headerTitle?:string; centered?:boolean; preventSelection?:boolean; small?:boolean; budgetEditor?:boolean; pinnedHeader?:boolean }>()
const emit=defineEmits<{close:[]}>()
const titleId=useId()
const dialog=ref<HTMLDialogElement>()
onMounted(()=>dialog.value?.showModal())
</script>
<template><Teleport to="body"><dialog ref="dialog" :class="{'budget-editor':budgetEditor,'dialog-centered':centered,'dialog-no-selection':preventSelection,'dialog-small':small,'dialog-pinned':pinnedHeader}" :aria-labelledby="titleId" @cancel.prevent="emit('close')" @click="e=>{if(e.target===dialog)emit('close')}">
 <div class="dialog-head" :class="{'dialog-with-actions':$slots.actions}">
  <h2 :id="titleId" :aria-label="headerTitle ? title : undefined">{{headerTitle ?? title}}</h2>
  <div v-if="$slots.actions" class="dialog-actions">
   <slot name="actions" />
   <button type="button" class="icon-button" aria-label="Close dialog" @click="emit('close')"><AppIcon name="close" /></button>
  </div>
  <button v-else type="button" class="icon-button" aria-label="Close dialog" @click="emit('close')"><AppIcon name="close" /></button>
 </div>
 <slot />
</dialog></Teleport></template>

<style scoped>
dialog.budget-editor{width:min(760px,calc(100vw - 20px));padding:20px 22px 4px;scroll-padding:70px 0 84px}
.budget-editor .dialog-head{margin-bottom:8px}
@media(max-width:600px){dialog.budget-editor{padding:12px 12px 2px}}
.dialog-small{width:min(320px,calc(100% - 32px))}
.dialog-no-selection{-webkit-user-select:none;user-select:none}
.dialog-centered{position:fixed;inset:0;margin:auto}

/* Keep the page locked across nested modals and allow long forms to scroll inside. */
:global(html:has(dialog:modal)){overflow:hidden}
dialog{overscroll-behavior:contain}
dialog::backdrop{touch-action:none}
.dialog-pinned{padding-top:0;scroll-padding-top:90px}
.dialog-pinned .dialog-head{
 position:sticky;top:0;z-index:1;background:var(--page);
 margin-bottom:0;padding-block:20px;max-height:40dvh;overflow:auto
}
.dialog-pinned .icon-button{position:sticky;top:0;flex:none;align-self:flex-start}
.dialog-pinned .dialog-with-actions{gap:4px;padding-block:8px;border-bottom:1px solid var(--line);margin-bottom:14px}
.dialog-with-actions h2{font:700 13px Arial,Helvetica,sans-serif;color:var(--muted);letter-spacing:normal}
.dialog-actions{display:flex;gap:2px;flex:none}
.dialog-actions .icon-button svg{width:20px;height:20px}
</style>
