import { computed, onMounted, onUnmounted, ref, shallowRef, toRaw, watch } from 'vue'
import { state, household } from './household'
import { shell } from './shell'
import { detectMoments, householdDate, type Moment } from '../lib/moments'
import { momentCopy } from '../lib/momentCopy'
import {forMonth,momentsIn,updateHistory,visitHome,withCardTones,type History} from '../lib/momentHistory'

const prefix='pigpen-moments-v1/'
const histories=shallowRef(new Map<string,History>())
const clock=ref(Date.now())
const scope=(home:string,user:string)=>prefix+home+'/'+user

function read(key:string,month:string):History {
  const local=histories.value.get(key)
  if(local)return forMonth(local,month)
  try{
    const saved=JSON.parse(localStorage.getItem(key)??'null')
    return forMonth(saved,month)
  }catch{ /* Storage is optional for dashboard cards. */ }
  return {month,seen:[]}
}
function save(key:string,history:History){
  histories.value=new Map(histories.value).set(key,history)
  // Only event keys, record IDs, timing, colors and rotation state. Copy and financial values live in the synced records.
  try{localStorage.setItem(key,JSON.stringify(history))}catch{ /* Keep the in-memory history. */ }
}

export function startMoments(){
  // Observe commits on every route, including catch-up from a cached launch.
  // No pending operation or optimistic budget draft is a payment.
  watch(()=>state.records,(current,prior)=>{
    const records=toRaw(current),old=toRaw(prior)
    const home=records.household[0]
    if(!home||home.id!==old.household[0]?.id)return
    const now=clock.value=Date.now(),month=householdDate(records,now).slice(0,7)
    const events=detectMoments(old,records,now)
    for(const user of records.users){
      if(!user.active||user.deleted)continue
      const key=scope(home.id,user.id)
      const history=read(key,month)
      const updated=updateHistory(history,events,records,user.id,now)
      if(updated!==history)save(key,updated)
    }
  })
  const refresh=()=>{clock.value=Date.now()}
  const changed=(event:StorageEvent)=>{
    if(event.key&&!event.key.startsWith(prefix))return
    histories.value=new Map()
    refresh()
  }
  let timer:ReturnType<typeof setInterval>
  onMounted(()=>{
    timer=setInterval(refresh,30000)
    document.addEventListener('visibilitychange',refresh)
    window.addEventListener('storage',changed)
  })
  onUnmounted(()=>{
    clearInterval(timer)
    document.removeEventListener('visibilitychange',refresh)
    window.removeEventListener('storage',changed)
  })
}

export function useMoment() {
  const day=computed(()=>householdDate(state.records,clock.value))
  const month=computed(()=>day.value.slice(0,7))
  const key=computed(()=>household.value&&state.selectedId&&shell.month===month.value?
    scope(household.value.id,state.selectedId):'')
  watch([key,()=>state.syncing,()=>state.records,day],([id,syncing])=>{
    if(!id)return
    const history=read(id,month.value)
    const selected=syncing?withCardTones(history):visitHome(history,toRaw(state.records),state.selectedId,Date.now())
    if(selected!==history)save(id,selected)
  },{immediate:true})
  const history=computed(()=>key.value?read(key.value,month.value):undefined)
  const cards=computed(()=>{
    if(!history.value)return []
    return momentsIn(history.value).flatMap(event=>{
      if(event.month!==month.value||event.recipient&&event.recipient!==state.selectedId)return []
      const copy=momentCopy(event,toRaw(state.records),clock.value)
      return copy?[{event,tone:history.value?.tones?.[event.key],...copy}]:[]
    })
  })
  const index=computed(()=>Math.max(0,cards.value.findIndex(c=>c.event.key===history.value?.selected)))
  const card=computed(()=>cards.value[index.value])
  function select(position:number){
    const event=cards.value[position]?.event
    if(!event||!history.value)return
    // Re-entering a one-shot scene should play it again. An ordinary reload
    // still restores the final frame after the coin has landed.
    const [active,...others]=momentsIn(history.value).map(e=>e===event&&e.landed?{...e,landed:false}:e)
    save(key.value,{...history.value,active,others,selected:event.key})
  }
  function land(event:Moment){
    if(!history.value||card.value?.event.key!==event.key)return
    const [active,...others]=momentsIn(history.value).map(e=>e.key===event.key?{...e,landed:true}:e)
    save(key.value,{...history.value,active,others})
  }
  return {card,cards,index,select,land}
}
