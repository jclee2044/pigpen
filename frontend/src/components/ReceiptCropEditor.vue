<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { adjustBounds, cropFile, fullPhoto, type CropBounds, type CropHandle, type CropSource } from '../lib/receiptCrop'
import type { ReceiptPhase } from '../lib/receiptProgress'
import PurchaseImageViewer from './PurchaseImageViewer.vue'
import ReceiptProgress from './ReceiptProgress.vue'

const props = defineProps<{
  source: CropSource
  reviewSrc?: string
  initial: CropBounds
  busy: boolean
  progress?: ReceiptPhase
  error: string
  online: boolean
}>()
const emit = defineEmits<{ cancel: []; apply: [file: File, bounds: CropBounds]; change: [] }>()
const dialog = ref<HTMLDialogElement>()
const enlarged = ref(false)
const stage = ref<HTMLDivElement>()
const preview = ref<HTMLCanvasElement>()
const selection = shallowRef(props.initial)
const fit = ref({ width: 0, height: 0 })
const ready = ref(false), encoding = ref(false), issue = ref('')
const locked = computed(() => encoding.value || props.busy)
const handles = [
  ['n', 'Top edge'], ['e', 'Right edge'], ['s', 'Bottom edge'], ['w', 'Left edge'],
  ['nw', 'Top left corner'], ['ne', 'Top right corner'], ['sw', 'Bottom left corner'], ['se', 'Bottom right corner'],
] as const
const box = computed(() => {
  const { left, top, right, bottom } = selection.value
  return { left: left * 100 + '%', top: top * 100 + '%', width: (right - left) * 100 + '%', height: (bottom - top) * 100 + '%' }
})
let original: HTMLImageElement | HTMLCanvasElement
let url: string | undefined, observer: ResizeObserver | undefined
let previousFocus: HTMLElement | null
let disposed = false
let drag: { id: number; handle: CropHandle; x: number; y: number; start: CropBounds } | undefined
// Mobile browsers can suppress the first synthetic click after a drag.
let tap: { button: HTMLButtonElement; x: number; y: number } | undefined
function startTap(event: TouchEvent) {
  const button = (event.target as Element).closest('button')
  const touch = event.touches[0]
  tap = button && touch && event.touches.length === 1 ? { button, x: touch.clientX, y: touch.clientY } : undefined
}
function endTap(event: TouchEvent) {
  const start = tap, touch = event.changedTouches[0]
  tap = undefined
  if (start && touch && !event.touches.length && Math.hypot(touch.clientX - start.x, touch.clientY - start.y) < 10) {
    event.preventDefault()
    start.button.click()
  }
}

function resize() {
  if (!stage.value || !preview.value) return
  const { width, height } = preview.value
  const scale = Math.min(stage.value.clientWidth / width, stage.value.clientHeight / height)
  fit.value = { width: width * scale, height: height * scale }
  drag = undefined
}

