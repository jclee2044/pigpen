import type { Scene } from '../../../assets/moments/renderer.mjs'
import type { Records, Row } from '../api/models'
import { approvalLookup, occurrences, summary } from './selectors'
import { monthPlan } from './categoryMonths'

// Original event keys double as the names of their first animation. Preserve
// those keys so an upgrade can still show a card saved on this device.
export const artwork = {
  'portrait-bill': ['portrait-bill','bill-rain'],
  'bill-rain': ['bill-rain','money-magnet'],
  'cash-hoof-alternating': ['cash-hoof-alternating','cash-hoof-dance'],
  'cash-bath': ['cash-bath','gold-dance'],
  'cash-hoof-dance': ['cash-hoof-dance','money-machine'],
  'slot-dance': ['slot-dance','coin-flip'],
  'coin-mountain': ['coin-mountain','treasure-chest'],
  'thinking-chart': ['thinking-chart'],
  'empty-satchel': ['empty-satchel','thinking-chart'],
  'giant-coin': ['giant-coin'],
  'bill-surf': ['bill-surf','bill-parachute'],
  'bill-airplane': ['bill-airplane'],
  'coin-flip': ['coin-flip','cash-hoof-alternating'],
  'coin-pile-dizzy': ['coin-pile-dizzy','cash-hoof-dance'],
  'cash-register': ['cash-register','bill-shredder'],
  'gold-dance': ['gold-dance','coin-mountain'],
  'income-half': ['bill-surf','portrait-bill'],
  'savings-deposit': ['slot-dance','coin-pile-dizzy'],
  'savings-goal': ['gold-dance','treasure-chest'],
  'category-half': ['thinking-chart','coin-flip'],
  'fully-spent': ['wallet-moths','empty-satchel'],
  'breathing-room': ['bill-surf','bill-parachute'],
  'bills-complete': ['cash-hoof-alternating','bill-surf'],
  'wish-added': ['bill-airplane','coin-flip'],
  'shopping-run': ['runaway-cart'],
  'large-purchase': ['endless-receipt'],
  'big-bite': ['coin-vacuum'],
  'heavy-over': ['wrecking-coin'],
  'several-over': ['wrecking-coin'],
  'savings-surplus': ['coin-fountain'],
  'large-income': ['money-magnet','bill-rain'],
  'bills-ahead': ['money-juggle'],
  'close-pace': ['coin-treadmill'],
} as const satisfies Record<string,readonly [Scene,...Scene[]]>
export type MomentKind = keyof typeof artwork
export function animationFor(event:Moment):Scene {
  // A card restored from an older installation may point to retired artwork.
  // Keep its event, message and rotation, and use an available scene.
  const choices=artwork[event.scene]
  return choices.find(scene=>scene===event.animation) ?? choices[0]
}

export const largePurchaseMinor=25000
export const overCategories=(totals:Totals)=>totals.rows.filter(row=>
  row.kind!=='savings'&&row.allocated>0&&row.remaining<0)
export function upcomingBills(records:Records,date:string){
  return occurrences(records,date.slice(0,7)).filter(b=>!b.purchase_id&&b.due_date>=date)
}
export function purchaseRun(records:Records,month:string,at:number){
  return records.purchases.filter(p=>{
    const age=at-Date.parse(p.created_at)
    return !p.deleted&&!p.bill_id&&p.transaction_date.startsWith(month)&&age>=0&&age<=3600000
  })
}
export function nearIncome(totals:Totals){
  return totals.actualIncome>0&&totals.spent*10>=totals.actualIncome*9&&totals.spent<=totals.actualIncome
}

export function paidBillCount(records:Records,month:string) {
  const bills=occurrences(records,month)
  if(bills.length<2)return 0
  const paid=new Set(records.purchases.filter(p=>!p.deleted&&p.bill_id&&p.bill_due)
    .map(p=>[p.id,p.bill_id,p.bill_due].join('/')))
  return bills.every(b=>b.purchase_id&&paid.has([b.purchase_id,b.bill_id,b.due_date].join('/')))?bills.length:0
}
export interface Moment {
  scene: MomentKind
  key: string
  month: string
  at: number
  subject?: string
  recipient?: string
  landed?: boolean
  animation?: Scene
  variant?: number
}
export type Totals = ReturnType<typeof summary>

