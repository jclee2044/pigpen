import { apiRequest, request } from './client'

export interface Source { label: string; path: string }
export interface Answer { answer: string; as_of: string; month: string; sources: Source[]; checks?: string[]; purchase_id?: string }
export interface Exchange extends Answer { started: number; elapsedMs: number; question: string }
export interface Turn { role: 'user' | 'assistant'; content: string }
export interface Insights { enabled: boolean; dictation_enabled?: boolean; month: string; as_of: string; insights: string[] }

export function getInsights(month: string) {
  return request<Insights>('/advisor/insights?month=' + encodeURIComponent(month))
}
export interface ReviewContext { review_month: string; finding_id: string | null }
export interface ChatContext { actor_id: string; month: string; history: Turn[]; review?: ReviewContext }

export function createAdvisorSender() {
  let pending: { key: string; id: string } | undefined
  return async ({ actor_id, month, history, review }: ChatContext, question: string, signal?: AbortSignal): Promise<Exchange> => {
    const payload = { actor_id, month, question, history, ...review }
    const key = JSON.stringify(payload)
    const turn = pending?.key === key ? pending : { key, id: crypto.randomUUID() }
    pending = turn
    const started = Date.now()
    const startTime = performance.now()
    const answer = await request<Answer>('/advisor/ask', {
      method: 'POST', signal, body: JSON.stringify({ ...payload, turn_id: turn.id }),
    }, 75000)
    if (pending === turn) pending = undefined
    return { ...answer, question, started, elapsedMs: Math.round(performance.now() - startTime) }
  }
}

export function transcribe(clip: Blob, signal: AbortSignal) {
  return apiRequest<{ text: string }>('/api/dictation', { method: 'POST', body: clip, signal }, 45000)
}

export function startVoice({ actor_id, month, history, review }: ChatContext, sdp: string, signal: AbortSignal) {
  return apiRequest<{ session_id: string; sdp: string }>('/api/voice/sessions', {
    method: 'POST', signal, body: JSON.stringify({ actor_id, month, history, ...review, sdp }),
  }, 30000)
}
