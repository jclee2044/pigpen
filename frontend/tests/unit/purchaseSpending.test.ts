import { describe, expect, it } from 'vitest'
import { shiftMonth, spendingDays, spendingWeeks } from '../../src/lib/purchaseSpending'
import type { Purchase } from '../../src/api/models'
const purchase = (date: string, amount: number, category = 'food') => ({ transaction_date: date, amount_minor: amount, category_id: category }) as Purchase

describe('purchase spending calendar', () => {
  it('clips Monday–Sunday weeks to the month without dropping or double counting edge dates', () => {
    const weeks = spendingWeeks('2026-11', [purchase('2026-11-01', 125), purchase('2026-11-02', 200), purchase('2026-11-30', 450), purchase('2026-12-01', 900)])
    expect(weeks.map(w => w.label)).toEqual(['1–1', '2–8', '9–15', '16–22', '23–29', '30–30'])
    expect(weeks.map(w => w.total)).toEqual([125, 200, 0, 0, 0, 450])
  })
  it('includes leap day and handles year boundaries', () => {
    expect(spendingWeeks('2024-02', [purchase('2024-02-29', 123)]).at(-1)?.total).toBe(123)
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
  })
  it('keeps every calendar day across the clock change and groups amounts in minor units', () => {
    const week = spendingWeeks('2025-03', [
      purchase('2025-03-03', 101), purchase('2025-03-03', 199), purchase('2025-03-03', 240, 'gas'),
      purchase('2025-03-09', 325), purchase('2025-03-10', 500),
    ])[1]!
    const days = spendingDays(week)
    expect(days.map(d => d.label)).toEqual(['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])
    expect(days.map(d => d.total)).toEqual([540,0,0,0,0,0,325])
    expect([...days[0]!.byCategory]).toEqual([['food',300],['gas',240]])
    expect(days.reduce((sum, day) => sum + day.total, 0)).toBe(week.total)
    const leap = spendingWeeks('2024-02', []).at(-1)!
    expect(spendingDays(leap).map(d => d.date)).toEqual(['2024-02-26','2024-02-27','2024-02-28','2024-02-29'])
  })
})

it('keeps purchase order and category totals for each possible calendar layout',()=>{
 for(let month=1;month<=12;month++){
  const key='2024-'+String(month).padStart(2,'0')
  const items=Array.from({length:new Date(Date.UTC(2024,month,0)).getUTCDate()},(_,i)=>
   purchase(key+'-'+String(i+1).padStart(2,'0'),i+1,i%2?'a':'b')).reverse()
  for(const week of spendingWeeks(key,items)){
   const expected=items.filter(p=>p.transaction_date>=week.start&&p.transaction_date<=week.end)
   expect(week.items).toEqual(expected)
   for(const id of ['a','b'])expect(week.byCategory.get(id)??0).toBe(expected.filter(p=>p.category_id===id).reduce((sum,p)=>sum+p.amount_minor,0))
  }
 }
})
