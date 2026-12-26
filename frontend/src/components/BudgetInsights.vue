<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { getInsights, type Insights } from '../api/advisor'
import { activeUser, state } from '../state/household'
import { shell } from '../state/shell'
import { ask, exchanges, thinking, questionError, advisorHistory } from '../state/advisor'
import pigFace from '../../../assets/advisor/pig-face.webp'
import hello from '../../../assets/advisor/greetings/hello.mp3?inline'
import welcome from '../../../assets/advisor/greetings/welcome.mp3?inline'
import hopingToSee from '../../../assets/advisor/greetings/hoping-to-see.mp3?inline'
import littleBudgeting from '../../../assets/advisor/greetings/little-budgeting.mp3?inline'
import glasses from '../../../assets/advisor/greetings/glasses.mp3?inline'
import pennies from '../../../assets/advisor/greetings/pennies.mp3?inline'
import pennyForYourThoughts from '../../../assets/advisor/greetings/penny-for-your-thoughts.mp3?inline'
import moreChange from '../../../assets/advisor/greetings/more-change.mp3?inline'
import help from '../../../assets/advisor/greetings/help.mp3?inline'
import company from '../../../assets/advisor/greetings/company.mp3?inline'
import atYourService from '../../../assets/advisor/greetings/your-service.mp3?inline'
import AdvisorComposer from './AdvisorComposer.vue'
import AdvisorConversation from './AdvisorConversation.vue'
import type { VoiceRecord } from '../lib/voiceHistory'
import AppIcon from './AppIcon.vue'
import { monthLabel } from '../lib/money'
import { useAdvisorKeyboard } from '../composables/useAdvisorKeyboard'

const expanded = defineModel<boolean>('expanded', { required: true })
const frame = ref<HTMLElement>()
const transcript = ref<InstanceType<typeof AdvisorConversation>>()
const records = ref<VoiceRecord[]>([])
const pendingQuestion = ref('')
const greetingAudio = ref<HTMLAudioElement>()
const greetingPortrait = ref<HTMLImageElement>()
const greetings = [
  hello, welcome, hopingToSee, atYourService, littleBudgeting, glasses,
  pennies, pennyForYourThoughts, moreChange, help, company,
]
let greetingOrder: string[] = []
let nextGreeting = 0
let greetingMotion: Animation | undefined
let motion: Animation | undefined
onBeforeUnmount(() => {
  motion?.cancel()
  stopGreeting()
})

const {
  composing, focusComposer: startComposing, blurComposer, rememberViewport,
  startTouch, moveTouch, cancelTouch, endTouch,
} = useAdvisorKeyboard(frame, expanded)
function focusComposer() {
  startComposing()
  transcript.value?.resume()
}

function stopGreeting() {
  greetingAudio.value?.pause()
  greetingMotion?.cancel()
}

function shuffleGreetings() {
  const previousFirst = greetingOrder[0]
  const previousLast = greetingOrder.at(-1)
  const starters = greetings.filter(clip => clip !== previousFirst && clip !== previousLast)
  const first = starters[Math.floor(Math.random() * starters.length)] ?? hello
  const rest = greetings.filter(clip => clip !== first)
  for (let end = rest.length - 1; end > 0; end--) {
    const choice = Math.floor(Math.random() * (end + 1))
    const clip = rest[end]!
    rest[end] = rest[choice]!
    rest[choice] = clip
  }
  greetingOrder = [first, ...rest]
  nextGreeting = 0
}

function greet() {
  const audio = greetingAudio.value
  if (!audio) return
  if (nextGreeting === greetingOrder.length) shuffleGreetings()
  const clip = greetingOrder[nextGreeting++] ?? hello
  audio.src = clip
  // Start playback inside the tap handler so Safari can use the user gesture.
  void audio.play().catch(() => {})

  greetingMotion?.cancel()
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    greetingMotion = greetingPortrait.value?.animate([
      { transform: 'none' },
      { transform: 'translate(-2px, -5px) rotate(-7deg)', offset: 0.25 },
      { transform: 'translate(2px, 2px) rotate(6deg)', offset: 0.6 },
      { transform: 'none' },
    ], { duration: 650, easing: 'ease-in-out' })
  }
}

function tapFrame(event: MouseEvent) {
  if (!expanded.value && !event.composedPath().some(node => node instanceof Element && node.matches('button,textarea,label,a,form'))) void showChat(true)
}