export function householdDate(records: Records, time: number) {
  const timeZone = records.household[0]?.timezone || 'America/New_York'
  return new Intl.DateTimeFormat('en-CA', { timeZone, year:'numeric', month:'2-digit', day:'2-digit' }).format(time)
}
export function firstHalf(date: string) {
  const days = new Date(Date.UTC(Number(date.slice(0,4)), Number(date.slice(5,7)), 0)).getUTCDate()
  return Number(date.slice(8)) * 2 <= days
}
export function previousMonth(month: string) {
  const d = new Date(month+'-01T00:00Z')
  d.setUTCMonth(d.getUTCMonth()-1)
  return d.toISOString().slice(0,7)
}
export function expensePlan(totals: Totals) {
  return totals.rows.reduce((sum,row)=>sum+(row.kind==='savings'?0:row.allocated),0)
}

// An existing overage is still relevant even when this device never saw the
// purchase that crossed the limit. Only use confirmed, funded balances.
export function currentOverage(records:Records,month:string,now:number):Moment|undefined {
  const totals=summary(records,month)
  let subject:string|undefined
  if(totals.allocated<=0||totals.remaining>=0){
    let lowest=0
    for(const row of totals.rows){
      if(row.kind==='savings'||row.allocated<=0||row.remaining>=lowest)continue
      lowest=row.remaining
      subject=row.id
    }
    if(!subject)return
  }
  return {scene:'giant-coin',subject,month,at:now,key:month+'/current-overage/'+(subject??'all')}
}

export function priorSavingsHigh(records: Records, month: string) {
  const savings = records.categories.find(c=>!c.deleted && c.kind==='savings')
  if (!savings) return 0
  const months = new Set([...records['budget-months'],...records['category-months']]
    .filter(b=>!b.deleted && b.month<month).map(b=>b.month))
  let high = 0
  for (const m of months) {
    const amount = monthPlan(records,m).allocations.find(a=>a.category_id===savings.id)?.amount_minor
    high = Math.max(high,amount??0)
  }
  return high
}

export function priority(m: Moment) {
  switch(m.scene) {
    case 'several-over': return 96
    case 'heavy-over': return 92
    case 'savings-surplus': return 57
    case 'close-pace': return 34
    case 'shopping-run': return 26
    case 'large-purchase': return 25
    case 'big-bite': return 24
    case 'giant-coin': return m.subject ? 90 : 100
    case 'fully-spent': return m.subject ? 82 : 85
    case 'empty-satchel': return 80
    case 'thinking-chart': return 70
    case 'bill-surf': return m.subject ? 60 : 65
    case 'savings-goal': return 56
    case 'cash-bath': return 55
    case 'bills-complete': return 52
    case 'category-half': return 20
    case 'coin-pile-dizzy': return 50
    case 'coin-flip': return 45
    case 'cash-hoof-alternating': return 40
    case 'gold-dance': return 0
    default: return 30
  }
}

function latest(rows: Row[]) {
  return rows.reduce((time,r)=>Math.max(time,Date.parse(r.updated_at)||0),0)
}

