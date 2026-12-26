<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ChatContext } from '../api/advisor'
import { insertSpeech, useDictation } from '../composables/useDictation'
import AppDialog from './AppDialog.vue'
import AdvisorDraft from './AdvisorDraft.vue'
import AppIcon from './AppIcon.vue'
import type { VoiceRecord } from '../lib/voiceHistory'
import VoicePanel from './VoicePanel.vue'

defineOptions({ inheritAttrs: false })
const props = defineProps<{
  context: ChatContext
  expanded: boolean
  disabled: boolean
  dictationEnabled: boolean
  sendLabel: string
}>()
const draft = defineModel<string>({ required: true })
const records = defineModel<VoiceRecord[]>('records', { required: true })
const emit = defineEmits<{ send: [question: string]; expand: []; busy: [value: boolean] }>()
const field = ref<InstanceType<typeof AdvisorDraft>>()
const panel = ref<InstanceType<typeof VoicePanel>>()
const voice = ref(false)
const showVoiceNotice = ref(false)
const scope = computed(() => JSON.stringify([props.context.actor_id, props.context.month, props.context.review]))
const voiceNoticeKey = computed(() => 'pigpen:voice-notice:' + props.context.actor_id)
let caret = 0
const { phase, record, stop, discard, retry, retryClip, error } = useDictation(async (text, send) => {
  const result = insertSpeech(draft.value, caret, text)
  draft.value = result.value
  if (result.full) error.value = '2,000-character limit reached. Review the draft before sending.'
  else if (send && !props.disabled) {
    emit('send', result.value)
    return
  }
  await nextTick()
  field.value?.input?.setSelectionRange(result.caret, result.caret)
})
const recording = computed(() => phase.value === 'recording')
const idle = computed(() => phase.value === 'idle')
const micLabel = computed(() => {
  if (!props.dictationEnabled && idle.value) return 'Dictation unavailable on this server'
  if (recording.value) return 'Stop dictation'
  if (phase.value === 'permission') return 'Cancel dictation'
  return 'Start dictation'
})
function toggleMic() {
  if (!idle.value) return stop()
  caret = field.value?.input?.selectionStart ?? draft.value.length
  void record()
}
function submit() {
  if (props.disabled || voice.value) return
  if (recording.value) return stop(true)
  if (idle.value && draft.value.trim()) {
    discard()
    emit('send', draft.value)
  }
}
function requestCall() {
  try {
    if (localStorage.getItem(voiceNoticeKey.value) === 'seen') return startCall()
  } catch {
    // The notice can still be shown when browser storage is unavailable.
  }
  showVoiceNotice.value = true
}
function confirmVoiceNotice() {
  showVoiceNotice.value = false
  try {
    localStorage.setItem(voiceNoticeKey.value, 'seen')
  } catch {
    // This browser will show the notice again next time.
  }
  startCall()
}
function startCall() {
  if (!idle.value || props.disabled || voice.value) return
  discard()
  emit('expand')
  panel.value?.start(props.context)
}
function reset() {
  showVoiceNotice.value = false
  discard()
  panel.value?.end(true)
}
watch([voice, phase], () => emit('busy', voice.value || !idle.value))
watch(scope, reset)
watch(() => props.expanded, open => { if (!open) reset() })
onMounted(() => window.addEventListener('pagehide', reset))
onBeforeUnmount(() => {
  window.removeEventListener('pagehide', reset)
  reset()
  emit('busy', false)
})
</script>

<template>
  <form :data-defer-app-update="voice || !idle || !!retryClip || undefined" @submit.prevent="submit">
    <VoicePanel ref="panel" v-model:records="records" v-model:active="voice" :scope="scope" :expanded="expanded" />
    <div v-if="error" class="feedback" role="alert">
      {{ error }}
      <button v-if="retryClip" type="button" class="button small" :disabled="disabled" @click="retry">Retry dictation</button>
    </div>
    <div v-if="!idle" class="feedback" role="status">
      {{ recording ? 'Recording…' : phase === 'permission' ? 'Waiting for microphone…' : 'Transcribing…' }}
    </div>
    <div class="composer" data-touch-interactive>
      <AdvisorDraft ref="field" v-bind="$attrs" v-model="draft" :readonly="!idle || voice" />
      <button v-if="!voice" type="button" class="action mic" :class="{ capturing: !idle }"
        :aria-label="micLabel" :title="micLabel" :disabled="((disabled || !dictationEnabled) && idle) || phase === 'transcribing'" @click="toggleMic">
        <AppIcon v-if="idle" name="microphone" /><span v-else class="stop" />
      </button>
      <button v-if="voice" type="button" class="action end" aria-label="End voice" title="End voice" @click="panel?.end()">
        <AppIcon name="hangup" />
      </button>
      <button v-else-if="draft.trim() || recording" class="action" type="submit"
        :aria-label="recording ? 'Send' : sendLabel" title="Send" :disabled="disabled || (!idle && !recording)"
        @pointerdown.prevent>
        <AppIcon name="send" />
      </button>
      <button v-else type="button" class="action waveform" aria-label="Start voice chat" title="Start voice chat"
        :disabled="disabled || !idle" @click="requestCall"><AppIcon name="waveform" /></button>
    </div>
    <AppDialog v-if="showVoiceNotice" title="Voice chat" centered small @close="showVoiceNotice = false">
      <p>Sir Pennysworth speaks with an AI-generated voice.</p>
      <button type="button" class="button primary" @click="confirmVoiceNotice">Continue to voice chat</button>
    </AppDialog>
  </form>
</template>

<style scoped>
form { margin:0; min-width:0 }
.composer {
  display:flex;
  align-items:flex-end;
  padding-left:3px;
  border:1px solid color-mix(in srgb, var(--rose) 46%, var(--paper));
  border-radius:21px;
  background:var(--paper);
}
.composer:focus-within { border-color:var(--rose); box-shadow:0 0 0 2px var(--blush) }
.action {
  /* Keep the touch area larger than the painted circle. */
  display:grid;
  place-items:center;
  width:44px;
  height:44px;
  margin-block:-2px;
  padding:0;
  flex:none;
  border:0;
  border-radius:50%;
  background:transparent;
  color:white;
}
.action::before, .action > * { grid-area:1 / 1 }
.action::before {
  content:'';
  width:32px;
  height:32px;
  border-radius:50%;
  background:var(--rose);
}
.mic { padding-left:8px }
.end::before, .capturing::before { background:var(--danger) }
.action:enabled:active::before { background:var(--rose-dark) }
.action svg { width:18px; height:18px; stroke-width:2 }
.waveform svg { stroke-width:2.8 }
.stop { width:12px; height:12px; border-radius:2px; background:white }
.feedback { display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin:0 0 6px 10px; color:var(--rose-dark); font-size:14px }
.feedback button { min-height:44px }
@media (width > 700px) { .mic:not(.capturing) { display:none } }
</style>