async function showChat(open: boolean, fromComposer = false) {
  const panel = frame.value
  if (!panel || expanded.value === open) return
  const editing = open && panel.querySelector('#advisor-question') === document.activeElement
  if (open && !composing.value && !document.activeElement?.matches('input,textarea')
      && (window.visualViewport?.height ?? window.innerHeight) >= window.innerHeight) rememberViewport()
  if (open) stopGreeting()
  const before = panel.getBoundingClientRect()
  const portrait = panel.querySelector('.pig')?.getBoundingClientRect()
  motion?.cancel()
  expanded.value = open
  await nextTick()
  if (!panel.isConnected || expanded.value !== open) return
  const after = panel.getBoundingClientRect()
  if (!(editing && fromComposer) && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const deltaX = before.left - after.left
    const deltaY = before.top - after.top
    const translate = `translate(${deltaX}px, ${deltaY}px)`
    if (open) {
      // Grow the actual border and grid. Scaling the full conversation also
      // squashes its text and makes the newly mounted header jump into view.
      const options = { duration: 460, easing: 'cubic-bezier(.32,0,.18,1)' }
      const avatar = panel.querySelector<HTMLElement>('.pig')
      const endPortrait = avatar?.getBoundingClientRect()
      motion = panel.animate([
        { transform: translate, width: before.width + 'px', marginBottom: after.height - before.height + 'px' },
        { transform: 'none', width: '100%', marginBottom: '0px' },
      ], options)
      if (avatar && portrait && endPortrait) {
        const x = portrait.left - endPortrait.left - deltaX
        const y = portrait.top - endPortrait.top - deltaY
        avatar.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], options)
      }
      for (const part of panel.querySelectorAll('.chat-header div,.chat-header button,.transcript,footer')) {
        part.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 230, delay: 80, fill: 'backwards' })
      }
    } else {
      motion = panel.animate([
        { transform: `${translate} scale(${before.width / after.width}, ${before.height / after.height})` },
        { transform: 'none' },
      ], { duration: 320, easing: 'ease-out' })
    }
  }
  if (open) transcript.value?.resume()
  if (!editing) panel.querySelector<HTMLElement>(open ? '.chat-header button' : '#advisor-title')?.focus({ preventScroll: true })
}
const insights = ref<Insights>()
const draft = ref('')
const audioBusy = ref(false)
const context = computed(() => ({
  actor_id: state.selectedId, month: shell.month, history: advisorHistory(),
}))
const loadError = ref(false)
const retry = ref(0)
const available = computed(() => insights.value?.enabled && state.online && activeUser.value)
watch([() => shell.month, () => state.selectedId], () => { draft.value = ''; insights.value = undefined; expanded.value = false })
watch([() => shell.month, () => state.online, () => state.lastSync, () => state.selectedId, retry], async (_, __, onCleanup) => {
  let current = true
  onCleanup(() => { current = false })
  loadError.value = false
  if (!state.online || !activeUser.value) return
  try {
    const result = await getInsights(shell.month)
    if (current) insights.value = result
  } catch {
    if (current) loadError.value = true
  }
}, { immediate: true })
async function send(question: string) {
  if (!question.trim() || thinking.value || !available.value) return
  void showChat(true, true)
  pendingQuestion.value = question.trim()
  draft.value = ''
  const actor = state.selectedId
  const month = shell.month
  if (!await ask(question.trim()) && state.selectedId === actor && shell.month === month && !draft.value) draft.value = question
  pendingQuestion.value = ''
}
</script>

