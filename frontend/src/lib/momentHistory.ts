import {animationFor,artwork,currentOverage,detectMoments,monthClose,priority,type Moment,type MomentKind} from './moments'
import type {Records} from '../api/models'
import {momentCopy} from './momentCopy'

const palette=['sage','rose','gold','aqua','lavender','clay'] as const
type Tone=typeof palette[number]

export interface History {
  month: string
  seen: string[]
  active?: Moment
  others?: Moment[]
  selected?: string
  tones?: Record<string,Tone>
  visited?: boolean
  rotations?: Partial<Record<MomentKind,number>>
}

const limit=3

export function forMonth(saved:History|undefined,month:string):History {
  if(saved?.month!==month||!Array.isArray(saved.seen))return {month,seen:[],rotations:saved?.rotations}
  // Cap older five-card histories before the first sync, keeping a choice
  // that was in the fourth or fifth slot.
  if(!saved.others||saved.others.length<limit)return saved
  const others=saved.others.slice(0,limit-1)
  const chosen=saved.others.find(event=>event.key===saved.selected)
  if(chosen&&!others.includes(chosen))others[others.length-1]=chosen
  return {...saved,others}
}

// The old X removed the active object but kept its event key. Rebuild only
// the latest key, without replaying earlier entries or advancing the rotation.
function legacyCard(history:History,records:Records,user:string,now:number):Moment|undefined {
  const {month,seen}=history
  const key=seen.at(-1)
  if(!key)return
  const [period,scene,id,detail]=key.split('/')
  if(period!==month)return
  const base={key,month,at:now}
  switch(scene){
    case 'portrait-bill':
    case 'cash-bath':
    case 'cash-hoof-alternating':
      // These milestone keys did not include the triggering income ID.
      return detectMoments({...records,income:[]},records,now).find(e=>e.key===key)
    case 'bill-rain':
    case 'cash-hoof-dance': {
      const variant=seen.filter(k=>k.startsWith(month+'/'+scene+'/')).length-1
      return {...base,scene,subject:id,variant,animation:artwork[scene][variant%2]}
    }
    case 'giant-coin':
    case 'bill-surf':
    case 'empty-satchel':
    case 'thinking-chart':
      if(id)return {...base,scene,subject:id==='all'?undefined:id}
      return
    case 'slot-dance':
    case 'coin-mountain':
      return {...base,scene}
    case 'bill-airplane':
    case 'coin-flip':
      return {...base,scene,subject:id,recipient:user}
    case 'cash-register':
    case 'coin-pile-dizzy': {
      const purchase=records.purchases.find(p=>!p.deleted&&p.transaction_date.startsWith(month)&&
        (scene==='cash-register'?p.bill_id===id&&p.bill_due===detail:p.request_id===id))
      if(purchase)return {...base,scene,subject:purchase.id}
      return
    }
  }
}

const rank=(a:Moment,b:Moment)=>priority(b)-priority(a)||b.at-a.at

// Keep the original lead field so existing installations retain their card,
// wording and one-shot animation state. Selection is independent of ordering.
export function momentsIn(history:History):Moment[] {
  return history.active?[history.active,...(history.others??[])]:[]
}

// Colors belong to event keys, independent of their position or animation.
// Reserve the previous colors first, including the one being replaced.
export function withCardTones(history:History):History {
  const cards=momentsIn(history)
  const saved=history.tones??{}
  const used=Object.values(saved)
  if(cards.length===used.length&&cards.every(({key})=>saved[key]))return history
  const available=palette.filter(tone=>!used.includes(tone))
  const tones:Record<string,Tone>={}
  for(const {key} of cards){
    tones[key]=saved[key]??available.splice(Math.floor(Math.random()*available.length),1)[0]!
  }
  return {...history,tones}
}

function collect(history:History,candidates:Iterable<Moment>,records:Records,user:string,now:number):History {
  const previous=momentsIn(history)
  const cards:Moment[]=[]
  const valid=(e:Moment)=>e.month===history.month&&(!e.recipient||e.recipient===user)&&momentCopy(e,records,now)
  const selected=previous.find(e=>e.key===history.selected&&valid(e))
  // Reserve a place for the user's choice, even if a full batch arrives.
  const used=new Set<MomentKind>()
  const scenes=new Set<ReturnType<typeof animationFor>>()
  function reserve(event:Moment){
    used.add(event.scene)
    scenes.add(animationFor(event))
  }
  if(selected)reserve(selected)
  for(const event of candidates){
    if(event===selected)cards.push(event)
    else if(Object.hasOwn(artwork,event.scene)&&!used.has(event.scene)&&!scenes.has(animationFor(event))&&valid(event)){
      cards.push(event)
      reserve(event)
    }
    if(scenes.size===limit)break
  }
  if(selected&&!cards.includes(selected))cards.push(selected)
  if(history.selected===selected?.key&&cards.length===previous.length&&cards.every((c,i)=>c===previous[i]))return withCardTones(history)
  const [active,...others]=cards
  return withCardTones({...history,active,others,selected:selected?.key})
}

export function visitHome(history:History,records:Records,user:string,now:number):History {
  const initialized=history.visited&&history.rotations
  let current=initialized?history:{...history,visited:true,rotations:history.rotations??{}}
  const wrap=monthClose(records,history.month,now)
  const overage=currentOverage(records,history.month,now)
  // Keep the first-visit wrap-up's normal animation and message rotation.
  if(!initialized&&!current.active&&!overage&&wrap&&!history.seen.length)
    current=updateHistory(current,[wrap],records,user,now)

  function* candidates(){
    yield* momentsIn(current)
    if(overage)yield overage
    if(!initialized&&history.visited&&!history.active&&history.seen.length){
      const legacy=legacyCard(history,records,user,now)
      if(legacy)yield legacy
    }
    // Only fill vacant slots. Keep the plan intact because a correction
    // or increase cannot be inferred from a single confirmed snapshot.
    const baseline={...records,income:[],purchases:[],savings:[],'wishlist-items':[],
      'approval-requests':[],'approval-votes':[],'recurring-bills':[]}
    yield* detectMoments(baseline,records,now).sort(rank)
    if(wrap){
      const variant=Math.max(0,(current.rotations?.['gold-dance']??1)-1)
      yield {...wrap,variant,animation:artwork['gold-dance'][variant%artwork['gold-dance'].length]}
    }
  }
  return collect(current,candidates(),records,user,now)
}

export function updateHistory(history:History,events:Moment[],records:Records,user:string,now:number):History {
  const seen=new Set(history.seen)
  const eligible=events.filter(e=>e.month===history.month&&(!e.recipient||e.recipient===user)&&
    !seen.has(e.key)).sort(rank)
  const fresh=eligible.map(event=>{
    seen.add(event.key)
    const variant=history.rotations?.[event.scene] ??
      history.seen.filter(key=>key.startsWith(event.month+'/'+event.scene+'/')).length
    const choices=artwork[event.scene]
    return {...event,variant,animation:choices[variant%choices.length]}
  })
  const next=collect(history,[...fresh,...momentsIn(history)],records,user,now)
  if(!fresh.length)return next
  const rotations={...history.rotations}
  const cards=momentsIn(next)
  for(const event of fresh)if(cards.includes(event))rotations[event.scene]=event.variant+1
  return {...next,rotations,seen:[...seen]}
}
