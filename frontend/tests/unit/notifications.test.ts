import { expect,test } from 'vitest'
import { noteIcon,noteLabel,noteLink } from '../../src/lib/notifications'
import type { Note } from '../../src/api/models'

test('inbox and banner use the persisted preview with compatible legacy labels',()=>{
 const note={kind:'wishlist.created',message:'Alex just added "Switch 2" to the wish list',target_resource:'wishlist-items',target_id:'wish'} as Note
 expect(noteLink(note)).toBe('/requests?view=wishes&detail=wish')
 expect(noteLink({...note,target_resource:'approval-requests',target_id:'request'})).toBe('/requests?view=approvals&detail=request')
 expect(noteLabel(note)).toBe('Alex just added "Switch 2" to the wish list')
 expect(noteLabel({...note,message:''})).toBe('Wish added')
 expect(noteLabel({...note,message:undefined})).toBe('Wish added')
 expect(noteLink({...note,kind:'purchase.created',target_resource:'purchases',target_id:'purchase'})).toBe('/purchases?detail=purchase')
})

test('notification art follows the event before its destination',()=>{
 expect(noteIcon({kind:'purchase.created',target_resource:'purchases'})).toBe('purchase')
 expect(noteIcon({kind:'request.created',target_resource:'approval-requests'})).toBe('approval')
 expect(noteIcon({kind:'comment.created',target_resource:'approval-requests'})).toBe('comment')
 expect(noteIcon({kind:'analysis.ready',target_resource:'monthly-reviews'})).toBe('analysis')
 expect(noteIcon({kind:'wishlist.created',target_resource:'wishlist-items'})).toBe('household')
})
