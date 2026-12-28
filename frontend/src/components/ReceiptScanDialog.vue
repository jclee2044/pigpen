<script setup lang="ts">
import { uploadPhoto } from '../api/photoUpload'
import { computed, ref, shallowRef, onUnmounted, watch } from 'vue'
import { getScan, uploadScan, type ReceiptScan } from '../api/receipts'
import { activeUser, state, mutate, message, PendingSubmissionError } from '../state/household'
import { fullPhoto, type CropBounds, type CropSource } from '../lib/receiptCrop'
import { scanPhase, type ReceiptPhase } from '../lib/receiptProgress'
import AppDialog from './AppDialog.vue'
import ReceiptCamera from './ReceiptCamera.vue'
import ReceiptCropEditor from './ReceiptCropEditor.vue'
import ReceiptPhotoPreview from './ReceiptPhotoPreview.vue'
import ReceiptProgress from './ReceiptProgress.vue'
import PurchaseForm from './PurchaseForm.vue'

const emit = defineEmits<{ close: [] }>()
const actor = activeUser.value?.id ?? ''
const scan = ref<ReceiptScan>(), file = ref<File>(), error = ref(''), busy = ref(false)
const scanProgress = computed(() => scan.value && scanPhase(scan.value.status))
const preview = ref<string>()
watch(file, (photo, _, onCleanup) => {
  const url = photo && URL.createObjectURL(photo)
  preview.value = url
  if (url) onCleanup(() => URL.revokeObjectURL(url))
})
const original = shallowRef<CropSource>(), bounds = shallowRef(fullPhoto)
const editing = ref(false), cropError = ref('')
const cropProgress = ref<ReceiptPhase>()
const showingCapture = ref(false)
let captureTimer: ReturnType<typeof setTimeout> | undefined
let id = '', time = '', timer: ReturnType<typeof setTimeout> | undefined, disposed = false
let replacement: { photo: File; id: string; time: string } | undefined
watch(() => state.selectedId, () => emit('close'))
onUnmounted(() => { disposed = true; clearTimeout(timer); clearTimeout(captureTimer); releaseOriginal() })

