import { expect, it } from 'vitest'
import { emptyRecords, type User, type Vote, type Request } from '../../src/api/models'
import { approvalLookup } from '../../src/lib/selectors'

it('requires current votes from every active reviewer and excludes the requester', () => {
 const records = emptyRecords()
 const request = { id: 'plan', revision: 2, status: 'open', requester_id: 'alex' } as Request
 const reviewer = (id: string) => ({ id, active: true } as User)
 records.users = [reviewer('alex')]
 expect(approvalLookup(records).approved(request)).toBe(false)
 records.users.push(reviewer('pat'),reviewer('lee'),{ ...reviewer('sam'), active: false })
 const vote = (id: string) => ({ request_id: 'plan', reviewer_id: id, approved: true, request_revision: 2 } as Vote)
 records['approval-votes'] = [vote('pat'),{ ...vote('lee'), request_revision: 1 }]
 expect(approvalLookup(records).approved(request)).toBe(false)
 records['approval-votes'][1] = vote('lee')
 expect(approvalLookup(records).approved(request)).toBe(true)
 records['approval-votes'][1]!.deleted = true
 expect(approvalLookup(records).approved(request)).toBe(false)
})
