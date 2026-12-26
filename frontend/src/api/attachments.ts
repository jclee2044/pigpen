import { request } from './client'

export function prepareAttachment(file: File, actorId: string) {
  const form = new FormData()
  form.append('file', file)
  form.append('operation_id', crypto.randomUUID())
  form.append('actor_id', actorId)
  form.append('client_time', new Date().toISOString())
  return form
}

export function uploadAttachment(purchaseId: string, form: FormData) {
  return request('/purchases/' + purchaseId + '/attachments', { method: 'POST', body: form })
}

export function removeAttachment(id: string, revision: number, actorId: string) {
  const query = new URLSearchParams({
    operation_id: crypto.randomUUID(),
    actor_id: actorId,
    expected_revision: String(revision),
    client_time: new Date().toISOString(),
  })
  return request('/attachments/' + id + '?' + query, { method: 'DELETE' })
}

export function attachmentImageUrl(id: string) {
  return '/api/v1/attachments/' + id + '/content'
}