<template>
  <section ref="frame" class="card advisor" :class="{ 'pig-chat': expanded }" :aria-label="expanded ? 'Chat with Sir Pennysworth' : 'Ask Sir Pennysworth'" :data-defer-app-update="expanded || undefined" @click="tapFrame" @keydown.esc="showChat(false)">
   <div v-if="!expanded" class="advisor-summary" :data-touch-interactive="composing || undefined">
    <header>
      <button type="button" class="greeting-button" aria-label="Hear a greeting from Sir Pennysworth" aria-description="AI-generated voice"
        title="Hear Sir Pennysworth’s AI-generated voice" @click.stop="greet">
        <img ref="greetingPortrait" :src="pigFace" alt="" class="pig" draggable="false">
      </button>
      <div><h2 id="advisor-title" tabindex="-1"><button class="open-card" @click="showChat(true)">Ask Sir Pennysworth</button></h2><small>{{ monthLabel(shell.month) }}</small></div>
    </header>
    <audio ref="greetingAudio" />
    <ul v-if="insights?.insights.length">
      <li v-for="line in insights.insights.slice(0, 2)" :key="line">{{ line }}</li>
    </ul>
    <p v-if="!state.online" role="status">Reconnect to refresh insights or ask a question.</p>
    <p v-else-if="loadError" role="status">Insights couldn’t load. <button class="button small" @click="retry++">Retry</button></p>
    <p v-else-if="!insights" role="status">Loading insights…</p>
    <p v-else-if="!insights.enabled" class="text-small">Chat is currently unavailable.</p>
    <div class="prompts">
      <button v-if="available" class="button small" :disabled="thinking || audioBusy"
        @click="send('Where could we reallocate money?')">Where could we reallocate money?</button>
      <RouterLink to="/analyses" class="button small" @click.stop>Review past analyses</RouterLink>
    </div>
   </div>
   <template v-else>
      <header class="chat-header"><img :src="pigFace" alt="" class="pig"><div><h2>Sir Pennysworth</h2><small>{{ monthLabel(shell.month) }}</small></div><button class="icon-button" data-touch-interactive aria-label="Close chat" @click="showChat(false)"><AppIcon name="close" /></button></header>
      <AdvisorConversation ref="transcript" :pig="pigFace" :turns="exchanges" :records="records"
        :pending="thinking ? pendingQuestion : ''" @navigate="expanded = false">
        <p v-if="questionError" class="notice error" role="alert">{{ questionError }}</p>
      </AdvisorConversation>
   </template>
   <footer v-if="(insights?.enabled && activeUser) || expanded">
     <p v-if="expanded && !available" role="status">{{ state.online ? 'Chat is currently unavailable.' : 'Reconnect to send a message.' }}</p>
     <AdvisorComposer id="advisor-question" v-model="draft" v-model:records="records" aria-label="Message Sir Pennysworth"
       :context="context" :expanded="expanded" :disabled="!available || thinking" :dictation-enabled="insights?.dictation_enabled !== false"
       :send-label="expanded ? 'Send message' : 'Ask'" @send="send" @expand="showChat(true)" @busy="audioBusy = $event"
       @pointerdown="rememberViewport" @touchstart.passive="startTouch" @touchmove.passive="moveTouch"
       @touchcancel="cancelTouch" @touchend="endTouch" @focus="focusComposer" @blur="blurComposer" />
   </footer>
  </section>
</template>
<style scoped>
.advisor{transform-origin:top left;overflow-wrap:anywhere}
.advisor:not(.pig-chat){cursor:pointer;border:2px solid var(--brand-rose)}
.open-card{font:inherit;letter-spacing:inherit;color:inherit;border:0;background:none;padding:0}
.advisor header,.chat-header{display:flex;align-items:center;gap:12px}
.pig{width:64px;height:54px;object-fit:contain;flex:none}
.greeting-button{flex:none;border:0;border-radius:12px;background:none;padding:0}
.greeting-button:focus-visible{outline:2px solid var(--focus);outline-offset:2px}
.greeting-button .pig{display:block}
.advisor h2,.chat-header h2{margin:0}
.advisor ul{padding-left:20px;margin:14px 0;line-height:22px;font-size:15px}
.advisor li+li{margin-top:4px}
.advisor li::marker{color:var(--rose)}
.advisor-summary>p{margin:12px 0 0;font-size:14px}
.prompts{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0 18px}
.prompts .button{white-space:normal;text-align:left;border-radius:24px;min-height:44px;font-size:13px}
@media(max-width:760px){
  .advisor ul{margin:12px 0}
  .prompts{margin:12px 0 14px;gap:6px}
}
@media(max-width:355px){
  .advisor:not(.pig-chat){padding:16px}
  .advisor-summary header{gap:8px}
  .advisor-summary h2{font-size:19px}
  .greeting-button .pig{width:48px;height:44px}
  .prompts .button{font-size:12px}
}
.advisor-summary:last-child .prompts{margin-bottom:0}
.advisor label{font-size:13px;display:block;margin-bottom:6px}
.advisor footer{position:relative;z-index:1;background:var(--paper);flex:none}
.advisor.pig-chat{display:grid;grid-template-rows:auto minmax(0,1fr) auto;width:100%;flex:1;min-height:0;margin:0;overflow:clip;padding:0}
.chat-header{padding:12px 18px;border-bottom:1px solid var(--line);flex:none}
.chat-header .icon-button{margin-left:auto}
.pig-chat footer{position:relative;z-index:1;background:var(--paper);padding:8px 14px max(8px,env(safe-area-inset-bottom));border-top:1px solid var(--line);flex:none}
</style>
