<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import {
  adjustGroup, displayShares, groupLimits, lockedTotal, setFixed, setPercentage, sliceColor, split, total,
  type Slice,
} from '../lib/budgetAllocator'
import { exactMoney, inputMoney, parseMoney } from '../lib/money'
import AppDialog from './AppDialog.vue'
import AppIcon from './AppIcon.vue'

const props = defineProps<{rows:Slice[]; income:number; balanced:boolean; valid:boolean; disabled:boolean}>()
const emit = defineEmits<{adjust:[amounts:number[], fixedId?:string, basisPoints?:number]; lock:[id:string]; busy:[active:boolean]}>()
const selecting = ref(false)
const selected = ref(new Set<string>())
const preview = shallowRef<number[]>()
const amounts = computed(()=>preview.value ?? props.rows.map(r=>r.amount))
const shares = computed(()=>displayShares(props.rows,amounts.value,props.income,props.balanced))
const locked = computed(()=>lockedTotal(props.rows))
const available = computed(()=>Math.max(0,props.income-locked.value))
const flexible = computed(()=>props.rows.filter(r=>!r.locked))
const editable = computed(()=>props.balanced && !props.disabled && available.value>0 && flexible.value.length>1)
const limits = computed(()=>groupLimits(props.rows,selected.value))
const percent = (i:number)=>(shares.value[i]??0)/100+'%'
const shortMoney = (v:number)=>exactMoney(v).replace(/\.00$/,'')
const hint = computed(()=>{
  if(!props.balanced)return 'Protect fixed amounts before rebalancing.'
  if(!props.income)return 'Enter expected income to start allocating.'
  if(!editable.value)return 'Unlock categories to move money between them.'
  if(!selecting.value)return 'Hold to select several. Tap $ or % to set a lock.'
  if(!selected.value.size)return 'Tap the categories you want to adjust together.'
  if(!limits.value.increase)return 'Leave money in an unselected, unlocked category to increase the group.'
  return 'Drag a selected slider or add the same amount to each.'
})
function done(){
  selected.value.clear()
  selecting.value=false
}
function select(row:Slice){
  if(!editable.value||row.locked)return
  selecting.value=true
  if(selected.value.has(row.id))selected.value.delete(row.id)
  else selected.value.add(row.id)
}

// A vertical scroll or a press on a slider or lock must not start a group.
let hold:{pointer:number; x:number; y:number; timer:number}|undefined
let suppressClick=false
function cancelHold(){
  if(hold)window.clearTimeout(hold.timer)
  hold=undefined
}
function beginHold(e:PointerEvent,row:Slice){
  cancelHold()
  suppressClick=false
  if(!e.isPrimary||e.button!==0||row.locked||!editable.value||
      (e.target as Element).closest('.lock,input'))return
  hold={pointer:e.pointerId,x:e.clientX,y:e.clientY,timer:window.setTimeout(()=>{
    hold=undefined
    suppressClick=true
    select(row)
  },450)}
}
function moveHold(e:PointerEvent){
  if(hold?.pointer===e.pointerId && Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>9){
    cancelHold()
    suppressClick=true
  }
}
function afterHold(e:MouseEvent){
  if(suppressClick&&e.detail){
    e.preventDefault()
    e.stopPropagation()
  }
  suppressClick=false
}
onBeforeUnmount(cancelHold)

function range(row:Slice){
  if(!selected.value.has(row.id))return {min:0,max:available.value}
  return {min:row.amount-limits.value.decrease,max:row.amount+limits.value.increase}
}
function sliderEnabled(row:Slice){
  return editable.value && (!selecting.value ||
    (selected.value.has(row.id) && range(row).max>range(row).min))
}
function fill(row:Slice,i:number){
  const {min,max}=range(row)
  return (max>min ? 100*(amounts.value[i]!-min)/(max-min) : 0)+'%'
}
function slide(e:Event,row:Slice){
  if(!sliderEnabled(row))return
  const amount=(e.target as HTMLInputElement).valueAsNumber
  preview.value=(selecting.value
    ? adjustGroup(props.rows,props.income,selected.value,amount-row.amount)
    : split(props.rows,props.income,row.id,amount))??undefined
}
function finishSlide(){
  const next=preview.value
  preview.value=undefined
  if(next?.some((value,i)=>value!==props.rows[i]!.amount))emit('adjust',next)
}
watch(preview,value=>emit('busy',!!value),{flush:'sync'})
watch(()=>props.rows,()=>{
  cancelHold()
  preview.value=undefined
  if(!editable.value)done()
  else for(const id of selected.value)if(!flexible.value.some(r=>r.id===id))selected.value.delete(id)
},{flush:'post'})

