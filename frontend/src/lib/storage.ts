/** One IndexedDB ledger. Writes resolve only after their transaction commits. */
import type { Operation } from '../api/generated'
export interface Pending { operation:Operation; state:'queued'|'uncertain'|'blocked'; error?:string; details?:unknown; sequence?:number; budgetDraft?:boolean }
export function isBudgetPending(item:Pending):item is Pending & {operation:Extract<Operation,{kind:'budget.set'}>}{
 return item.operation.kind==='budget.set'
}
const DB_NAME='pigpen-v1'
export function openDb(): Promise<IDBDatabase> { return new Promise((resolve,reject)=>{
 const req=indexedDB.open(DB_NAME,1)
 req.onupgradeneeded=()=>{req.result.createObjectStore('meta');req.result.createObjectStore('pending',{keyPath:'operation.operation_id'})}
 req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(new Error('Close other PigPen tabs to update local storage.'))
}) }
const clone=<T>(value:T):T=>JSON.parse(JSON.stringify(value))
export async function readMeta<T>(key:string):Promise<T|undefined>{const db=await openDb();return new Promise((resolve,reject)=>{const tx=db.transaction('meta');const req=tx.objectStore('meta').get(key);req.onsuccess=()=>resolve(req.result as T|undefined);req.onerror=()=>reject(req.error);tx.oncomplete=()=>db.close();tx.onabort=()=>{db.close();reject(tx.error)}})}
export async function writeMeta<T>(key:string,value:T){const db=await openDb();return new Promise<void>((resolve,reject)=>{const tx=db.transaction('meta','readwrite');tx.objectStore('meta').put(clone(value),key);tx.oncomplete=()=>{db.close();resolve()};tx.onabort=tx.onerror=()=>{db.close();reject(tx.error??new Error('Local storage unavailable'))}})}
export async function pending():Promise<Pending[]>{const db=await openDb();return new Promise((resolve,reject)=>{const tx=db.transaction('pending');const req=tx.objectStore('pending').getAll();req.onsuccess=()=>resolve((req.result as Pending[]).sort((a,b)=>(a.sequence??0)-(b.sequence??0)||a.operation.client_time.localeCompare(b.operation.client_time)));req.onerror=()=>reject(req.error);tx.oncomplete=()=>db.close()})}
export async function savePending(value:Pending,replaceBudgetId?:string){
 const db=await openDb()
 return new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(['meta','pending'],'readwrite'),store=tx.objectStore('pending'),meta=tx.objectStore('meta')
  let conflict:Error|undefined
  function put(sequence?:number){
   if(sequence!==undefined)store.put(clone({...value,sequence}))
   else{const counter=meta.get('queue-sequence');counter.onsuccess=()=>{const sequence=Number(counter.result??0)+1;meta.put(sequence,'queue-sequence');store.put(clone({...value,sequence}))}}
  }
  if(value.budgetDraft&&isBudgetPending(value)){
   const month=value.operation.data.month
   const all=store.getAll()
   all.onsuccess=()=>{
    const budgets=(all.result as Pending[]).filter(isBudgetPending).filter(item=>item.operation.data.month===month)
    const previous=budgets[0]
    if(budgets.length>1||previous?.operation.operation_id!==replaceBudgetId||
      (previous&&(!previous.budgetDraft&&previous.state!=='blocked'||previous.operation.actor_id!==value.operation.actor_id))){
     conflict=new Error('The saved budget changed on this device. Close and reopen the editor to see its latest status.')
     tx.abort()
     return
    }
    if(previous)store.delete(previous.operation.operation_id)
    put(previous?.sequence)
   }
  }else{
   const existing=store.get(value.operation.operation_id)
   existing.onsuccess=()=>put((existing.result as Pending|undefined)?.sequence)
  }
  tx.oncomplete=()=>{db.close();resolve()};tx.onabort=tx.onerror=()=>{db.close();reject(conflict??tx.error??new Error('Could not save this action on this device.'))}
 })
}
// Claim the exact draft before sending it. A claim and an offline replacement cannot both win.
export async function claimBudgetDraft(id:string):Promise<Pending|undefined>{
 const db=await openDb()
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('pending','readwrite'),store=tx.objectStore('pending'),get=store.get(id)
  let claimed:Pending|undefined
  get.onsuccess=()=>{
   const item=get.result as Pending|undefined
   if(!item?.budgetDraft)return
   claimed={...item,budgetDraft:false,state:'uncertain'}
   store.put(claimed)
  }
  tx.oncomplete=()=>{db.close();resolve(claimed)}
  tx.onabort=tx.onerror=()=>{db.close();reject(tx.error??new Error('Could not read the saved budget on this device.'))}
 })
}
export async function removePending(id:string){const db=await openDb();return new Promise<void>((resolve,reject)=>{const tx=db.transaction('pending','readwrite');tx.objectStore('pending').delete(id);tx.oncomplete=()=>{db.close();resolve()};tx.onabort=tx.onerror=()=>{db.close();reject(tx.error)}})}

import type { Snapshot } from '../api/models'
export interface CachedSnapshot extends Snapshot { lastSync:string }
export async function commitCache(value:CachedSnapshot,replace=false):Promise<CachedSnapshot>{
 const db=await openDb()
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('meta','readwrite'),store=tx.objectStore('meta'),get=store.get('cache');let chosen=value
  get.onsuccess=()=>{const previous=get.result as CachedSnapshot|undefined;if(!replace&&previous&&previous.cursor>value.cursor)chosen=previous;else store.put(value,'cache')}
  tx.oncomplete=()=>{db.close();resolve(chosen)};tx.onabort=tx.onerror=()=>{db.close();reject(tx.error??new Error('Could not save the latest household records.'))}
 })
}
