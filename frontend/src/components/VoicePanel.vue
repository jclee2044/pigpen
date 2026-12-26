<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import type { ChatContext } from '../api/advisor'
import { voiceConnection, type VoiceLine } from '../lib/voiceConnection'
import { joinSpeech, saveVoice, voiceHistory, type VoiceRecord } from '../lib/voiceHistory'
import { syncAdvisorPurchase } from '../state/advisor'

const props = defineProps<{ scope: string; expanded: boolean }>()
const active = defineModel<boolean>('active', { required: true })
const audio = ref<HTMLAudioElement>()
const records = defineModel<VoiceRecord[]>('records', { required: true })
const status = ref<'Connecting…' | 'Connected' | 'Ending voice…' | ''>('')
const error = ref('')
const storageError = ref(false)
const blocked = ref(false)
let connection: ReturnType<typeof voiceConnection> | undefined
let current: VoiceRecord | undefined

function save() {
  if (!current?.lines.length) return
  void saveVoice(current).catch(() => { storageError.value = true })
}

function append(line: VoiceLine) {
  if (!current || joinSpeech(current.lines, line)) return
  save()
  current.lines.push(line)
  if (line.speaker === 'PigPen lookup') save()
}

function start(context: ChatContext) {
  if (!audio.value || connection) return
  error.value = ''
  blocked.value = false
  status.value = 'Connecting…'
  active.value = true
  connection = voiceConnection(context, audio.value, {
    connected(id) {
      status.value = 'Connected'
      records.value.push({ id, scope: props.scope, started: Date.now(), lines: [] })
      current = records.value.at(-1)
    },
    line: append,
    purchaseSaved: syncAdvisorPurchase,
    playbackBlocked() { blocked.value = true },
    closed(message) {
      save()
      current = undefined
      connection = undefined
      active.value = false
      blocked.value = false
      status.value = ''
      error.value = message || ''
    },
  })
  void connection.connect()
}

function end(leaving = false) {
  if (connection) {
    status.value = 'Ending voice…'
    connection.end(leaving)
  }
  if (leaving) error.value = ''
}
defineExpose({ start, end })

watch(() => props.scope, async (scope, _, cleanup) => {
  end(true)
  records.value = []
  storageError.value = false
  let cancelled = false
  cleanup(() => { cancelled = true })
  try {
    const previous = await voiceHistory(scope)
    if (!cancelled) records.value.unshift(...previous)
  } catch {
    if (!cancelled) storageError.value = true
  }
}, { immediate: true })
onBeforeUnmount(() => end(true))
</script>

<template>
  <audio ref="audio" autoplay playsinline />
  <p v-if="error" class="notice error" role="alert">{{ error }}</p>
  <div v-if="active" class="controls">
    <span class="status" role="status">
      <span v-if="status === 'Connected'" class="connected-dot" aria-hidden="true" />
      {{ status }}
    </span>
    <button v-if="blocked" type="button" @click="audio?.play().then(() => blocked = false).catch(() => blocked = true)">Play audio</button>
  </div>
  <small v-if="expanded && storageError">Voice history can’t be saved on this device.</small>
</template>

<style scoped>
.controls { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; margin:0 8px 6px; font-size:13px; color:var(--muted) }
.status { display:inline-flex; align-items:center; gap:6px }
.connected-dot { width:7px; height:7px; border-radius:50%; background:var(--success-ink) }
.controls button { min-height:44px; color:var(--rose-dark); font-weight:600; border:0; background:none; padding:0 4px }
</style>