// A separate amount dialog keeps typing, cancellation, and validation outside
// the monthly draft. Applying an exact value and its lock is one undo step.
const entry=ref<{id?:string; value:string; percentage?:boolean}>()
const target=computed(()=>props.rows.find(r=>r.id===entry.value?.id))
const chosenNames=computed(()=>props.rows.filter(r=>selected.value.has(r.id)).map(r=>r.name).join(', '))
function editAmount(row:Slice){
  if(!row.removed && props.valid && !props.disabled)entry.value={id:row.id,value:inputMoney(row.amount)}
}
function editPercentage(row:Slice,index:number){
  if(!row.removed && props.income && props.valid && !props.disabled)
    entry.value={id:row.id,percentage:true,value:inputMoney(shares.value[index]!)}
}
const maximum=computed(()=>target.value
  ? props.income-locked.value+(target.value.locked?target.value.amount:0)
  : limits.value.increase)
const result=computed(()=>{
  if(!entry.value||!props.valid||props.disabled)return {}
  const input=entry.value.value.trim()
  if(!input)return {}
  if(!entry.value.id && Number(input)===0)return {error:'Enter an increase above zero.'}
  if(entry.value.percentage && target.value){
    const text=input.replace(/%$/,'').trim()
    if(!/^(?:[0-9]+(?:\.[0-9]{0,2})?|\.[0-9]{1,2})$/.test(text)||Number(text)>100)
      return {error:'Enter 0 to 100% with up to two decimal places.'}
    if(!props.income)return {error:'Enter expected income first.'}
    const rate=Math.round(Number(text)*100)
    const otherRates=total(props.rows.map(row=>row.id===target.value!.id?0:row.basisPoints??0))
    if(rate+otherRates>10000)return {error:'The other percentage locks leave '+(10000-otherRates)/100+'% available.'}
    const next=setPercentage(props.rows,props.income,target.value.id,rate)
    if(!next)return {error:'This share does not fit. Change the percentage or unlock another category.'}
    return {next,rate,value:next[props.rows.indexOf(target.value)]!}
  }
  let value:number
  try{
    value=parseMoney(input.replace(/^0+(?=\d)/,'').replace(/^\./,'0.'),!!entry.value.id)
  }catch{
    return {error:'Enter a valid dollar amount with up to two decimal places.'}
  }
  if(maximum.value<0)return {error:'Unlock another category or update expected income first.'}
  if(value>maximum.value)return {error:'The most you can '+(target.value?'set is ':'add to each is ')+exactMoney(maximum.value)+'.'}
  const next=entry.value.id
    ? setFixed(props.rows,props.income,entry.value.id,value)
    : adjustGroup(props.rows,props.income,selected.value,value)
  if(!next)return {error:'Unlock another category to cover the difference.'}
  return {next,value}
})
function apply(){
  if(!entry.value||!result.value.next)return
  const id=entry.value.id
  const {next,rate}=result.value
  entry.value=undefined
  emit('adjust',next,id,rate)
  if(id)done()
}
</script>

