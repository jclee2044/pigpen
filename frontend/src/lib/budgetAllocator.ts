export const BUFFER = 'buffer'
export interface Slice {
  id: string
  name: string
  kind: string
  amount: number
  locked: boolean
  basisPoints?: number
  removed: boolean
}

export const total = (parts: readonly number[]) => parts.reduce((n, v) => n + v, 0)
export const lockedTotal = (rows: readonly Slice[]) => total(rows.filter(row => row.locked).map(row => row.amount))

// Assign the spare cents in stable order. The products can exceed Number.MAX_SAFE_INTEGER.
export function apportion(weights: number[], target: number): number[] {
  if (!weights.length) return []
  const sum = total(weights)
  const denominator = BigInt(sum || weights.length)
  const shares = weights.map((weight, index) => {
    const product = BigInt(sum ? weight : 1) * BigInt(target)
    return { index, value: Number(product / denominator), remainder: Number(product % denominator) }
  })
  const amounts = shares.map(s => s.value)
  const spare = target - total(amounts)
  shares.sort((a,b) => b.remainder - a.remainder || a.index - b.index)
  for (const share of shares.slice(0,spare)) amounts[share.index]!++
  return amounts
}

// Preserve the specified amounts, then apportion the rest across flexible rows.
function distribute(rows: Slice[], income: number, specified: Map<string,number>): number[] | null {
  const others = rows.filter(row => !row.locked && !specified.has(row.id))
  const remaining = income - total(rows.map(row => specified.get(row.id) ?? (row.locked ? row.amount : 0)))
  if (remaining < 0 || (!others.length && remaining > 0)) return null
  const shares = apportion(others.map(row => row.amount),remaining)
  let index = 0
  return rows.map(row => specified.get(row.id) ?? (row.locked ? row.amount : shares[index++]!))
}

// With no selected row, rebalance a legacy plan or a changed income.
export function split(rows: Slice[], income: number, id?: string, requested = 0): number[] | null {
  const available = income - lockedTotal(rows)
  const free = rows.filter(row => !row.locked)
  if (available < 0 || !free.length || (id && (free.length < 2 || !free.some(row => row.id === id)))) return null
  const value = Math.max(0, Math.min(available, Math.round(requested)))
  return distribute(rows, income, new Map(id ? [[id,value]] : []))
}

// An explicit edit may replace a prior lock on the target, never any other lock.
export function setFixed(rows: Slice[], income: number, id: string, amount: number): number[] | null {
  if (!Number.isSafeInteger(amount) || amount < 0 || !rows.some(r => r.id === id && !r.removed)) return null
  return distribute(rows,income,new Map([[id,amount]]))
}

// Keep the actual rate separate from its cent-rounded allocation. Round the
// combined share once, assigning any spare cents by remainder, then stable ID.
export function percentageAmounts(income:number, rates:Record<string,number>) {
  const targets = Object.entries(rates).map(([id,rate])=>{
    const product=BigInt(income)*BigInt(rate)
    return {id,cents:Number(product/10000n),remainder:Number(product%10000n)}
  })
  const extra=Math.round(total(targets.map(t=>t.remainder))/10000)
  targets.sort((a,b)=>b.remainder-a.remainder || (a.id<b.id ? -1 : 1))
  return Object.fromEntries(targets.map((t,i)=>[t.id,t.cents+(i<extra?1:0)])) as Record<string,number>
}

export function setPercentage(rows:Slice[],income:number,id:string,rate:number):number[]|null {
  if(!income || !Number.isInteger(rate) || rate<0 || !rows.some(r=>r.id===id&&!r.removed))return null
  const rates:Record<string,number>={[id]:rate}
  for(const row of rows)if(row.id!==id && row.basisPoints!==undefined)rates[row.id]=row.basisPoints
  if(total(Object.values(rates))>10000)return null
  return distribute(rows,income,new Map(Object.entries(percentageAmounts(income,rates))))
}

// Keep the displayed targets unchanged when rounding to cents slightly changes
// their implied percentages. Share the remaining basis points among other rows.
export function displayShares(rows:Slice[],amounts:number[],income:number,balanced:boolean){
  if(!income||!balanced)return rows.map((row,i)=>row.basisPoints??(income?Math.round(amounts[i]!/income*10000):0))
  const remaining=10000-total(rows.map(r=>r.basisPoints??0))
  const weights=amounts.filter((_,i)=>rows[i]!.basisPoints===undefined)
  const rest=total(weights)?apportion(weights,remaining):weights
  let index=0
  return rows.map(row=>row.basisPoints??rest[index++]!)
}

export function groupLimits(rows: Slice[], ids: ReadonlySet<string>) {
  const chosen = rows.filter(r => !r.locked && ids.has(r.id))
  const others = rows.filter(r => !r.locked && !ids.has(r.id))
  if (!chosen.length || chosen.length !== ids.size || !others.length) return { decrease:0, increase:0 }
  return {
    decrease: Math.min(...chosen.map(r => r.amount)),
    increase: Math.floor(total(others.map(r => r.amount)) / chosen.length),
  }
}

// Move the same number of cents on each selected row. Reject an impossible
// request instead of rounding it down or treating one selected row differently.
export function adjustGroup(rows: Slice[], income: number, ids: ReadonlySet<string>, delta: number): number[] | null {
  const {decrease,increase} = groupLimits(rows,ids)
  if (!Number.isSafeInteger(delta) || !delta || delta < -decrease || delta > increase) return null
  if (total(rows.map(r => r.amount)) !== income) return null
  const chosen = rows.filter(r => ids.has(r.id))
  return distribute(rows,income,new Map(chosen.map(r => [r.id,r.amount + delta])))
}

export function validateBudget(income: number, amounts: number[]) {
  if (![income,...amounts].every(n => Number.isSafeInteger(n) && n >= 0) || total(amounts) > income)
    throw new Error('Rebalance the budget or update expected income before saving.')
}

const palette = ['#a94665','#6a8261','#d99b47','#718eb4','#9b79ab','#c66e50','#4b9392','#b98091','#858044','#827169']
export const sliceColor = (i:number) => palette[i] ?? `hsl(${(i*137.5)%360} 35% 48%)`
