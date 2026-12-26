<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import type { ReceiptPhase } from '../lib/receiptProgress'
import reader from '../../../assets/mobile/states/receipt-reader.svg?no-inline'
import sender from '../../../assets/mobile/states/receipt-sending.svg?no-inline'
import filer from '../../../assets/mobile/states/receipt-saving.svg?no-inline'

defineProps<{ phase: ReceiptPhase; compact?: boolean; paused?: boolean }>()
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
const reducedMotion = ref(motionPreference.matches)
function updateMotion(event: MediaQueryListEvent) { reducedMotion.value = event.matches }
onMounted(() => motionPreference.addEventListener('change', updateMotion))
onUnmounted(() => motionPreference.removeEventListener('change', updateMotion))

const stages: Record<ReceiptPhase, { label: string; image: string }> = {
  preparing: { label: 'Preparing photo…', image: sender },
  sending: { label: 'Sending photo…', image: sender },
  queued: { label: 'Waiting to read receipt…', image: sender },
  reading: { label: 'Reading receipt…', image: reader },
  applying: { label: 'Finishing crop…', image: filer },
  saving: { label: 'Saving purchase…', image: filer },
}
</script>

<template>
  <div class="receipt-progress" :class="{ compact }" :data-phase="phase" role="status" aria-live="polite">
    <img :src="stages[phase].image + (!reducedMotion && !paused && phase !== 'queued' ? '#active' : '')"
      alt="" width="240" height="168" />
    <span>{{ stages[phase].label }}</span>
  </div>
</template>

<style scoped>
.receipt-progress{display:grid;justify-items:center;gap:2px;padding:4px 0 8px;text-align:center;font-size:14px;font-weight:700}
.receipt-progress img{display:block;width:140px;max-width:100%;height:auto}
.receipt-progress.compact{display:flex;align-items:center;justify-content:center;gap:8px;padding:0;font-size:13px;font-weight:400}
.receipt-progress.compact img{width:64px;flex:none}
</style>
