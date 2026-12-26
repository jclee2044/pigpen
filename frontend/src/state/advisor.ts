import { ref, watch } from 'vue'
import { createAdvisorSender, type Exchange, type Turn } from '../api/advisor'
import { pullChanges, state } from './household'
import { shell } from './shell'

export const exchanges = ref<Exchange[]>([])
export const thinking = ref(false)
export const questionError = ref('')
let generation = 0
let send = createAdvisorSender()

export function clearConversation() {
  generation++
  send = createAdvisorSender()
  exchanges.value = []
  questionError.value = ''
  thinking.value = false
}

watch([() => state.selectedId, () => shell.month], clearConversation, { flush: 'sync' })

export function advisorHistory(): Turn[] {
  return exchanges.value.slice(-3).flatMap(e => [
    { role: 'user', content: e.question }, { role: 'assistant', content: e.answer.slice(0, 6000) },
  ])
}

export function syncAdvisorPurchase() {
  void pullChanges().catch(() => { state.notice = 'Purchase saved on the server. Refresh to load it.' })
}

export async function ask(question: string) {
  if (!question || thinking.value || !state.online) return false
  const current = generation
  thinking.value = true
  questionError.value = ''
  const history = advisorHistory()
  try {
    const answer = await send({ actor_id: state.selectedId, month: shell.month, history }, question)
    if (answer.purchase_id) syncAdvisorPurchase()
    if (current !== generation) return false
    exchanges.value.push(answer)
    return true
  } catch (error) {
    if (current === generation) questionError.value = error instanceof Error ? error.message : 'Could not get an answer.'
    return false
  } finally {
    if (current === generation) thinking.value = false
  }
}