<template>
 <section class="allocator" aria-label="Lock &amp; split">
  <div class="distribution">
   <span>{{shortMoney(locked)}} locked</span><span>{{shortMoney(available)}} flexible</span>
   <div class="budget-bar" aria-hidden="true">
    <span v-for="(amount,i) in amounts" :key="rows[i]!.id" :style="{flex:amount,background:sliceColor(i)}"></span>
   </div>
  </div>
  <div class="tools">
   <div class="allocation-actions">
    <template v-if="selecting">
     <strong role="status">{{selected.size}} selected</strong>
     <button type="button" class="button small primary" :disabled="!limits.increase" @click="entry={value:''}">Add to each</button>
     <button type="button" class="text-action" @click="done">Done</button>
    </template>
    <template v-else>
     <strong><AppIcon name="sliders"/> Lock &amp; split</strong>
     <button type="button" class="text-action" :disabled="!editable" @click="selecting=true">Select</button>
    </template>
   </div>
   <p>{{hint}}</p>
  </div>
  <div class="parts">
   <div v-for="(row,i) in rows" :key="row.id" class="part"
        :class="{chosen:selected.has(row.id),fixed:row.locked}" :style="{'--cat':sliceColor(i)}"
        @pointerdown="beginHold($event,row)" @pointermove="moveHold" @pointerleave="cancelHold"
        @pointerup="cancelHold" @pointercancel="cancelHold" @contextmenu.prevent @click.capture="afterHold">
    <button type="button" class="category" :aria-label="'Select '+row.name" :aria-pressed="selected.has(row.id)"
            :disabled="row.locked||!editable" @click="select(row)">
     <span v-if="selecting&&!row.locked" class="choice"><AppIcon v-if="selected.has(row.id)" name="check"/></span>
     <span v-else class="dot"></span>
     <span class="name" :title="row.name">{{row.name}}<small v-if="row.removed"> · Removed</small></span>
     <small v-if="row.locked&&!row.removed" class="fixed-unit">{{row.basisPoints===undefined?'Fixed $':'Fixed %'}}</small>
    </button>
    <div class="row-controls">
     <button type="button" class="amount" :aria-label="'Set fixed amount for '+row.name+', '+exactMoney(amounts[i]!)"
             :disabled="row.removed||!valid" @click="editAmount(row)">{{shortMoney(amounts[i]!)}}</button>
     <button type="button" class="share" :aria-label="'Set fixed percentage for '+row.name+', '+percent(i)"
             :disabled="row.removed||!valid||!income" @click="editPercentage(row,i)">{{percent(i)}}</button>
     <button type="button" class="lock" :aria-pressed="row.locked" :aria-label="row.name+' · '+(row.locked?'Locked':'Unlocked')"
             :title="row.removed?'Removed category':(row.locked?'Unlock ':'Lock ')+row.name"
             :disabled="row.removed" @click="emit('lock',row.id)">
      <AppIcon :name="row.locked?'lock':'unlock'"/>
     </button>
    </div>
    <input v-if="!row.locked" class="slider" type="range" v-bind="range(row)" step="1" :aria-label="'Adjust '+row.name"
           :aria-valuetext="exactMoney(amounts[i]!)+' · '+percent(i)" :value="amounts[i]" :disabled="!sliderEnabled(row)"
           data-touch-interactive :style="{'--fill':fill(row,i)}"
           @input="slide($event,row)" @change="finishSlide" @blur="finishSlide" @pointercancel="preview=undefined"/>
   </div>
  </div>
 </section>
 <AppDialog v-if="entry" small centered :title="entry.percentage?'Set fixed percentage':entry.id?'Set fixed amount':'Add to each'" @close="entry=undefined">
  <form class="amount-form" @submit.prevent.stop="apply">
   <strong>{{target?.name??chosenNames}}</strong>
   <label>{{entry.percentage?'Fixed percentage (%)':entry.id?'Fixed amount ($)':'Increase per category ($)'}}
    <input v-model="entry.value" type="text" required inputmode="decimal" autocomplete="off" autofocus
           aria-describedby="amount-info" :aria-invalid="!!result.error" @focus="($event.target as HTMLInputElement).select()" />
   </label>
   <p id="amount-info" aria-live="polite" :class="{invalid:result.error}">
    <template v-if="result.error">{{result.error}}</template>
    <template v-else-if="entry.percentage">
     <template v-if="result.value!==undefined">{{exactMoney(result.value)}} of {{exactMoney(income)}}. </template>This share follows expected income.
    </template>
    <template v-else-if="entry.id">This amount stays locked. Other unlocked categories adjust to fit.</template>
    <template v-else-if="result.value">{{exactMoney(result.value*selected.size)}} total from the other unlocked categories.</template>
    <template v-else>Up to {{exactMoney(limits.increase)}} per category.</template>
   </p>
   <div class="actions">
    <button type="button" class="button" @click="entry=undefined">Cancel</button>
    <button type="submit" class="button primary" :disabled="!result.next">{{entry.id?'Set & lock':'Add to each'}}</button>
   </div>
  </form>
 </AppDialog>
</template>