function releaseOriginal() {
  if (original.value instanceof HTMLCanvasElement) original.value.width = original.value.height = 0
  original.value = undefined
  replacement = undefined
}
// Check short scans promptly, then keep the existing long-running cadence.
const pollDelay = (attempt: number, interval: number) => Math.min(500 * (attempt + 1), interval)
async function poll(attempt = 0) {
  const current = scan.value
  if (disposed || !current) return
  try {
    const result = await getScan(current.id)
    if (disposed || scan.value !== current) return
    scan.value = result
    error.value = ''
  } catch (e) {
    if (disposed || scan.value !== current) return
    error.value = message(e)
  }
  if (scan.value && ['queued', 'processing'].includes(scan.value.status))
    timer = setTimeout(() => void poll(attempt + 1), pollDelay(attempt, 1500))
}
function choose(photo: File, source: CropSource = photo, selection = fullPhoto) {
  original.value = source
  bounds.value = selection
  file.value = photo
  id = crypto.randomUUID()
  time = new Date().toISOString()
  error.value = ''
  void upload()
}
function acceptPhoto(photo: File, source?: HTMLCanvasElement, selection?: CropBounds, feedback = false) {
  if (feedback) {
    // Keep the captured frame on screen while the upload starts.
    showingCapture.value = true
    captureTimer = setTimeout(() => { showingCapture.value = false }, 180)
  }
  choose(photo, source, selection)
}
function manual(frame: HTMLCanvasElement, selection: CropBounds) {
  original.value = frame
  bounds.value = selection
}
function retake() {
  clearTimeout(timer)
  releaseOriginal()
  scan.value = undefined
  file.value = undefined
  error.value = ''
}
async function upload() {
  if (!file.value || busy.value) return
  if (!state.online) { error.value = 'Reconnect to scan, then retry.'; return }
  busy.value = true
  error.value = ''
  try {
    scan.value = await uploadPhoto(file.value, async photo => {
      if (disposed || activeUser.value?.id !== actor) throw new Error('Scan closed.')
      file.value = photo
      return uploadScan(photo, actor, id, time)
    })
    await poll()
  }
  catch (e) { error.value = message(e) }
  finally { busy.value = false }
}
async function action(kind: 'receipt.retry' | 'receipt.cancel', takeAgain = false) {
  if (!scan.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    clearTimeout(timer)
    await mutate(kind, { expected_revision: scan.value.revision }, scan.value.id)
    if (kind === 'receipt.cancel') {
      if (takeAgain) retake()
      else emit('close')
    } else await poll()
  } catch (e) { error.value = message(e); await poll() }
  finally { busy.value = false }
}
function resetCropAttempt() {
  cropError.value = ''
  replacement = undefined
}
function cancelCrop() {
  editing.value = false
  resetCropAttempt()
}
async function applyCrop(photo: File, selection: CropBounds) {
  if (disposed || busy.value || !original.value || activeUser.value?.id !== actor) return
  if (!scan.value) {
    editing.value = false
    choose(photo, original.value, selection)
    return
  }
  // Keep the current review mounted and usable if the new image fails.
  // Replaying an unchanged selection after a network error uses the same bytes and ID.
  const previous = scan.value
  replacement ??= { photo, id: crypto.randomUUID(), time: new Date().toISOString() }
  const attempt = replacement
  busy.value = true
  cropProgress.value = 'sending'
  cropError.value = ''
  try {
    let next = await uploadScan(attempt.photo, actor, attempt.id, attempt.time)
    const deadline = Date.now() + 60000
    let checks = 0
    while (next.status === 'queued' || next.status === 'processing') {
      cropProgress.value = scanPhase(next.status)
      if (Date.now() > deadline) throw new Error('Still reading this crop. Apply again to check progress.')
      await new Promise(resolve => setTimeout(resolve, pollDelay(checks++, 1200)))
      if (disposed) return
      next = await getScan(attempt.id)
    }
    if (disposed || activeUser.value?.id !== actor) return
    if (next.status !== 'ready') {
      replacement = undefined
      cropError.value = next.error || 'Could not read this crop. Try adjusting the edges.'
      if (next.status === 'failed') await mutate('receipt.cancel', { expected_revision: next.revision }, next.id)
      return
    }
    cropProgress.value = 'applying'
    try {
      await mutate('receipt.cancel', { expected_revision: previous.revision }, previous.id)
    } catch (e) {
      // A lost response may already have canceled the previous scan. The
      // durable queue owns that retry. Never return to a possibly stale form.
      if (!(e instanceof PendingSubmissionError)) throw e
      state.notice = 'The new crop is ready. Cancellation of the earlier scan is pending.'
    }
    if (disposed) return
    file.value = attempt.photo
    bounds.value = selection
    scan.value = next
    editing.value = false
    resetCropAttempt()
    error.value = ''
  } catch (e) { cropError.value = message(e) }
  finally { busy.value = false; cropProgress.value = undefined }
}
</script>
<template>
  <ReceiptCamera v-if="!original || showingCapture" @close="emit('close')" @photo="acceptPhoto" @manual="manual" />
  <PurchaseForm v-else-if="scan?.status === 'ready'" :receipt="scan" :receipt-preview="preview" @adjust-crop="editing = true" @retake="retake" @close="emit('close')" />
  <AppDialog v-else centered prevent-selection title="Scan receipt" @close="emit('close')">
    <ReceiptPhotoPreview v-if="!busy && (!scan || scan.status === 'failed')" :src="file ?? original" :bounds="bounds" @adjust="editing = true" />
    <p v-if="error" class="notice error" role="alert">{{ error }}</p>
    <template v-if="scan">
      <ReceiptProgress v-if="scanProgress" :phase="scanProgress" :paused="!!error || !state.online" />
      <p v-else role="status">{{ scan.status === 'confirmed' ? 'This receipt has already been saved.' : scan.error ?? 'Scan canceled.' }}</p>
      <div v-if="scan.status === 'failed'" class="scan-options">
        <button class="button" :disabled="busy || !state.online" @click="action('receipt.cancel', true)">Retake photo</button>
        <button class="button" :disabled="busy || !state.online" @click="action('receipt.retry')">Retry scan</button>
      </div>
      <button v-if="scan.status !== 'confirmed'" class="button scan-cancel" :disabled="busy || !state.online" @click="action('receipt.cancel')">Cancel</button>
    </template>
    <template v-else-if="file">
      <ReceiptProgress v-if="busy" phase="sending" :paused="!state.online" />
      <p v-if="!state.online" class="notice">Reconnect to scan. You can still add a purchase manually.</p>
      <div v-if="!busy" class="scan-options">
        <button class="button primary" :disabled="!state.online" @click="upload">Retry scan</button>
        <button class="button" @click="retake">Retake photo</button>
      </div>
    </template>
    <template v-else>
      <p role="status">Couldn’t find the receipt edges. Tap the photo to set the corners.</p>
      <button class="button" @click="retake">Retake photo</button>
    </template>
  </AppDialog>
  <ReceiptCropEditor v-if="editing && original" :source="original" :initial="bounds" :busy="busy" :progress="cropProgress" :online="state.online"
    :review-src="scan?.status === 'ready' ? preview : undefined" :error="cropError"
    @change="resetCropAttempt" @cancel="cancelCrop" @apply="applyCrop" />
</template>
<style scoped>
.scan-options{display:grid;gap:8px}
.scan-cancel{display:block;width:100%;margin-top:16px}
</style>
