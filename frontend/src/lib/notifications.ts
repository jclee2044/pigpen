import type { Note } from '../api/models'
const labels:Record<string,string>={ 'wishlist.created':'Wish added','request.created':'Approval requested','request.revised':'Request updated','request.canceled':'Request canceled','request.denied':'Request denied','approval.on':'Approval added','approval.off':'Approval removed','comment.created':'Comment added','budget.reached':'Category budget reached','budget.exceeded':'Category over budget' }
export const noteLabel=(note:Note)=>note.message||labels[note.kind]||'Household update'
export const noteLink=(note:Note)=>note.target_resource==='monthly-reviews'?'/analyses?report='+encodeURIComponent(note.target_id):note.target_resource==='purchases'?'/purchases?detail='+note.target_id:note.target_resource==='wishlist-items'?'/requests?view=wishes&detail='+note.target_id:note.target_resource==='approval-requests'?'/requests?view=approvals&detail='+note.target_id:'/budget'

export function noteIcon(note: Pick<Note, 'kind' | 'target_resource'>) {
 if(note.kind==='comment.created')return 'comment'
 if(note.target_resource==='monthly-reviews')return 'analysis'
 if(note.target_resource==='approval-requests')return 'approval'
 if(note.target_resource==='purchases')return 'purchase'
 return 'household'
}