// Compare committed snapshots only. A first snapshot establishes the baseline.
// Keys encode the frequency rule (per month, per record or per crossing).
export function detectMoments(before: Records, after: Records, now: number): Moment[] {
  const events: Moment[] = []
  if (!before.household[0] || before.household[0].id!==after.household[0]?.id) return events
  const month=householdDate(after,now).slice(0,7)
  const current=(r:{transaction_date:string})=>r.transaction_date.startsWith(month)
  function add(scene: MomentKind, at: number, token='', subject?: string, recipient?: string) {
    if (!at || householdDate(after,at).slice(0,7)!==month) return
    events.push({scene,month,key:[month,scene,token].join('/'),subject,recipient,at:Math.min(now,at)})
  }
  const old=summary(before,month), totals=summary(after,month)
  const oldIncome=new Set(before.income.map(i=>i.id))
  const income=after.income.filter(i=>!i.deleted&&current(i)&&i.amount_minor>0)
  const fresh=income.filter(i=>!oldIncome.has(i.id)).sort((a,b)=>a.created_at.localeCompare(b.created_at))
  const earners=new Set(income.filter(i=>oldIncome.has(i.id)).map(i=>i.user_id))
  let running=totals.actualIncome-fresh.reduce((sum,i)=>sum+i.amount_minor,0)
  for (const entry of fresh) {
    const at=Date.parse(entry.created_at)
    const next=running+entry.amount_minor
    if (totals.expected>0 && running<totals.expected && next>=totals.expected)
      add('cash-bath',at,'',entry.id)
    else if (totals.expected>0&&entry.amount_minor*3>=totals.expected&&running>0&&earners.has(entry.user_id))
      add('large-income',at,entry.id,entry.id)
    else if (!running) add('portrait-bill',at,'',entry.id)
    else if (earners.size===1&&!earners.has(entry.user_id)) add('cash-hoof-alternating',at,'',entry.id)
    else if (running*2<totals.expected&&next*2>=totals.expected) add('income-half',at,'',entry.id)
    else if (totals.expected>0&&running>=totals.expected) add('cash-hoof-dance',at,entry.id,entry.id)
    else add('bill-rain',at,entry.id,entry.id)
    running=next
    earners.add(entry.user_id)
  }

  const budget=totals.budget
  const planChanged=budget && (budget.id!==old.budget?.id||budget.revision!==old.budget?.revision)
  const savings=totals.rows.find(c=>c.kind==='savings')?.allocated??0
  const prior=old.rows.find(c=>c.kind==='savings')?.allocated??0
  if (planChanged && savings>prior) {
    const high=priorSavingsHigh(after,month)
    add(high>0&&savings>Math.max(high,prior)?'coin-mountain':'slot-dance',
      Date.parse(budget.updated_at),budget.id+'/'+budget.revision)
  }

  const existingSavings=new Set(before.savings.map(s=>s.id))
  const contributions=after.savings.filter(s=>!existingSavings.has(s.id)&&current(s)&&!s.deleted&&s.kind==='contribution'&&s.amount_minor>0)
  for(const entry of contributions) {
    add('savings-deposit',Date.parse(entry.created_at),entry.id,entry.id)
  }
  if(contributions.length&&savings>0&&old.netSavings<savings&&totals.netSavings>=savings)
    add('savings-goal',latest(contributions))
  if(contributions.length&&savings>0&&old.netSavings<=savings&&totals.netSavings>savings)
    add('savings-surplus',latest(contributions))

  const billIds=new Set(before['recurring-bills'].map(b=>b.id))
  const addedBills=after['recurring-bills'].filter(b=>b.active&&!b.deleted&&!billIds.has(b.id))
  if(addedBills.length){
    const due=upcomingBills(after,householdDate(after,now))
    for(const b of addedBills)if(due.length>=2&&due.some(d=>d.bill_id===b.id))
      add('bills-ahead',Date.parse(b.created_at),b.id,b.id)
  }

  const wishes=new Set(before['wishlist-items'].map(w=>w.id))
  for(const w of after['wishlist-items']) {
    if(!wishes.has(w.id)&&!w.deleted&&w.status==='active')
      add('wish-added',Date.parse(w.created_at),w.id,w.id,w.owner_id)
  }

  const oldPurchases=new Map(before.purchases.map(p=>[p.id,p]))
  const changed=after.purchases.filter(p=>{
    const prev=oldPurchases.get(p.id)
    return prev?.revision!==p.revision && (current(p)||(prev&&current(prev)))
  })
  for (const p of changed) {
    if(p.deleted||!current(p))continue
    const prev=oldPurchases.get(p.id)
    if(p.bill_id && p.bill_due && !prev?.bill_id)
      add('cash-register',Date.parse(p.updated_at),p.bill_id+'/'+p.bill_due,p.id)
    if(p.request_id && !prev?.request_id)
      add('coin-pile-dizzy',Date.parse(p.created_at),p.request_id,p.id)
  }

  const purchases=changed.filter(p=>!oldPurchases.has(p.id)&&current(p)&&!p.deleted&&!p.bill_id&&!p.request_id)
  if(purchases.length){
    const last=purchases.reduce((a,b)=>a.created_at>b.created_at?a:b)
    const time=Date.parse(last.created_at)
    const run=purchaseRun(after,month,time)
    if(run.length>=3)add('shopping-run',time,last.id,last.id)
    if(!nearIncome(old)&&nearIncome(totals))add('close-pace',time,last.id)
    for(const p of purchases)if(p.amount_minor>=largePurchaseMinor)
      add('large-purchase',Date.parse(p.created_at),p.id,p.id)
  }

  const linked=changed.filter(p=>!p.deleted&&p.bill_due?.startsWith(month)&&!oldPurchases.get(p.id)?.bill_id)
  if(linked.length&&paidBillCount(after,month)&&!paidBillCount(before,month))
    add('bills-complete',latest(linked))

  if(changed.length||planChanged) {
    const parents=new Map(after.categories.map(c=>[c.id,c.parent_id??c.id]))
    const scopes=[{id:undefined,allocated:totals.allocated,actual:totals.spent,remaining:totals.remaining},
      ...totals.rows.filter(c=>c.kind!=='savings')]
    for(const scope of scopes) {
      const prev=scope.id?old.rows.find(c=>c.id===scope.id):{...old,actual:old.spent}
      const was=prev?.remaining??0
      const {remaining,actual,allocated,id}=scope
      const affected=changed.filter(p=>{
        const prior=oldPurchases.get(p.id)
        return !id||parents.get(p.category_id)===id||(prior&&parents.get(prior.category_id)===id)
      })
      const at=latest(affected)
      if(was<0&&remaining>=0&&(affected.length||planChanged)) {
        const time=Math.max(at,planChanged?Date.parse(budget.updated_at):0)
        add('bill-surf',time,(id??'all')+'/'+time,id)
      }
      if(id&&prev&&was>=0&&prev.allocated>0&&was*10<=prev.allocated&&allocated>0&&remaining*10>allocated) {
        const time=Math.max(at,planChanged?Date.parse(budget.updated_at):0)
        add('breathing-room',time,id+'/'+time,id)
      }
      if(!at||allocated<=0||actual<=(prev?.actual??0))continue
      if(was>=0&&remaining<0){
        add('giant-coin',at,(id??'all')+'/'+at,id)
        if(id&&overCategories(totals).length>=2)add('several-over',at,id+'/'+at,id)
        if(id&&-remaining*4>=allocated)add('heavy-over',at,id+'/'+at,id)
      }
      else if(was>0&&remaining===0) add('fully-spent',at,(id??'all')+'/'+at,id)
      else if(id&&remaining>0&&remaining*10<=allocated&&was*10>allocated)
        add('empty-satchel',at,id,id)
      else if(id&&remaining*10>allocated&&actual*4>=allocated*3&&(prev?.actual??0)*4<allocated*3
        &&firstHalf(householdDate(after,at))) add('thinking-chart',at,id,id)
      else if(id&&actual*2>=allocated&&actual*4<allocated*3&&(prev?.actual??0)*2<allocated)
        add('category-half',at,id,id)
      if(id&&prev&&prev.actual>0&&prev.allocated===allocated&&was>0&&remaining*10>allocated&&remaining*2<=was){
        const bite=affected.find(p=>!oldPurchases.has(p.id)&&!p.deleted&&!p.bill_id&&!p.request_id&&p.amount_minor*2>=was)
        if(bite)add('big-bite',at,id+'/'+bite.id,id)
      }
    }
  }

  const requests=new Map(before['approval-requests'].map(r=>[r.id,r]))
  const previous=approvalLookup(before), approvals=approvalLookup(after)
  for(const req of after['approval-requests']) {
    if(req.deleted||req.status!=='open')continue
    const prev=requests.get(req.id)
    if(approvals.approved(req)) {
      if(prev&&prev.revision===req.revision&&previous.approved(prev))continue
      const at=latest(after['approval-votes'].filter(v=>!v.deleted&&v.approved&&v.request_id===req.id&&v.request_revision===req.revision))
      add('coin-flip',at,req.id+'/'+req.revision,req.id,req.requester_id)
    } else if(!prev) add('bill-airplane',Date.parse(req.created_at),req.id,req.id,req.requester_id)
  }
  return events
}

export function monthClose(records:Records,month:string,now:number):Moment|undefined {
  const last=previousMonth(month)
  const totals=summary(records,last)
  if(totals.spent>0&&totals.spent<expensePlan(totals))
    return {scene:'gold-dance',month,at:now,key:month+'/gold-dance',subject:last}
}