onMounted(async () => {
  previousFocus = document.activeElement as HTMLElement | null
  dialog.value!.showModal()
  try {
    if (props.source instanceof File) {
      const image = new Image()
      url = URL.createObjectURL(props.source)
      image.src = url
      await image.decode()
      if (disposed) return
      original = image
    } else original = props.source
    const canvas = preview.value!
    const scale = Math.min(1, 1800 / Math.max(original.width, original.height))
    canvas.width = Math.max(1, Math.round(original.width * scale))
    canvas.height = Math.max(1, Math.round(original.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error()
    ctx.drawImage(original, 0, 0, canvas.width, canvas.height)
    observer = new ResizeObserver(resize)
    observer.observe(stage.value!)
    resize()
    ready.value = true
  } catch {
    issue.value = 'Could not open this photo. Cancel and choose a different image.'
  }
})
onBeforeUnmount(() => {
  disposed = true
  observer?.disconnect()
  if (url) URL.revokeObjectURL(url)
  dialog.value?.close()
  previousFocus?.focus({ preventScroll: true })
})

function change(next: CropBounds) {
  if (locked.value) return
  selection.value = next
  issue.value = ''
  emit('change')
}
function down(event: PointerEvent, handle: CropHandle) {
  if (locked.value || drag || event.button !== 0) return
  const target = event.currentTarget as HTMLElement
  target.setPointerCapture(event.pointerId)
  drag = { id: event.pointerId, handle, x: event.clientX, y: event.clientY, start: selection.value }
}
function move(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return
  change(adjustBounds(drag.start, drag.handle, (event.clientX - drag.x) / fit.value.width, (event.clientY - drag.y) / fit.value.height))
}
function up(event: PointerEvent) {
  if (drag?.id === event.pointerId) drag = undefined
}
function keys(event: KeyboardEvent, handle: CropHandle) {
  if (!event.key.startsWith('Arrow')) return
  event.preventDefault()
  const step = event.shiftKey ? .05 : .005
  change(adjustBounds(selection.value, handle,
    event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0,
    event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0))
}
async function apply() {
  if (locked.value || !ready.value || !props.online) return
  encoding.value = true
  issue.value = ''
  try {
    const { left, top, right, bottom } = selection.value
    const unchanged = left === 0 && top === 0 && right === 1 && bottom === 1
    const file = unchanged && props.source instanceof File && props.source.size <= 10 * 1024 * 1024
      ? props.source : await cropFile(original, selection.value)
    if (!disposed) emit('apply', file, selection.value)
  } catch (error) {
    issue.value = error instanceof Error ? error.message : 'Could not crop this photo. Try again.'
  } finally { encoding.value = false }
}
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" aria-label="Adjust crop" class="crop-editor" @cancel.prevent="!locked && emit('cancel')">
      <header @touchstart.passive="startTap" @touchend="endTap" @touchcancel="tap = undefined">
        <button type="button" :disabled="locked" @click="emit('cancel')">Cancel</button>
        <h2>Adjust crop</h2>
        <div class="crop-tools">
          <button v-if="reviewSrc" type="button" aria-label="Enlarge receipt photo" :disabled="locked" @click="enlarged = true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
              <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6M7 10h6m-3-3v6" />
            </svg>
          </button>
          <button type="button" :disabled="locked || !ready" @click="change(initial)">Reset</button>
        </div>
      </header>
      <div ref="stage" class="crop-stage" data-touch-interactive @contextmenu.prevent
           @pointermove="move" @pointerup="up" @pointercancel="up" @lostpointercapture="up">
        <div class="crop-photo" :style="{ width: fit.width + 'px', height: fit.height + 'px' }">
          <canvas ref="preview" role="img" aria-label="Original receipt photo" />
          <template v-if="ready">
            <div class="crop-mask"><div :style="box" /></div>
            <div class="crop-box" :style="box">
              <button type="button" class="crop-move" aria-label="Move crop" :disabled="locked"
                      @pointerdown="down($event, 'move')" @keydown="keys($event, 'move')" />
              <button v-for="[handle, label] in handles" :key="handle" type="button" class="crop-handle"
                      :class="handle" :aria-label="label" :disabled="locked"
                      @pointerdown="down($event, handle)" @keydown="keys($event, handle)" />
            </div>
          </template>
        </div>
      </div>
      <footer @touchstart.passive="startTap" @touchend="endTap" @touchcancel="tap = undefined">
        <p v-if="issue || error" role="alert">{{ issue || error }}</p>
        <p v-else-if="!online" role="status">Reconnect to scan this crop.</p>
        <ReceiptProgress v-else-if="locked" class="crop-progress" compact :phase="progress ?? 'preparing'" />
        <p v-else>Drag an edge or corner to resize. Drag inside to move.</p>
        <div class="crop-actions">
          <button type="button" class="button" :disabled="locked || !ready" @click="change(fullPhoto)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5" /></svg>
            Full photo
          </button>
          <button type="button" class="button primary" :disabled="locked || !ready || !online" @click="apply">Apply &amp; rescan</button>
        </div>
      </footer>
    </dialog>
  </Teleport>
  <PurchaseImageViewer v-if="enlarged && reviewSrc" :src="reviewSrc" filename="Receipt photo" @close="enlarged = false" />
</template>

<style scoped>
.crop-editor{position:fixed;inset:0;margin:0;width:100%;height:100dvh;max-width:none;max-height:none;
  padding:0;border:0;border-radius:0;background:#211e20;color:#fff;overflow:hidden;overscroll-behavior:none}
.crop-editor[open]{display:grid;grid-template-rows:auto minmax(0,1fr) auto}
header{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:calc(8px + env(safe-area-inset-top)) 10px 8px}
header h2{margin:0;font-size:23px}
header button{justify-self:start;background:none;border:none;color:#fff;font-size:15px;padding:0 12px;min-height:44px}
.crop-tools{justify-self:end;display:flex;align-items:center}
.crop-tools button{display:grid;place-items:center;min-width:44px;padding:0 6px}
.crop-tools button:last-child{color:#ffc1d5;font-weight:700}
.crop-stage{position:relative;min-height:0;margin:24px max(24px,env(safe-area-inset-right)) 24px max(24px,env(safe-area-inset-left));touch-action:none;user-select:none;-webkit-touch-callout:none}
.crop-photo{position:absolute;inset:0;margin:auto}
canvas,.crop-mask{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.crop-mask{overflow:hidden}
.crop-mask div{position:absolute;box-shadow:0 0 0 100vmax #0a070999}
.crop-box{position:absolute;box-shadow:0 0 0 1.5px white,0 0 0 2.5px #0006}
.crop-box button{position:absolute;border:0;padding:0;background:none;touch-action:none;color:white}
.crop-box button:focus-visible{outline:3px solid #ffafcc;outline-offset:0}
.crop-move{inset:0;width:100%;height:100%;cursor:move}
.crop-move::before,.crop-move::after{content:"";position:absolute;pointer-events:none}
.crop-move::before{inset:0 33.33%;border-inline:1px solid #ffffff65}
.crop-move::after{inset:33.33% 0;border-block:1px solid #ffffff65}
.crop-handle{width:44px;height:44px;transform:translate(-50%,-50%);display:grid;place-items:center}
.crop-handle::before{content:"";display:block;background:#fff;border-radius:4px;box-shadow:0 1px 4px #0008}
.n,.s{left:50%;width:max(44px,calc(100% - 44px));cursor:ns-resize}
.e,.w{top:50%;height:max(44px,calc(100% - 44px));cursor:ew-resize}
.n::before,.s::before{width:28px;height:5px}
.e::before,.w::before{width:5px;height:28px}
.n,.nw,.ne{top:0}.s,.sw,.se{top:100%}.w,.nw,.sw{left:0}.e,.ne,.se{left:100%}
.nw,.se{cursor:nwse-resize}.sw,.ne{cursor:nesw-resize}
.nw::before,.ne::before,.sw::before,.se::before{width:14px;height:14px;border-radius:50%;border:2px solid white;background:#a94665}
footer{padding:0 16px calc(16px + env(safe-area-inset-bottom))}
footer p{margin:0 auto 14px;text-align:center;color:#eee4e7;font-size:13px;line-height:1.45}
footer [role=alert]{color:#ffc1d5}
.crop-progress{color:#fff;margin:0 auto 6px}
.crop-actions{display:grid;grid-template-columns:1fr 1.2fr;gap:10px;max-width:460px;margin:auto}
.crop-actions .button{padding-inline:6px;min-height:48px;font-size:14px}
.crop-actions .button:not(.primary){background:#ffffff0d;border-color:#ffffff50;color:white}
.crop-actions .primary{background:#a94665;border-color:#a94665}
@media(max-height:500px){
  header{padding-block:env(safe-area-inset-top) 0}
  footer{padding-bottom:max(6px,env(safe-area-inset-bottom))}
  footer p{margin-bottom:5px}
  .crop-actions .button{min-height:44px}
}
</style>
