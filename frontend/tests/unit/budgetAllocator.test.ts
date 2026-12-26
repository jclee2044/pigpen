import { describe, it, expect } from 'vitest'
import { percentageAmounts, setPercentage, displayShares, apportion, adjustGroup, groupLimits, setFixed, split, total, validateBudget, type Slice } from '../../src/lib/budgetAllocator'
function makeRows(amounts:number[],locks:number[]=[]):Slice[]{
 return amounts.map((amount,i)=>({id:String(i),name:'Row '+i,amount,locked:locks.includes(i),kind:'expense',removed:false}))
}
describe('budget allocation',()=>{
 it('splits exact cents without changing locks, even on a legacy overage',()=>{
  expect(split(makeRows([100,30,30,30],[0]),150)).toEqual([100,17,17,16])
  expect(split(makeRows([100,30,30],[0]),99)).toBeNull()
  expect(split(makeRows([100,0,0]),100,'0',1)).toEqual([1,50,49])
  expect(split(makeRows([5,2],[0]),7,'1',0)).toBeNull()
  expect(split(makeRows([1,2,3]),6,'0',8)).toEqual([6,0,0])
  expect(apportion([1,1,1],10000)).toEqual([3334,3333,3333])
 })
 it('adds identical cents to selected rows, including zero amounts, without touching locks',()=>{
  const rows=makeRows([1000,0,1,30,31],[0]),ids=new Set(['1','2'])
  expect(groupLimits(rows,ids)).toEqual({decrease:0,increase:30})
  expect(adjustGroup(rows,1062,ids,30)).toEqual([1000,30,31,0,1])
  expect(adjustGroup(rows,1062,ids,31)).toBeNull()
  expect(adjustGroup(rows,1062,ids,-1)).toBeNull()
  expect(adjustGroup(rows,1062,new Set(['0','1']),1)).toBeNull()
  expect(adjustGroup(rows,1062,new Set(['1','2','3','4']),1)).toBeNull()
  expect(adjustGroup(rows,1062,new Set(['3','4']),-20)).toEqual([1000,0,41,10,11])
 })
 it('edits one fixed value without overriding another lock or accepting a partial amount',()=>{
  const rows=makeRows([100,50,25,25],[0,1])
  expect(setFixed(rows,200,'0',121)).toEqual([121,50,15,14])
  expect(setFixed(rows,200,'0',151)).toBeNull()
  expect(setFixed(rows,200,'2',50)).toEqual([100,50,50,0])
  expect(setFixed(rows,200,'2',0)).toEqual([100,50,0,50])
  expect(setFixed(rows,200,'2',-1)).toBeNull()
  expect(setFixed(makeRows([50,50],[0,1]),100,'1',49)).toBeNull()
  rows[2]!.removed=true
  expect(setFixed(rows,200,'2',30)).toBeNull()
 })
 it('keeps the entire income across extreme ranges and repeated splits',()=>{
  for(const income of [1,13,500000,9000000000000]){
   let amounts=apportion([20,4,23,53],income)
   const locked=amounts[0]
   for(let i=0;i<100;i++){
    amounts=split(makeRows(amounts,[0]),income,String(i%3+1),Math.round(i*income/100))!
    expect(total(amounts)).toBe(income)
    expect(amounts[0]).toBe(locked)
    expect(amounts.every(a=>a>=0)).toBe(true)
   }
  }
 })
 it('keeps fixed percentages through fractional cents and income changes',()=>{
  expect(percentageAmounts(101,{b:5000,a:5000})).toEqual({a:51,b:50})
  expect(percentageAmounts(9000000000000,{a:1251})).toEqual({a:1125900000000})
  const rows=makeRows([50,51,0],[0])
  rows[0]!.basisPoints=5000
  expect(setPercentage(rows,101,'1',5000)).toEqual([51,50,0])
  expect(setPercentage(rows,101,'1',5001)).toBeNull()
  expect(setPercentage(rows,0,'1',100)).toBeNull()
  expect(displayShares(rows,[51,25,25],101,true)).toEqual([5000,2500,2500])
  const fixed=makeRows([80,20],[0])
  expect(setPercentage(fixed,100,'1',3000)).toBeNull()
  expect(setPercentage(fixed,100,'1',2000)).toEqual([80,20])
 })
 it('rejects invalid amounts and overages before submitting',()=>{
  expect(()=>validateBudget(100,[60,40])).not.toThrow()
  expect(()=>validateBudget(100,[60,41])).toThrow()
  expect(()=>validateBudget(0,[1])).toThrow()
  expect(()=>validateBudget(100,[5,-1])).toThrow()
 })
})