<style scoped>
.allocator{min-width:0;font-variant-numeric:tabular-nums}
.distribution{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;font-size:13px;overflow-wrap:anywhere}
.budget-bar{display:flex;width:100%;height:12px;border-radius:8px;overflow:hidden;background:var(--track)}
.tools{position:sticky;top:-12px;z-index:3;background:var(--page);border-bottom:1px solid var(--line);padding:4px 0 10px}
.allocation-actions,.allocation-actions strong,.part button{display:flex;align-items:center;gap:6px}
.allocation-actions{min-height:46px}
.allocation-actions strong{margin-right:auto;font-size:15px}
.allocation-actions strong svg{color:var(--rose);width:18px;height:18px}
.allocation-actions .button{font-size:13px;padding:8px 12px;min-height:44px}
.text-action,.part button{background:none;border:0;padding:0;color:inherit;font:inherit;min-height:44px}
.text-action{color:var(--rose-dark);font-weight:700;font-size:14px;padding:0 6px}
.tools p,.amount-form p{margin:0;color:var(--muted);font-size:13px;line-height:1.35}
.parts{display:grid;gap:3px;padding-top:4px}
.part{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,1.4fr) minmax(85px,auto) minmax(65px,max-content) 44px;align-items:center;gap:0 15px;border-radius:12px;min-width:0;padding:5px 6px 5px 9px;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;touch-action:pan-y}
.part.chosen{background:var(--selected);box-shadow:inset 0 0 0 1px var(--rose)}
.part .category{display:grid;grid-template-columns:18px minmax(0,1fr);gap:3px 6px;align-content:center;min-width:0;font-size:14px;line-height:1.2;text-align:left}
.part .category:disabled{opacity:1;cursor:default}
.name{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.chosen .name{color:var(--rose-dark)}
.dot,.choice{justify-self:center;border-radius:50%;width:11px;height:11px;background:var(--cat)}
.choice{display:grid;place-items:center;width:18px;height:18px;border-radius:5px;background:var(--paper);border:1px solid var(--field-line)}
.chosen .choice{background:var(--rose-dark);color:var(--paper);border-color:transparent}
.choice svg{width:16px;height:16px;stroke-width:3}
.fixed-unit{white-space:nowrap;color:var(--rose-dark);grid-column:2;font-size:11px;font-weight:600;line-height:1.2}
.row-controls{display:contents}
.part .amount,.part .share{grid-column:3;justify-content:flex-end;min-width:44px;white-space:nowrap;font-size:15px;font-weight:700;color:var(--rose-dark);text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:4px;text-decoration-color:var(--field-line)}
.part .share{grid-column:4;font-size:14px}
.part .amount:hover,.part .share:hover{text-decoration-color:currentColor}
.part .amount:disabled,.part .share:disabled{text-decoration:none;color:var(--ink)}
.part .lock{grid-column:5;flex:none;width:44px;height:44px;justify-content:center;border:1px solid var(--field-line);background:var(--paper);border-radius:12px}
.lock svg{width:22px;height:22px;stroke-width:2}
.fixed .lock{background:var(--rose-dark);border-color:transparent;color:var(--paper)}
.fixed .lock svg{stroke-width:2.5}
.amount-form{gap:14px;overflow-wrap:anywhere}
.amount-form>strong{max-height:22dvh;overflow:auto}
.amount-form .actions{justify-content:flex-end;gap:8px}
.amount-form .actions button{padding-inline:12px}
.amount-form p.invalid{color:var(--error-ink)}
.part .slider{grid-column:2;grid-row:1;width:100%;min-width:0;height:44px;display:block;appearance:none;cursor:ew-resize;touch-action:pan-y;margin:0;padding:0;box-shadow:none;background:none;border:none}
.slider::-webkit-slider-runnable-track{height:8px;border-radius:10px;background:linear-gradient(to right,var(--cat) 0% var(--fill),var(--track) var(--fill) 100%)}
.slider::-moz-range-track{height:8px;border-radius:10px;background:linear-gradient(to right,var(--cat) 0% var(--fill),var(--track) var(--fill) 100%)}
.slider::-webkit-slider-thumb{appearance:none;background:var(--paper);border:3px solid var(--cat);box-shadow:0 1px 4px #55283828;border-radius:50%;width:22px;height:22px;margin-top:-7px}
.slider::-moz-range-thumb{box-sizing:border-box;background:var(--paper);border:3px solid var(--cat);border-radius:50%;width:22px;height:22px}
.part .slider:disabled{opacity:.45;cursor:default}
@media(max-width:655px){
 /* Keep the amount, percentage and lock together when a long name needs its own line. */
 .part{display:flex;flex-wrap:wrap;column-gap:6px;padding:3px 3px 3px 4px}
 .part .category{flex:1 1 max-content;max-width:100%;font-size:13px;column-gap:5px}
 .row-controls{display:flex;align-items:center;gap:7px;margin-left:auto}
 .part .amount,.part .share{font-size:13px}
 .part .share{min-width:50px}
 .part .slider{flex:0 0 100%;margin:-4px 0 -3px}
 .tools p{font-size:12px}
 .allocation-actions .button{padding-inline:9px}
}
@media(max-width:365px){
 .part{column-gap:4px;padding-inline:2px}
 .part .category{font-size:12px;column-gap:4px}
 .row-controls{gap:4px}
 .part .amount,.part .share{font-size:12px;min-width:44px}
 .allocation-actions strong{font-size:13px}
 .allocation-actions .button,.text-action{font-size:12px}
}
</style>
