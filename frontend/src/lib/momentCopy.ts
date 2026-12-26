import type { Records } from '../api/models'
import { approvalLookup, summary } from './selectors'
import { largePurchaseMinor, nearIncome, overCategories, purchaseRun, upcomingBills, expensePlan, firstHalf, householdDate, paidBillCount, priorSavingsHigh, type Moment } from './moments'

const monthName=(month:string)=>new Date(month+'-01T00:00Z').toLocaleString('en-US',{month:'long',timeZone:'UTC'})
const compact=(name:string)=>Array.from(name).length>32?Array.from(name).slice(0,31).join('')+'…':name
const dollars=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:0,maximumFractionDigits:0})
const cents=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'})
const usd=(n:number)=>(n%100?cents:dollars).format(n/100)
export interface CardCopy {topic:string;title:string;detail:string;payment?:string}

// Rebuild the copy from current confirmed values. Returning undefined retires
// stale cards (e.g. a correction, a deleted purchase, or a revoked approval).
export function momentCopy(m:Moment,r:Records,now:number):CardCopy|undefined {
  const {scene,subject,month}=m
  const name=monthName(month)
  const totals=summary(r,month)
  const {actualIncome:income,expected}=totals
  type Pair = [title:string,detail:string]
  function card(topic:string,...versions:[Pair,Pair,Pair]) {
    const [title,detail]=versions[(m.variant??0)%versions.length]!
    return {topic,title,detail}
  }
  switch(scene) {
    case 'shopping-run': {
      const last=r.purchases.find(p=>p.id===subject)
      if(!last)return
      const run=purchaseRun(r,month,Date.parse(last.created_at))
      if(run.length<3||!run.some(p=>p.id===subject))return
      const amount=usd(run.reduce((sum,p)=>sum+p.amount_minor,0))
      return card('Recent spending',
        ['Quite a shopping trip!',`${run.length} purchases logged in an hour added up to ${amount}.`],
        ['Cart on the move',`You logged ${amount} across ${run.length} purchases in one hour.`],
        [`${run.length} in an hour`,`Those purchases came to ${amount} altogether.`])
    }
    case 'large-purchase': {
      const p=r.purchases.find(p=>p.id===subject&&!p.deleted&&p.transaction_date.startsWith(month))
      if(!p||p.amount_minor<largePurchaseMinor||p.request_id||p.bill_id)return
      const item=compact(p.item),price=usd(p.amount_minor)
      return card('Large purchase',
        ['Quite a receipt!',`You logged ${price} for “${item}”.`],
        [`${price} on the books`,`“${item}” is included in your ${name} spending.`],
        ['A big-ticket item',`“${item}” came to ${price} this month.`])
    }
    case 'bills-ahead': {
      const due=upcomingBills(r,householdDate(r,now))
      if(due.length<2||!due.some(b=>b.bill_id===subject))return
      const amount=usd(due.reduce((sum,b)=>sum+b.expected_minor,0))
      return card(name+' bills',
        ['A few to juggle',`${due.length} upcoming bills total ${amount}.`],
        [`${due.length} bills ahead`,`Plan for ${amount} in payments this month.`],
        ['Coming up',`You have ${amount} due across ${due.length} scheduled bills.`])
    }
    case 'close-pace': {
      if(!nearIncome(totals))return
      const spending=usd(totals.spent),earned=usd(income)
      return card(name+' cash flow',
        ['Neck and neck',`You’ve spent ${spending} against ${earned} in recorded income.`],
        ['Keeping pace',`Income and spending are just ${usd(income-totals.spent)} apart.`],
        ['A close race',`${earned} in, ${spending} spent so far this month.`])
    }
    case 'several-over': {
      const over=overCategories(totals)
      if(over.length<2||!over.some(row=>row.id===subject))return
      const count=over.length,amount=usd(-over.reduce((sum,row)=>sum+row.remaining,0))
      return card(name+' categories',
        [`${count} over budget`,`Those categories are over by ${amount} combined.`],
        ['Feeling the squeeze?',`${count} categories have gone past their limits by a total of ${amount}.`],
        ['Time to rebalance?',`Your ${count} over-budget categories need ${amount} to cover the gap.`])
    }
    case 'large-income':
    case 'income-half':
    case 'cash-bath':
    case 'portrait-bill':
    case 'bill-rain':
    case 'cash-hoof-dance':
    case 'cash-hoof-alternating': {
      const entry=r.income.find(i=>!i.deleted&&i.id===subject&&i.transaction_date.startsWith(month))
      if(!entry||entry.amount_minor<=0)return
      const amount=usd(entry.amount_minor),topic=name+' income'
      const total=usd(income),goal=usd(expected),extra=usd(income-expected)
      if(scene==='large-income'){
        if(expected<=0||entry.amount_minor*3<expected)return
        return card(topic,
          ['Quite an entrance!',`${amount} just brought your recorded income to ${total}.`],
          [`${amount} landed`,`That’s at least a third of your ${goal} income plan.`],
          ['A big boost',`With that ${amount}, you’re at ${total} for ${name}.`])
      }
      if(scene==='cash-bath') {
        if(expected<=0||income<expected)return
        return card(topic,
          [`You hit ${goal}!`,income===expected?'That’s exactly what you expected this month.':extra+' above your income goal for '+name+'.'],
          ['Target reached!',`That ${amount} brought you to your ${goal} income goal.`],
          ['Made a splash!',`You planned for ${goal}. You’re at ${total}.`])
      }
      if(scene==='income-half'){
        if(income*2<expected||income>=expected)return
        return card(topic,
          ['Halfway there!',`${total} in, ${usd(expected-income)} to go.`],
          ['Halfway or better',`You’ve logged ${Math.floor(income*100/expected)}% of your ${goal} target.`],
          [`${total} so far`,`At least half of your expected ${goal} is in.`])
      }
      if(scene==='cash-hoof-dance'){
        if(expected<=0||income<=expected)return
        return card(topic,
          [`${extra} extra!`,`${total} recorded against a ${goal} plan.`],
          ['A little extra!',`Income is now ${extra} above plan for ${name}.`],
          ['Ahead of plan',`${amount} came in. That puts you ${extra} ahead.`])
      }
      if(scene==='cash-hoof-alternating'){
        const count=new Set(r.income.filter(i=>!i.deleted&&i.transaction_date.startsWith(month)).map(i=>i.user_id)).size
        if(count<2)return
        const who=r.users.find(u=>u.id===entry.user_id&&!u.deleted)
        const earner=who?compact(who.name):'Another earner'
        return card('Our household',
          ['Team effort!',`${earner} added ${amount}. Together you’ve logged ${total}.`],
          ['Together now!',`${amount} from ${earner} brings the household to ${total}.`],
          ['Joining forces',`${earner} joined in with ${amount} this month.`])
      }
      if(scene==='portrait-bill')return card(topic,
        ['And we’re off!',`${amount} is on the books for ${name}.`],
        ['First money in!',`Your first income entry this month was ${amount}.`],
        [`${amount} to start`,`That’s the first income you’ve logged for ${name}.`])
      return card(topic,
        [`${amount} just in`,`That brings ${name} income to ${total}.`],
        ['More money in!',`Another ${amount} puts you at ${total} this month.`],
        [`${total} so far`,`Your latest income entry adds ${amount} to the tally.`])
    }
    case 'savings-deposit': {
      const entry=r.savings.find(s=>!s.deleted&&s.id===subject&&s.kind==='contribution'&&s.transaction_date.startsWith(month))
      if(!entry)return
      const amount=usd(entry.amount_minor),balance=usd(totals.savingsBalance)
      return card(name+' savings',
        [`${amount} tucked away`,`Your recorded savings balance is ${balance}.`],
        ['In the piggy bank!',`You added ${amount} to savings this month.`],
        ['Another deposit',`${amount} went in. You’re tracking ${balance} in savings.`])
    }
    case 'savings-surplus':
    case 'savings-goal':
    case 'slot-dance':
    case 'coin-mountain': {
      const planned=totals.rows.find(c=>c.kind==='savings')?.allocated
      if(!planned)return
      const goal=usd(planned)
      if(scene==='savings-surplus'){
        if(totals.netSavings<=planned)return
        const extra=usd(totals.netSavings-planned)
        return card(name+' savings',
          ['Above and beyond!',`You’ve saved ${extra} more than your ${goal} goal.`],
          [`${extra} past the goal`,`Net savings reached ${usd(totals.netSavings)} this month.`],
          ['A little overflow',`You beat your savings target by ${extra}.`])
      }
      if(scene==='savings-goal'){
        if(totals.netSavings<planned)return
        const saved=usd(totals.netSavings)
        return card(name+' savings',
          ['Goal reached!',totals.netSavings===planned?`You saved the full ${goal} you planned for ${name}.`:`You saved ${saved}, beating your ${goal} goal.`],
          ['You did it!',`You aimed to save ${goal}. Your net savings are ${saved}.`],
          [`${saved} saved`,`That covers the full ${goal} you planned for ${name}.`])
      }
      if(!totals.budget||!m.key.endsWith('/'+totals.budget.id+'/'+totals.budget.revision))return
      if(scene==='coin-mountain'){
        const high=priorSavingsHigh(r,month)
        if(!high||high>=planned)return
        return card('Savings plan',
          ['A new high!',`${goal} budgeted for savings. Your previous best was ${usd(high)}.`],
          ['Biggest plan yet!',`You’re aiming ${usd(planned-high)} higher than your previous best.`],
          [`${goal} for savings`,`That tops your previous record of ${usd(high)} budgeted.`])
      }
      return card(name+' savings',
        ['Room to save',`You’ve budgeted ${goal} for savings this month.`],
        ['Savings plan set',`Your new target for ${name} is ${goal}.`],
        [`${goal} earmarked`,`That’s how much you plan to save in ${name}.`])
    }
    case 'big-bite':
    case 'heavy-over':
    case 'giant-coin':
    case 'bill-surf':
    case 'empty-satchel':
    case 'thinking-chart':
    case 'fully-spent':
    case 'breathing-room':
    case 'category-half': {
      const row=subject?totals.rows.find(c=>c.id===subject):undefined
      if(subject&&!row)return
      const topic=row?compact(row.name):name+' budget'
      const {allocated,remaining}=row??totals
      const used=row?.actual??totals.spent
      const left=usd(remaining),limit=usd(allocated),spent=usd(used)
      if(scene==='bill-surf'){
        if(remaining<0)return
        return card(topic,
          ['Back on track!',remaining?`You’re within budget with ${left} to spare.`:'You’re right on budget.'],
          ['Back in budget!',`The overage is gone. You have ${left} left.`],
          ['In the clear',`Your balance is back to ${left} for ${name}.`])
      }
      if(allocated<=0)return
      if(scene==='big-bite'){
        const p=r.purchases.find(p=>!p.deleted&&p.id===m.key.split('/').at(-1)&&p.transaction_date.startsWith(month))
        const category=r.categories.find(c=>c.id===p?.category_id)
        if(!row||!p||(category?.parent_id??p.category_id)!==subject||remaining<=0||p.amount_minor<remaining)return
        const amount=usd(p.amount_minor)
        return card(topic,
          ['Quite a dent',`After that ${amount} purchase, ${left} remains.`],
          [`${left} left`,`You logged ${amount} for “${compact(p.item)}”.`],
          ['A big bite',`${amount} went to “${compact(p.item)}”. You have ${left} left.`])
      }
      if(scene==='heavy-over'){
        if(!row||-remaining*4<allocated)return
        return card(topic,
          ['That made an impact',`You’re ${usd(-remaining)} over your ${limit} budget.`],
          [`${usd(-remaining)} over`,`You’ve spent ${spent} in this category so far.`],
          ['Past the limit',`${spent} spent against ${limit} planned. That’s ${usd(-remaining)} over.`])
      }
      if(scene==='giant-coin'){
        if(remaining>=0)return
        const over=usd(-remaining)
        return card(topic,
          [`${over} over budget`,!row&&totals.netSavings!==0?
            `${spent} spent. Your balance also reflects savings activity.`:
            `You’ve spent ${spent} against a ${limit} budget.`],
          [`Over by ${over}`,`You’ve gone past the ${limit} you budgeted for ${name}.`],
          [`${over} past the limit`,`Review your ${name} entries or adjust the ${limit} budget.`])
      }
      if(scene==='fully-spent'){
        if(remaining!==0)return
        return card(topic,
          ['Right at the limit',`You have ${left} left in your ${limit} budget.`],
          ['Down to zero',`You’re exactly on budget at ${limit}.`],
          ['Every penny used',`The full ${limit} budget is used up for ${name}.`])
      }
      if(!row||remaining<=0)return
      const percent=Math.floor(100*used/allocated)
      if(scene==='breathing-room'){
        if(remaining*10<=allocated)return
        return card(topic,
          ['Breathing room',`You’ve got ${left} available again this month.`],
          [`${left} left`,`More than 10% of your ${limit} budget is available again.`],
          ['Room again',`After that change, ${left} of ${limit} is still available.`])
      }
      if(scene==='empty-satchel'){
        if(remaining*10>allocated)return
        return card(topic,
          [`${left} left`,`You’ve used ${percent}% of your ${limit} budget.`],
          [`Down to ${left}`,`You’ve spent ${spent} so far in ${name}.`],
          ['Nearly at the limit',`Just ${left} remains from your ${limit} plan.`])
      }
      if(scene==='category-half'){
        if(used*2<allocated||used*4>=allocated*3)return
        return card(topic,
          ['Halfway mark',`You’ve spent ${spent} of ${limit}. That leaves ${left}.`],
          [`${percent}% used`,`You have ${left} left in this category for ${name}.`],
          [`${left} remaining`,`You’ve used at least half your ${limit} budget.`])
      }
      if(remaining*10<=allocated||used*4<allocated*3||!firstHalf(householdDate(r,now)))return
      return card(topic,
        [`Already at ${percent}%`,`${spent} of ${limit} spent before midmonth.`],
        ['A quick pace',`It’s still early in ${name} and you have ${left} left.`],
        [`${left} to go`,`You’ve used ${percent}% with half the month still ahead.`])
    }
    case 'wish-added': {
      const wish=r['wishlist-items'].find(w=>w.id===subject&&!w.deleted&&w.owner_id===m.recipient&&w.status==='active')
      if(!wish)return
      const item='“'+compact(wish.name)+'”',price=usd(wish.price_minor)
      return card('Wish list',
        ['On the list!',`You added ${item} for ${price}.`],
        ['One to remember',`${item} is on your wish list at ${price}.`],
        ['Wish saved',`You’ve got your eye on ${item} (${price}).`])
    }
    case 'bill-airplane':
    case 'coin-flip': {
      const request=r['approval-requests'].find(q=>q.id===subject&&!q.deleted&&q.status==='open')
      if(!request||request.requester_id!==m.recipient)return
      const approved=approvalLookup(r).approved(request)
      if(approved!==(scene==='coin-flip'))return
      if(approved&&!m.key.endsWith('/'+request.revision))return
      const others=r.users.filter(u=>u.id!==request.requester_id&&u.active&&!u.deleted)
      const reviewer=others.length===1?compact(others[0]!.name):''
      const item='“'+compact(request.item)+'” ('+usd(request.amount_minor)+')'
      if(approved)return card('Approvals',
        ['It’s a yes!',`${reviewer||'Everyone'} approved ${item}.`],
        ['Approved!',`You’ve got the go-ahead for ${item}.`],
        ['All votes in',`Your request for ${item} passed.`])
      return card('Approvals',
        ['Off it goes!',`${item} is ${reviewer?'on its way to '+reviewer:'awaiting approval'}.`],
        ['Request sent',`You asked for approval for ${item}.`],
        ['In flight',`A decision on ${item} is pending.`])
    }
    case 'bills-complete': {
      const count=paidBillCount(r,month)
      if(!count)return
      return card(name+' bills',
        ['All paid!',`You’ve paid ${count===2?'both':'all '+count} bills due this month.`],
        ['That’s the last one',`Payments are in for ${count===2?'both': 'all '+count} monthly bills.`],
        [`${count} out of ${count}`,`Every scheduled bill for ${name} is checked off.`])
    }
    case 'cash-register':
    case 'coin-pile-dizzy': {
      const p=r.purchases.find(p=>!p.deleted&&p.id===subject&&p.transaction_date.startsWith(month))
      if(!p)return
      const amount=usd(p.amount_minor)
      if(scene==='cash-register'){
        const bill=r['recurring-bills'].find(b=>!b.deleted&&b.id===p.bill_id)
        if(!bill||!p.bill_due)return
        const label=compact(bill.name),due=monthName(p.bill_due.slice(0,7))
        return {...card('Monthly bills',
          [`${label} paid`,`${due} · ${label} · ${amount}`],
          ['Payment recorded',`${amount} went toward the ${due} bill for ${label}.`],
          ['Checked off!',`You marked ${label} paid for ${due} at ${amount}.`]),payment:cents.format(p.amount_minor/100)}
      }
      if(!p.request_id)return
      const item='“'+compact(p.item)+'”'
      return card('Approved purchase',
        ['It’s yours!',`You recorded ${amount} for ${item}.`],
        ['Wish granted!',`${item} is on the books at ${amount}.`],
        ['From yes to yours',`You bought ${item} for ${amount} after approval.`])
    }
    case 'gold-dance': {
      if(!subject)return
      const last=summary(r,subject),plan=expensePlan(last)
      if(last.spent<=0||last.spent>=plan)return
      const under=usd(plan-last.spent),spent=usd(last.spent)
      return card(monthName(subject)+' wrap-up',
        [`${under} under budget`,`You spent ${spent} of the ${usd(plan)} planned for expenses.`],
        [`Under by ${under}`,`Your expenses came to ${spent} last month.`],
        ['A golden finish',`You closed the month ${under} below your expense plan.`])
    }
  }
}
