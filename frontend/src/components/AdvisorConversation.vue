<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Exchange } from '../api/advisor'
import { conversation, speechText, workLabel } from '../lib/advisorConversation'
import type { VoiceRecord } from '../lib/voiceHistory'
import AdvisorSources from './AdvisorSources.vue'
import AppIcon from './AppIcon.vue'

const props = defineProps<{
  turns: Exchange[]
  records: VoiceRecord[]
  pending: string
  pig: string
  analysis?: boolean
}>()
const emit = defineEmits<{ navigate: [] }>()
const rows = computed(() => conversation(props.turns, props.records, props.pending))
const log = ref<HTMLElement>()
let followLatest = true
let lastTop = 0
let observer: ResizeObserver | undefined

function showLatest() {
  const el = log.value
  if (el && followLatest) {
    el.scrollTop = el.scrollHeight
    lastTop = el.scrollTop
  }
}
function resume() {
  followLatest = true
  showLatest()
}
function trackPosition() {
  const el = log.value
  if (!el) return
  if (el.scrollHeight - el.scrollTop - el.clientHeight < 8) followLatest = true
  else if (el.scrollTop < lastTop) followLatest = false
  lastTop = el.scrollTop
}
function readDetails(event: Event) {
  const details = event.currentTarget as HTMLDetailsElement
  if (details.open) {
    followLatest = false
    details.scrollIntoView({ block: 'nearest' })
  } else {
    trackPosition()
  }
}

watch(rows, showLatest, { flush: 'post' })
watch(() => props.pending, value => { if (value) resume() }, { flush: 'post' })
onMounted(() => {
  observer = new ResizeObserver(showLatest)
  observer.observe(log.value!)
  resume()
})
onBeforeUnmount(() => observer?.disconnect())
defineExpose({ resume })
</script>

<template>
  <div ref="log" class="conversation" :class="analysis ? 'review-transcript' : 'transcript'"
    data-touch-interactive role="log" :aria-label="analysis ? 'Analysis conversation' : 'Conversation'"
    aria-live="polite" tabindex="0" @scroll.passive="trackPosition">
    <div v-if="!analysis" class="received message">Hi! Let’s find a little more room in your budget.</div>
    <template v-for="row in rows" :key="row.key">
      <div v-if="row.kind === 'sent'" class="sent message">{{ row.text }}</div>
      <div v-else-if="row.kind === 'received'" class="pig-reply">
        <img :src="pig" alt="" class="reply-pig">
        <div class="received message">{{ row.text }}<AdvisorSources v-if="row.reply" :reply="row.reply" @navigate="emit('navigate')" /></div>
      </div>
      <details v-else class="work" @toggle="readDetails">
        <summary><AppIcon name="arrow" />{{ workLabel(row.work.elapsedMs) }}</summary>
        <div class="evidence">
          <ul v-if="row.work.checks?.length">
            <li v-for="(check, index) in row.work.checks" :key="index">{{ check.trim() }}</li>
          </ul>
          <template v-if="row.work.text">
            <p v-if="!row.work.answerFirst">{{ speechText(row.work.text) }}</p>
            <AdvisorSources :reply="{ answer: row.work.text, sources: row.work.sources ?? [] }" @navigate="emit('navigate')" />
          </template>
          <p v-if="row.work.narration" class="spoken-reply"><strong>Spoken reply</strong> {{ row.work.narration }}</p>
        </div>
      </details>
    </template>
    <div v-if="pending" class="received message">
      <span v-if="analysis" role="status">Sir Pennysworth is thinking…</span>
      <span v-else class="typing" role="status" aria-label="Sir Pennysworth is typing"><i/><i/><i/></span>
    </div>
    <slot />
  </div>
</template>

<style scoped>
.conversation {
  --message-gap:14px;
  display:flex;
  flex-direction:column;
  gap:var(--message-gap);
  overflow:auto;
  overscroll-behavior:contain;
  overflow-anchor:none;
  touch-action:pan-y;
  background:var(--page);
  min-height:0;
}
.transcript { flex:1; padding:22px 18px }
.review-transcript { margin:20px -12px; padding:14px 12px; max-height:52svh }
.conversation > * { flex-shrink:0 }
.message {
  max-width:85%;
  padding:12px 16px;
  border-radius:22px;
  white-space:pre-line;
  overflow-wrap:anywhere;
  line-height:1.5;
  font-size:15px;
}
.review-transcript .message { max-width:90%; white-space:pre-wrap }
.sent { align-self:flex-end; background:var(--rose); color:white; border-bottom-right-radius:5px }
.received { align-self:flex-start; background:var(--track); color:var(--ink); border-bottom-left-radius:5px }
.pig-reply { display:flex; align-items:flex-end; gap:6px }
.reply-pig { width:34px; height:34px; object-fit:contain; flex:none }
.work {
  /* Align the disclosure with the reply bubble and let the summary set its own spacing. */
  margin-block:calc(-1 * var(--message-gap));
  margin-inline-start:40px;
  font-size:14px;
  line-height:1.5;
  overflow-wrap:anywhere;
}
.work > summary {
  display:flex;
  align-items:center;
  min-height:32px;
  padding:6px 0 0;
  gap:3px;
  cursor:pointer;
  list-style:none;
  color:var(--rose-dark);
  font-size:12px;
  font-weight:400;
  line-height:16px;
}
.work > summary::-webkit-details-marker { display:none }
.work > summary svg { width:12px; height:12px; flex:none; stroke-width:2 }
.work[open] > summary svg { transform:rotate(90deg) }
.evidence { margin:0 0 9px 7px; border-left:2px solid var(--line); padding:1px 12px 3px; color:var(--ink) }
.evidence ul { margin:0; padding:0; list-style:none }
.evidence li + li, .evidence ul + p { margin-top:6px }
.evidence p { margin:0 }
.evidence .spoken-reply:not(:first-child) { margin-top:8px }
.spoken-reply strong { display:block }
.typing { display:inline-flex; align-items:center; gap:4px; height:16px }
.typing i { width:6px; height:6px; border-radius:50%; background:var(--muted) }
@media(max-width:760px) { .message { max-width:90% } }
@media(prefers-reduced-motion:no-preference) {
  .typing i { animation:pulse 1.2s ease-in-out infinite alternate }
  .typing i:nth-child(2) { animation-delay:.15s }
  .typing i:nth-child(3) { animation-delay:.3s }
  .transcript > .received,.transcript > .pig-reply,.transcript > .sent { animation:bubble-in 310ms cubic-bezier(.18,.75,.25,1) backwards }
  .sent { transform-origin:bottom right }
  .pig-reply,.received { transform-origin:bottom left }
  .transcript > :nth-child(2) { animation-delay:45ms }
  .transcript > :nth-child(n+3) { animation-delay:85ms }
}
@keyframes pulse { from { opacity:.35 } to { opacity:1 } }
@keyframes bubble-in { from { opacity:0; transform:translateY(9px) scale(.96) } to { opacity:1; transform:none } }
</style>
