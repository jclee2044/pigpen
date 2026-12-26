import type { Kind, Payloads, Operation } from './generated'
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details: unknown = null) { super(message); this.name = 'ApiError' }
}
export async function request<T>(path: string, options: RequestInit = {}, timeout = 12000): Promise<T> {
  return apiRequest<T>('/api/v1' + path, options, timeout)
}
export async function apiRequest<T>(url: string, options: RequestInit, timeout: number): Promise<T> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (options.signal?.aborted) abort()
  options.signal?.addEventListener('abort', abort)
  const timer = setTimeout(() => controller.abort(), timeout)
  try {
    const headers = new Headers(options.headers)
    if (typeof options.body === 'string') headers.set('Content-Type','application/json')
    const response = await fetch(url, { ...options, headers, signal: controller.signal, cache:'no-store' })
    const body = await response.json().catch(() => null)
    if (!response.ok) throw new ApiError(response.status, body?.error?.code ?? 'http', body?.error?.message ?? 'The request could not be completed.', body?.error?.details)
    return body as T
  } catch(error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(0, 'network', 'Could not reach PigPen. Your saved submission can be retried safely.')
  } finally {
    clearTimeout(timer)
    options.signal?.removeEventListener('abort', abort)
  }
}
export function operation<K extends Kind>(kind: K, data: Payloads[K], actor: string|null, entity: string = crypto.randomUUID()): Operation {
  return { operation_id:crypto.randomUUID(), entity_id:entity, actor_id:actor, client_time:new Date().toISOString(), kind, data } as Operation
}
export function execute(op: Operation) { return request<{operation_id:string;result:unknown}>('/operations',{method:'POST',body:JSON.stringify(op)}) }
