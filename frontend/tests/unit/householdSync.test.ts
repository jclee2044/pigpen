import { expect, it, vi, afterEach } from 'vitest'
import 'fake-indexeddb/auto'
import { emptyRecords } from '../../src/api/models'
import { commitCache, readMeta, type CachedSnapshot } from '../../src/lib/storage'
import { boot, state, synchronize } from '../../src/state/household'

afterEach(() => vi.unstubAllGlobals())

it('renders a warm cache before a delayed pull and skips empty cache writes', async () => {
 const initial = {cursor: 30, cursor_token: 'position', lastSync: 'before', records: emptyRecords()}
 await commitCache(initial, true)
 let release!: (response: Response) => void
 const fetch = vi.fn(() => new Promise<Response>(resolve => { release = resolve }))
 vi.stubGlobal('fetch', fetch)
 const starting = boot()
 await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce())
 expect(state.booted).toBe(true)
 expect(state.lastSync).toBe('before')
 const records = state.records
 release(Response.json({changes: [], next_cursor: 30, has_more: false, cursor_token: 'position'}))
 await starting
 expect(state.records).toBe(records)
 expect(state.lastSync).not.toBe('before')
 expect((await readMeta<CachedSnapshot>('cache'))?.lastSync).toBe('before')
 expect(fetch).toHaveBeenCalledWith('/api/v1/sync/pull?cursor=30&limit=100', expect.anything())
 fetch.mockResolvedValueOnce(Response.json({error:{code:'cursor',message:'Restore'}},{status:409}))
 fetch.mockResolvedValueOnce(Response.json({...initial, cursor:2, cursor_token:'restored'}))
 await synchronize()
 expect((await readMeta<CachedSnapshot>('cache'))?.cursor).toBe(2)
 expect(state.error).toBe('')
})

it('uses a snapshot for a legacy cache, then pulls only changed records after a save', async () => {
 const {mutate} = await import('../../src/state/household')
 const records = emptyRecords()
 await commitCache({cursor: 1, lastSync: 'old', records}, true)
 const fetch = vi.fn().mockResolvedValueOnce(Response.json({cursor:3, cursor_token:'base', records}))
 vi.stubGlobal('fetch',fetch)
 await boot()
 expect(fetch).toHaveBeenCalledTimes(1)
 expect(fetch.mock.calls[0]?.[0]).toBe('/api/v1/sync/snapshot')
 const purchaseRows = state.records.purchases
 const user = {id:crypto.randomUUID(), name:'Alex', active:true, revision:1, deleted:false}
 fetch.mockResolvedValueOnce(Response.json({result:user})).mockResolvedValueOnce(Response.json({
  changes:[{resource:'users',cursor:4,record:user}],next_cursor:4,has_more:false,cursor_token:'saved'
 }))
 await mutate('user.create',{name:'Alex'})
 expect(fetch.mock.calls.slice(1).map(call=>call[0])).toEqual(['/api/v1/operations','/api/v1/sync/pull?cursor=3&limit=100'])
 expect(state.records.users[0]?.name).toBe('Alex')
 expect(state.records.purchases).toBe(purchaseRows)
 expect((await readMeta<CachedSnapshot>('cache'))?.cursor_token).toBe('saved')
})
