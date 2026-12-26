import { expect,it } from 'vitest'
import { emptyRecords,type Request,type Vote } from '../../src/api/models'
import { recentApprovals } from '../../src/lib/selectors'

it('raises requests with recent current approvals above newer requests',()=>{
 const records=emptyRecords()
 const older={id:'old',created_at:'2026-01-01',revision:2} as Request
 const newer={id:'new',created_at:'2026-02-01',revision:1} as Request
 const vote={request_id:'old',request_revision:2,approved:true,updated_at:'2026-03-01'} as Vote
 records['approval-votes']=[vote]
 expect(recentApprovals([newer,older],records)).toEqual([older,newer])
 for(const invalid of [{...vote,deleted:true},{...vote,approved:false},{...vote,request_revision:1}]){
  records['approval-votes']=[invalid]
  expect(recentApprovals([older,newer],records)).toEqual([newer,older])
 }
})
