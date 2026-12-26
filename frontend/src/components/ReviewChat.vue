<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { createAdvisorSender, type Exchange, type Turn } from '../api/advisor'
import type { Finding, Review } from '../api/reviews'
import { syncAdvisorPurchase } from '../state/advisor'
import { state } from '../state/household'
import { monthLabel } from '../lib/money'
import { useAdvisorKeyboard } from '../composables/useAdvisorKeyboard'
import AdvisorComposer from './AdvisorComposer.vue'
import AdvisorConversation from './AdvisorConversation.vue'
import type { VoiceRecord } from '../lib/voiceHistory'
import AppIcon from './AppIcon.vue'
import pig from '../../../assets/advisor/pig-greeting.webp'
const props=defineProps<{review:Review;finding?:Finding;expanded:boolean}>()
const emit=defineEmits<{expand:[];close:[]}>()
const messages=ref<(Exchange & {context:string})[]>([])
const records = ref<VoiceRecord[]>([])
const draft=ref(''),pending=ref(''),error=ref(''),thinking=ref(false)
const audioBusy = ref(false)
const chatContext = computed(() => ({
  actor_id: state.selectedId,
  month: props.review.month,
  review: { review_month: props.review.month, finding_id: props.finding?.id ?? null },
  history: messages.value.slice(-3).flatMap<Turn>(m => [
    { role: 'user', content: m.context + ': ' + m.question },
    { role: 'assistant', content: m.answer.slice(0, 6000) },
  ]),
}))
const frame=ref<HTMLElement>()
const { focusComposer, blurComposer, rememberViewport, startTouch, moveTouch, cancelTouch, endTouch, focusInput } =
 useAdvisorKeyboard(frame, computed(()=>props.expanded), {dockToKeyboard:true})
let generation=0
let sendToAdvisor = createAdvisorSender()
const available=computed(()=>props.review.chat_enabled&&state.online&&!!state.selectedId)
const prompts=computed(()=>props.finding?['What drove this?','What would you suggest?']:['What should we focus on?','Where could we reallocate money?'])
watch(()=>[state.selectedId,props.review.id],()=>{generation++;sendToAdvisor=createAdvisorSender();messages.value=[];draft.value='';pending.value='';error.value='';thinking.value=false;emit('close')})
onUnmounted(()=>generation++)
function focus(){
 const input=frame.value?.querySelector('textarea')
 if(!input)return
 if(window.matchMedia('(pointer: coarse)').matches)focusInput(input)
 else input.focus()
}
defineExpose({focus})
async function send(question:string){
 if(!available.value||thinking.value||!question.trim())return
 emit('expand')
 const current=generation,context=props.finding?.title||monthLabel(props.review.month)+' analysis'
 pending.value=question.trim();draft.value='';error.value='';thinking.value=true
 try{
  const answer=await sendToAdvisor(chatContext.value, question.trim())
  if(answer.purchase_id)syncAdvisorPurchase()
  if(current!==generation)return
  messages.value.push({...answer,context})
 }catch(e){if(current===generation){error.value=e instanceof Error?e.message:'Could not get an answer.';draft.value=question}}
 finally{if(current===generation){thinking.value=false;pending.value=''}}
}
</script>
<template><section ref="frame" class="card review-chat" :aria-label="expanded?'Chat about monthly analysis':'Ask Sir Pennysworth about this analysis'"><header><img :src="pig" alt=""><div><h2>{{expanded?'Sir Pennysworth':'Ask Sir Pennysworth'}}</h2><small>{{monthLabel(review.month)}}<template v-if="finding"> · {{finding.title}}</template></small></div><button v-if="expanded" class="icon-button" aria-label="Close analysis chat" @click="emit('close')"><AppIcon name="close" /></button></header>
 <AdvisorConversation v-if="expanded" analysis :pig="pig" :turns="messages" :records="records" :pending="pending" @navigate="emit('close')" />
 <p v-if="error" class="notice error" role="alert">{{error}}</p><p v-if="!state.online" role="status">Reconnect to ask Sir Pennysworth.</p><p v-else-if="!review.chat_enabled" role="status">Chat is currently unavailable.</p><template v-if="review.chat_enabled && state.selectedId"><div class="prompts"><button v-for="prompt in prompts" :key="prompt" class="button small" :disabled="thinking || audioBusy || !available" @click="send(prompt)">{{prompt}}</button></div>
 <AdvisorComposer v-model="draft" v-model:records="records" aria-label="Message Sir Pennysworth about this analysis"
   :dictation-enabled="review.dictation_enabled !== false"
   :context="chatContext" :expanded="expanded" :disabled="thinking || !available" send-label="Send analysis question"
   @send="send" @expand="emit('expand')" @busy="audioBusy = $event"
   @pointerdown="rememberViewport" @touchstart.passive="startTouch" @touchmove.passive="moveTouch"
   @touchcancel="cancelTouch" @touchend="endTouch" @focus="focusComposer" @blur="blurComposer" />
</template></section></template>
<style scoped>
.review-chat{border:2px solid var(--brand-rose);overflow-wrap:anywhere}.review-chat header{display:flex;align-items:center;gap:12px}.review-chat header>img{width:64px;height:54px;object-fit:contain;flex:none}.review-chat h2{margin:0}.review-chat header>div{min-width:0}.review-chat header .icon-button{margin-left:auto;flex:none}.prompts{display:flex;flex-wrap:wrap;gap:6px;margin:16px 0}.prompts .button{border-radius:20px;white-space:normal;text-align:left}@media(max-width:380px){.review-chat header>img{width:46px}.review-chat h2{font-size:22px}}
:global(.review-keyboard) .review-chat{margin-top:auto}
</style>
