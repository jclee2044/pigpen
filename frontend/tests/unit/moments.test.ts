import {describe,expect,it} from 'vitest'
import {pennysworthMoments} from '../../../assets/moments/renderer.mjs'
import {emptyRecords,type Household,type User,type Purchase,type Request} from '../../src/api/models'
import {detectMoments,monthClose,artwork,animationFor,householdDate,previousMonth} from '../../src/lib/moments'
import {momentCopy} from '../../src/lib/momentCopy'
import {forMonth,momentsIn,updateHistory,visitHome} from '../../src/lib/momentHistory'

const month='2026-03',day=month+'-12',stamp=day+'T15:00:00Z',now=Date.parse(stamp)
const row={household_id:'h',revision:1,deleted:false,created_at:stamp,updated_at:stamp}
function fixture(){
  const r=emptyRecords()
  r.household=[{...row,id:'h',timezone:'America/New_York'} as Household]
  r.users=['A','B','C'].map(id=>({...row,id,name:id,active:true}) as User)
  r.categories=['food','gas','savings','coffee'].map(id=>({...row,id,name:id,owner_id:null,
    active:true,kind:id==='savings'?'savings':'expense',parent_id:id==='coffee'?'food':null}))
  r['budget-months']=[{...row,id:'b',month,expected_income_minor:40000}]
  r.allocations=['food','gas','savings'].map((category_id,i)=>({...row,id:String(i),category_id,budget_month_id:'b',amount_minor:10000}))
  return r
}
const buy=(amount_minor:number,id='p')=>({...row,id,transaction_date:day,item:'Lunch',amount_minor,category_id:'coffee',purchaser_id:'A'} as Purchase)
const pay=(id:string,amount_minor:number,user_id='A')=>({...row,id,transaction_date:day,amount_minor,description:'pay',user_id})
const history={month,seen:[]}
describe('Sir Pennysworth on Home',()=>{
  it('keeps three distinct animations, reserves a selection and drops it when its facts expire',()=>{
    const r=fixture()
    r.income=[pay('start',1000)]
    const first=visitHome(history,r,'A',now)
    const chosen=first.active!
    const before=structuredClone(r)
    r.purchases=[buy(32000)]
    r.savings=[{...pay('saved',12000),kind:'contribution'}]
    const batch=detectMoments(before,r,now)
    expect(batch.length).toBeGreaterThan(5)
    const full=updateHistory({...first,selected:chosen.key},batch,r,'A',now)
    const cards=momentsIn(full)
    expect(cards).toHaveLength(3)
    expect(new Set(cards.map(e=>e.animation??e.scene)).size).toBe(3)
    expect(cards[0]?.subject).toBeUndefined()
    expect(cards.at(-1)).toBe(chosen)
    expect(full.selected).toBe(chosen.key)
    expect(visitHome(full,r,'A',now)).toBe(full)
    expect(forMonth(full,'2026-04').selected).toBeUndefined()
    r.income=[]
    const corrected=visitHome(full,r,'A',now)
    expect(corrected.selected).toBeUndefined()
    expect(momentsIn(corrected)).toHaveLength(3)
    expect(momentsIn(corrected)).not.toContain(chosen)
  })
  it('assigns legacy cards colors once, preserves them by key and retires replaced colors',()=>{
    const r=fixture()
    r.income=[pay('first',1000)]
    r.purchases=[buy(9500)]
    const legacy={...visitHome(history,r,'A',now),tones:undefined}
    const home=visitHome(legacy,r,'A',now)
    expect(new Set(Object.values(home.tones!)).size).toBe(2)
    const saved=JSON.parse(JSON.stringify(home))
    expect(visitHome(saved,r,'A',now)).toBe(saved)
    const before=structuredClone(r)
    r.income.push(pay('second',1000))
    const full=updateHistory(saved,detectMoments(before,r,now),r,'A',now)
    expect(full.tones).toMatchObject(home.tones!)
    expect(new Set(Object.values(full.tones!)).size).toBe(3)
    const prior=structuredClone(r)
    r.income.push(pay('third',1000))
    const next=updateHistory(full,detectMoments(prior,r,now),r,'A',now)
    expect(next.active?.key).not.toBe(full.active?.key)
    expect(next.tones).toMatchObject(home.tones!)
    expect(next.tones![full.active!.key]).toBeUndefined()
    expect(Object.values(full.tones!)).not.toContain(next.tones![next.active!.key])
    expect(forMonth(next,'2026-04').tones).toBeUndefined()
  })
  it('retains the selected card when upgrading a five-card history before sync',()=>{
    const [active,...others]=Array.from({length:5},(_,i)=>({scene:'bill-rain' as const,key:String(i),at:now,month}))
    for(const selected of ['0','2','3','4']){
      const upgraded=forMonth({month,seen:[],active,others,selected},month)
      const cards=momentsIn(upgraded)
      expect(cards).toHaveLength(3)
      expect(cards[0]).toBe(active)
      expect(cards.some(event=>event.key===selected)).toBe(true)
    }
  })
  it('recovers simultaneous updates without consuming rotations or leaking private wishes',()=>{
    const r=fixture()
    r.income=[pay('start',1000)]
    r.purchases=[buy(9500)]
    r['wishlist-items']=[{...row,id:'w',owner_id:'A',name:'Bike',price_minor:2200,description:'',url:null,status:'active'}]
    const old={month,seen:[],visited:true,rotations:{'portrait-bill':2}}
    const home=visitHome(old,r,'A',now)
    expect(momentsIn(home).map(e=>e.scene)).toEqual(['empty-satchel','portrait-bill','wish-added'])
    expect(home.rotations).toEqual(old.rotations)
    expect(home.seen).toEqual([])
    expect(visitHome(home,r,'A',now)).toBe(home)
    expect(momentsIn(visitHome(old,r,'B',now)).map(e=>e.scene)).toEqual(['empty-satchel','portrait-bill'])
  })
  it('uses the household calendar including the December rollover',()=>{
    expect(householdDate(fixture(),Date.parse('2026-03-01T03:00Z'))).toBe('2026-02-28')
    expect(previousMonth('2027-01')).toBe('2026-12')
  })
  it('never replays a baseline, an empty refresh or a previous month',()=>{
    const r=fixture()
    r.income=[pay('i',40000)]
    expect(detectMoments(emptyRecords(),r,now)).toEqual([])
    expect(detectMoments(r,structuredClone(r),now)).toEqual([])
    expect(detectMoments(fixture(),r,Date.parse('2026-04-01T12:00Z'))).toEqual([])
  })
  it('uses parent budgets and alerts on the first 75%, then low, over and recovered transitions',()=>{
    const r=fixture()
    let h=updateHistory(history,[],r,'A',now)
    for(const [i,scene] of ['thinking-chart','empty-satchel','giant-coin','bill-surf'].entries()){
      const before=structuredClone(r)
      r.purchases=[{...buy([7500,9000,10001,9900][i]!),revision:i+1}]
      const events=detectMoments(before,r,now)
      h=updateHistory(h,events,r,'A',now)
      expect(h.active?.scene).toBe(scene)
      expect(momentCopy(h.active!,r,now)?.topic).toBe('food')
      if(i===0)expect(momentCopy(h.active!,r,Date.parse('2026-03-16T15:00Z'))).toBeUndefined()
      if(i===2)expect(momentCopy(h.active!,r,now)?.title).toContain('$0.01')
    }
    expect(updateHistory(h,[],r,'A',now+2*86400000).active).toEqual(h.active)
  })
  it('skips pace alerts past midmonth and avoids a warning for an unfunded category',()=>{
    const r=fixture(),late=day.replace('12','18')+'T13:00:00Z'
    r.purchases=[{...buy(8100),updated_at:late}]
    expect(detectMoments(fixture(),r,Date.parse(late))).toEqual([])
    const before=fixture()
    before.allocations.shift()
    r.allocations.shift()
    expect(detectMoments(before,r,Date.parse(late))).toEqual([])
  })
  it('prefers a household crossing over a category crossing and linked payment, on the same sync',()=>{
    const r=fixture()
    r.purchases=[{...buy(31000),bill_id:'bill',bill_due:day}]
    const events=detectMoments(fixture(),r,now)
    const h=updateHistory(history,events,r,'B',now)
    expect(h.active?.scene).toBe('giant-coin')
    expect(h.active?.subject).toBeUndefined()
    expect(updateHistory(h,events,r,'B',now)).toBe(h)
    const corrected=fixture()
    corrected.purchases=[{...buy(8000),revision:2}]
    expect(momentCopy(h.active!,corrected,now)).toBeUndefined()
    expect(updateHistory(h,detectMoments(r,corrected,now),corrected,'B',now).active?.scene).toBe('bill-surf')
  })
  it('counts linked payments only once and uses the actual payment for the register',()=>{
    const before=fixture(),after=fixture()
    before.purchases=[buy(3412)]
    after.purchases=[{...buy(3412),bill_id:'b',bill_due:day,revision:2}]
    after['recurring-bills']=[{...row,id:'b',name:'Milk',category_id:'food',active:true,due_day:12,start_date:day,amount_minor:3000,description:''}]
    const events=detectMoments(before,after,now)
    expect(events).toHaveLength(1)
    expect(momentCopy(events[0]!,after,now)?.payment).toBe('$34.12')
    expect(detectMoments(after,after,now)).toEqual([])
  })
  it('rotates repeat income and keeps the goal exclusive when a second earner hits it',()=>{
    const r=fixture()
    let h=updateHistory(history,[],r,'A',now)
    for(const [i,scene] of ['portrait-bill','bill-surf','bill-rain','cash-bath','cash-hoof-dance'].entries()){
      const before=structuredClone(r)
      r.income.push(pay(String(i),10000,i===3?'B':'A'))
      h=updateHistory(h,detectMoments(before,r,now),r,'A',now)
      expect(h.active?.animation??h.active?.scene).toBe(scene)
    }
    expect(detectMoments(fixture(),r,now).some(a=>a.scene==='cash-hoof-alternating')).toBe(false)
  })
  it('limits the plane and flip to the requester and waits for all reviewers',()=>{
    const r=fixture()
    r['approval-requests']=[{...row,id:'lamp',item:'Lamp',amount_minor:8500,status:'open',requester_id:'A'} as Request]
    const sent=detectMoments(fixture(),r,now)
    expect(sent[0]?.scene).toBe('bill-airplane')
    expect(updateHistory(history,sent,r,'B',now).active).toBeUndefined()
    const partial=structuredClone(r)
    partial['approval-votes']=[{...row,id:'v',request_id:'lamp',reviewer_id:'B',approved:true,request_revision:1}]
    expect(detectMoments(r,partial,now)).toEqual([])
    const approved=structuredClone(partial)
    approved['approval-votes'].push({...partial['approval-votes'][0]!,id:'w',reviewer_id:'C'})
    const flip=detectMoments(partial,approved,now)
    expect(flip[0]?.scene).toBe('coin-flip')
    expect(momentCopy(flip[0]!,partial,now)).toBeUndefined()
    expect(updateHistory(history,flip,approved,'B',now).active).toBeUndefined()
    expect(momentCopy(sent[0]!,approved,now)).toBeUndefined()
  })
  it('excludes savings and requires recorded spending for month-end gold',()=>{
    const r=fixture()
    expect(monthClose(r,'2026-04',now)).toBeUndefined()
    r.purchases=[buy(19000)]
    const close=monthClose(r,'2026-04',now)!
    expect(momentCopy(close,r,now)?.title).toContain('$10')
    r.purchases=[buy(20500)]
    expect(monthClose(r,'2026-04',now)).toBeUndefined()
  })
  it('rotates two scenes and three full messages independently and only on new events',()=>{
    const r=fixture()
    r.income=[pay('start',100)]
    let h=updateHistory(history,[],r,'A',now)
    const pairs=new Set<string>(),titles=new Set<string>(),bodies=new Set<string>()
    for(let i=0;i<6;i++){
      const before=structuredClone(r)
      r.income.push(pay('extra'+i,100))
      const events=detectMoments(before,r,now)
      h=updateHistory(h,events,r,'A',now)
      expect(updateHistory(h,events,r,'A',now)).toBe(h)
      const copy=momentCopy(h.active!,r,now)!
      const title=copy.title.replace(/\d+/g,'#'),detail=copy.detail.replace(/\d+/g,'#')
      titles.add(title)
      bodies.add(detail)
      pairs.add(h.active!.animation+title)
    }
    expect([pairs.size,titles.size,bodies.size]).toEqual([6,3,3])
    expect(forMonth(h,'2026-04')).toEqual({month:'2026-04',seen:[],rotations:{'bill-rain':6}})
    expect(Object.keys(artwork)).toHaveLength(33)
    expect(Object.values(artwork).flat()).toHaveLength(55)
    const available=new Set(Object.values(artwork).flat())
    expect(available.size).toBe(29)
    expect(available).toEqual(new Set(Object.keys(pennysworthMoments)))
  })
  it('uses net contributions for goal progress, ignoring opening balances and withdrawals as triggers',()=>{
    const r=fixture()
    r.savings=[{...pay('opening',50000),kind:'opening'},{...pay('withdraw',3000),kind:'withdrawal'}]
    expect(detectMoments(fixture(),r,now)).toEqual([])
    const before=structuredClone(r)
    r.savings.push({...pay('saved',10000),kind:'contribution'})
    const h=updateHistory(history,detectMoments(before,r,now),r,'A',now)
    expect(h.active?.scene).toBe('savings-deposit')
    const less=structuredClone(r)
    r.savings.push({...pay('last',3000),kind:'contribution'})
    const goal=updateHistory(h,detectMoments(less,r,now),r,'A',now)
    expect(goal.active?.scene).toBe('savings-goal')
    expect(momentCopy(goal.active!,less,now)).toBeUndefined()
    expect(momentCopy(goal.active!,r,now)?.detail).toContain('$100')
  })
  it('distinguishes crossing halfway, spending the last cent, and regaining room',()=>{
    const r=fixture()
    let h=updateHistory(history,[],r,'A',now)
    for(const [index,amount] of [5000,10000,8950].entries()){
      const before=structuredClone(r)
      r.purchases=[{...buy(amount),revision:index+1}]
      if(h.active)expect(momentCopy(h.active,r,now)).toBeUndefined()
      h=updateHistory(h,detectMoments(before,r,now),r,'A',now)
      expect(h.active?.scene).toBe(['category-half','fully-spent','breathing-room'][index])
    }
  })
  it('lets a later event replace an alert and limits a wish to its owner',()=>{
    const r=fixture()
    r.purchases=[buy(11000)]
    const warning=updateHistory(history,detectMoments(fixture(),r,now),r,'A',now)
    const before=structuredClone(r)
    r['wishlist-items']=[{...row,id:'w',owner_id:'A',name:'Lamp',price_minor:2200,description:'',url:null,status:'active'}]
    const events=detectMoments(before,r,now)
    const next=updateHistory(warning,events,r,'A',now)
    expect(next.active?.scene).toBe('wish-added')
    expect(updateHistory(history,events,r,'B',now).active).toBeUndefined()
    r['wishlist-items'][0]!.status='archived'
    expect(updateHistory(next,[],r,'A',now).active).toBe(warning.active)
  })
  it('recovers an applicable first-visit wrap-up, without displacing a newer card',()=>{
    const r=fixture()
    r.purchases=[buy(19000)]
    const old={month:'2026-04',seen:[],visited:true}
    const restored=visitHome(old,r,'A',now)
    expect(restored.active?.scene).toBe('gold-dance')
    expect(visitHome(restored,r,'A',now)).toBe(restored)
    expect(visitHome({...restored,active:undefined},r,'A',now).active).toEqual(restored.active)
    const newer=detectMoments(fixture(),r,now)[0]!
    expect(visitHome({...history,visited:true,active:newer},r,'A',now).active).toBe(newer)
    expect(visitHome(old,fixture(),'A',now).active).toBeUndefined()
  })
  it('fills missing or outdated history with a currently applicable low balance',()=>{
    const r=fixture()
    r.purchases=[buy(9500)]
    const old={month,visited:true,seen:[month+'/empty-satchel/food']}
    const restored=visitHome(old,r,'A',now)
    expect(restored.active?.subject).toBe('food')
    expect(restored.seen).toEqual(old.seen)
    expect(visitHome({...old,seen:[...old.seen,month+'/bill-rain/missing']},r,'A',now).active?.scene).toBe('empty-satchel')
    expect(visitHome({...old,seen:['2026-02/empty-satchel/food']},r,'A',now).active?.month).toBe(month)
    const stale=visitHome(old,fixture(),'A',now)
    expect(stale.active).toBeUndefined()
    expect(visitHome(stale,r,'A',now).active?.subject).toBe('food')
  })
  it('looks up missing income IDs and checks the recipient of a recovered request',()=>{
    const r=fixture()
    r.income=[pay('first',40000)]
    const old={month,visited:true,seen:[month+'/cash-bath/']}
    expect(visitHome(old,r,'A',now).active?.subject).toBe('first')
    r['approval-requests']=[{...row,id:'lamp',item:'Lamp',amount_minor:8500,status:'open',requester_id:'A'} as Request]
    const sent={...old,seen:[month+'/bill-airplane/lamp']}
    expect(momentsIn(visitHome(sent,r,'B',now)).map(e=>e.scene)).toEqual(['cash-bath'])
    expect(visitHome(sent,r,'A',now).active?.subject).toBe('lamp')
  })
  it('uses confirmed balances after a missed crossing, failed recovery or stale card',()=>{
    const r=fixture()
    r.purchases=[buy(11000)]
    const old={month,visited:true,seen:[],rotations:{}}
    const stale={...old,active:{scene:'bill-rain' as const,month,at:now,key:'missing',subject:'missing'}}
    for(const prior of [history,old,stale,{...old,seen:[month+'/giant-coin/food/'+now]}]){
      const current=visitHome(prior,r,'A',now)
      expect(current.active?.scene).toBe('giant-coin')
      expect(current.active?.subject).toBe('food')
      expect(current.seen).toEqual(prior.seen)
      expect(current.rotations).toEqual({})
      expect(visitHome(current,r,'A',now+1000)).toBe(current)
      expect(visitHome(current,fixture(),'A',now).active).toBeUndefined()
    }
  })
  it('prefers a valid newer card, then the household overage, then the largest funded category overage',()=>{
    const r=fixture()
    r.purchases=[buy(11000),{...buy(13000,'other'),category_id:'gas'}]
    expect(visitHome(history,r,'A',now).active?.subject).toBe('gas')
    r.purchases.push(buy(7000,'extra'))
    const all=visitHome(history,r,'A',now)
    expect(all.active?.scene).toBe('giant-coin')
    expect(all.active?.subject).toBeUndefined()
    const before=structuredClone(r)
    r.income=[pay('i',1200)]
    const newer=updateHistory(all,detectMoments(before,r,now),r,'A',now)
    expect(visitHome(newer,r,'A',now).active?.scene).toBe('portrait-bill')
  })
  it('does not manufacture an alert for savings or a category with no allocation',()=>{
    const r=fixture()
    r.allocations.shift()
    r.purchases=[buy(500)]
    r.savings=[{...pay('contribution',11000),kind:'contribution'}]
    expect(momentsIn(visitHome(history,r,'A',now)).map(e=>e.scene)).toEqual(['savings-surplus','savings-goal','savings-deposit'])
  })
  it('selects the retained additional scenes from confirmed data and gives each three messages',()=>{
    const scenes=new Set<string>()
    function check(before:ReturnType<typeof fixture>,after:ReturnType<typeof fixture>,scene:string,second=false){
      const events=detectMoments(before,after,now)
      const first=updateHistory(history,events,after,'A',now).active!
      expect(first,scene).toBeDefined()
      const active=updateHistory({...history,rotations:{[first.scene]:second?1:0}},events,after,'A',now).active!
      expect(active.animation).toBe(scene)
      scenes.add(scene)
      const messages=[0,1,2].map(variant=>momentCopy({...active,variant},after,now)!)
      expect(new Set(messages.map(m=>m.title)).size).toBe(3)
      expect(new Set(messages.map(m=>m.detail)).size).toBe(3)
      expect(detectMoments(after,after,now)).toEqual([])
      return active
    }
    const purchase=(amount:number,before=fixture())=>{
      const after=structuredClone(before)
      after.purchases.push(buy(amount,'new'))
      return after
    }
    check(fixture(),purchase(10000),'wallet-moths')
    expect(check(fixture(),purchase(8000),'thinking-chart',true).scene).toBe('thinking-chart')
    check(fixture(),purchase(13500),'wrecking-coin')
    const many=fixture()
    many.purchases=[buy(800,'first'),buy(700,'second')]
    const run=purchase(900,many)
    const cart=check(many,run,'runaway-cart')
    expect(momentCopy(cart,many,now)).toBeUndefined()
    many.purchases[0]!.created_at='2026-03-12T13:59:59Z'
    expect(detectMoments(many,purchase(900,many),now)).toEqual([])
    const big=fixture()
    big.allocations[0]!.amount_minor=100000
    check(big,purchase(25000,big),'endless-receipt')
    const partial=fixture()
    partial.purchases=[buy(7600)]
    check(partial,purchase(1200,partial),'coin-vacuum')
    const over=fixture()
    over.purchases=[{...buy(11000),category_id:'gas'}]
    expect(check(over,purchase(10500,over),'wrecking-coin').scene).toBe('several-over')
    check(over,{...fixture(),purchases:[{...over.purchases[0]!,deleted:true,revision:2}]},'bill-parachute',true)
    const r=fixture()
    r.savings=[{...pay('s',10100),kind:'contribution'}]
    check(fixture(),r,'coin-fountain')
    r.savings[0]!.amount_minor=10000
    check(fixture(),r,'treasure-chest',true)
    const start=fixture()
    start.income=[pay('one',5000)]
    const income=(n:number)=>({...start,income:[...start.income,pay('two',n)]})
    expect(check(start,income(15000),'money-magnet').scene).toBe('large-income')
    check(start,income(5000),'money-magnet',true)
    check(start,purchase(4650,start),'coin-treadmill')
    start.income[0]!.amount_minor=40000
    check(start,income(1100),'money-machine',true)
    const bills=fixture()
    bills['recurring-bills']=['Gas','Water'].map(id=>({...row,id,name:id,category_id:'gas',amount_minor:2400,
      due_day:12,start_date:day,description:'',active:true}))
    const juggle=check(fixture(),bills,'money-juggle')
    expect(momentCopy(juggle,bills,now+86400000)).toBeUndefined()
    const paid=purchase(2300,bills)
    Object.assign(paid.purchases[0]!,{bill_id:'Gas',bill_due:day})
    check(bills,paid,'bill-shredder',true)
    scenes.delete('thinking-chart')
    expect(scenes.size).toBe(13)
  })
  it('replaces retired artwork on cards saved by older installations',()=>{
    for(const [scene,animation,expected] of [
      ['thinking-chart','leaky-bank','thinking-chart'],
      ['several-over','golden-pancake','wrecking-coin'],
      ['large-income','cash-cannon','money-magnet'],
      ['large-income','bill-rain','bill-rain'],
    ]){
      const saved=JSON.parse(JSON.stringify({scene,animation,month,at:now,key:'saved'}))
      expect(animationFor(saved)).toBe(expected)
    }
  })
})
