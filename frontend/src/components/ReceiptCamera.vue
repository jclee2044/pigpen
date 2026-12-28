<script setup lang="ts">
import { photoTypes } from '../lib/libraryPhoto'
import { computed,onMounted,onUnmounted,ref,watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { drawPaper, findReceiptPhoto, paperSection, straightenPhoto, uprightPaper } from '../lib/receiptPaper'
import { LongReceiptCapture } from '../lib/longReceiptCapture'
import {inspectReceipt,SteadyReceipt,receiptCrop,receiptPreviewSize} from '../lib/receiptCapture'
import { detectedBounds, type CropBounds } from '../lib/receiptCrop'

const emit=defineEmits<{close:[];photo:[file:File, original?:HTMLCanvasElement, bounds?:CropBounds, feedback?:boolean];manual:[original:HTMLCanvasElement, bounds:CropBounds]}>()
const dialog=ref<HTMLDialogElement>(),video=ref<HTMLVideoElement>(),library=ref<HTMLInputElement>()
const zoom=ref(1)
let monitor:ReturnType<typeof setInterval>|undefined,picking=false
const steady=new SteadyReceipt(),autoStatus=ref('Fit receipt inside the frame')
const preview=document.createElement('canvas');preview.width=360;preview.height=480
let sweep: LongReceiptCapture | undefined
let holdTimer: ReturnType<typeof setTimeout> | undefined
type ShutterPress = number | `touch-${number}` | 'keyboard'
let press: ShutterPress | undefined
let frameCallback: number | undefined, lastSample = 0, lastVideoTime = -1, lastFreshFrame = 0
const stripPreview = ref<HTMLCanvasElement>()
const holding = ref(false), sectionCount = ref(0), sweepStatus = ref('')
const captureStill = ref<HTMLCanvasElement>(), photoCaptured = ref(false), cornerPulse = ref(0)
let lastCornerPulse = -Infinity
function pulseCorners(singlePhoto = false) {
 const now = performance.now()
 if (!singlePhoto && now - lastCornerPulse < 420) return
 lastCornerPulse = now
 cornerPulse.value++
}
watch(sectionCount, (count, previous) => { if (count > previous) pulseCorners() })
const scanningLong = computed(() => holding.value || sectionCount.value > 0)
function resetSweep() {
 stopSampling()
 press = undefined
 holding.value = false
 sweep?.dispose()
 sweep = undefined
 sectionCount.value = 0
 sweepStatus.value = ''
 steady.reset()
}
function stopSampling() {
 clearTimeout(holdTimer)
 if (frameCallback !== undefined) video.value?.cancelVideoFrameCallback?.(frameCallback)
 frameCallback = undefined
}
function visibleCrop(camera: HTMLVideoElement) {
 // Measure the clipping pane, since the video itself is transformed by zoom.
 const pane = camera.parentElement?.getBoundingClientRect()
 if (!pane?.width || !pane.height || !camera.videoWidth || !camera.videoHeight) return
 return receiptCrop(camera.videoWidth, camera.videoHeight, pane, zoom.value)
}
function sizePreview(crop: ReturnType<typeof receiptCrop>) {
 const size = receiptPreviewSize(crop.width, crop.height)
 if (preview.width === size.width && preview.height === size.height) return
 preview.width = size.width
 preview.height = size.height
 steady.reset()
}
function sampleSweep(finish = false) {
 const camera = video.value
 const crop = camera && visibleCrop(camera)
 if (!camera || !crop || !sweep) return 'Wait for the camera and try again.'
 try {
  const before = sweep.count
  const issue = sweep.sample(camera, crop, finish)
  if (holding.value || finish) sectionCount.value = sweep.count
  if (before !== sweep.count && stripPreview.value) {
   sweep.drawPreview(stripPreview.value)
  }
  return issue
 } catch {
  return 'Could not capture this section. Start over and try again.'
 }
}
function captureGuidance() {
 const issue = sampleSweep()
 if (sweep?.bottomVisible) return 'Bottom in view. Release to finish.'
 if (issue) return sweep?.count ? `Preview paused. ${issue}` : issue
 return 'Move slowly down, keeping the last captured lines in view.'
}
function sampleMotion(now: number, freshFrame = false) {
 if (press === undefined || !sweep || document.hidden || now-lastSample < 95) return
 lastSample = now
 const videoTime = video.value?.currentTime ?? -1
 if (freshFrame || videoTime !== lastVideoTime) {
  lastVideoTime = videoTime
  lastFreshFrame = now
 }
 if (now-lastFreshFrame > 1500) {
  sweepStatus.value = 'Camera preview paused. Release to review the captured sections.'
  return
 }
 sweepStatus.value = captureGuidance()
}
function scheduleFrame() {
 const v = video.value
 if (press === undefined || !v?.requestVideoFrameCallback) return
 frameCallback = v.requestVideoFrameCallback(now => {
  frameCallback = undefined
  sampleMotion(now, true)
  scheduleFrame()
 })
}
function beginPress(id: ShutterPress) {
 if (press !== undefined || capturing.value || !ready.value) return false
 press = id
 steady.reset()
 const resuming = sectionCount.value > 0
 sweep ??= new LongReceiptCapture()
 // Remember the top on contact, even if the hand begins moving immediately.
 lastSample = lastFreshFrame = performance.now()
 lastVideoTime = video.value?.currentTime ?? -1
 sweepStatus.value = captureGuidance()
 scheduleFrame()
 const activate = () => {
  holding.value = true
  sectionCount.value = sweep?.count ?? 0
 }
 if (resuming) activate()
 else {
  sectionCount.value = 0 // Keep the single-photo UI until this becomes a hold.
  holdTimer = setTimeout(activate, 320)
 }
 return true
}
function interruptPress() {
 if (press === undefined) return
 stopSampling()
 press = undefined
 if (holding.value && sweep?.count) {
  sectionCount.value = sweep.count
  holding.value = false
  sweepStatus.value = 'Scan paused. Finish now or hold the shutter to continue.'
 } else resetSweep()
}
async function endPress(id: ShutterPress) {
 if (id !== press) return
 press = undefined
 stopSampling()
 if (!holding.value) {
  resetSweep()
  await capture()
  return
 }
 holding.value = false
 // The accepted frame already includes the bottom edge. At finger-up the
 // camera may see only the table, or the phone may have tilted away.
 if (sweep?.bottomVisible) return finishSweep()
 const stalled = performance.now()-lastFreshFrame > 1500 && video.value?.currentTime === lastVideoTime
 const issue = stalled ? 'Wait for the live camera to move.' : sampleSweep(true)
 if (issue) {
  if (stalled) error.value = 'The camera stopped updating. Finish the scan or restart the camera to continue.'
  sweepStatus.value = sectionCount.value ? 'Last view skipped. Tap Finish scan to use the preview, or hold the shutter to add more.' : issue
  if (!sectionCount.value) { sweep?.dispose(); sweep = undefined }
  return
 }
 return finishSweep()
}
async function finishSweep() {
 const currentSweep = sweep
 if (!currentSweep?.count || capturing.value || press !== undefined || disposed) return
 const attempt = generation
 capturing.value = true
 sweepStatus.value = 'Joining receipt…'
 try {
  const photo = await currentSweep.photo()
  if (!disposed && attempt === generation) { stop(); emit('photo', photo) }
  else if (!disposed) sweepStatus.value = 'Scan paused. Finish now or hold the shutter to continue.'
 } catch {
  sweepStatus.value = 'Could not join the receipt. Tap Finish scan to retry.'
 } finally { capturing.value = false }
}
function shutterDown(event: PointerEvent) {
 if ((event.pointerType === 'touch' && 'ontouchstart' in window) || event.button !== 0 || !beginPress(event.pointerId)) return
 ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}
// Claim the native touchstart so a sustained press stays with the shutter
// while the camera moves. Touchend still targets the original element.
function touchDown(event: TouchEvent) {
 const touch = event.changedTouches[0]
 if (touch && event.touches.length === 1) beginPress(`touch-${touch.identifier}`)
}
function touchUp(event: TouchEvent, canceled = false) {
 for (const touch of Array.from(event.changedTouches)) {
  const id = `touch-${touch.identifier}` as const
  if (id !== press) continue
  if (canceled) interruptPress()
  else void endPress(id)
 }
}
function keyDown(event: KeyboardEvent) {
 if (event.key !== ' ' && event.key !== 'Enter') return
 event.preventDefault()
 if (!event.repeat) beginPress('keyboard')
}
function keyUp(event: KeyboardEvent) {
 if (event.key !== ' ' && event.key !== 'Enter') return
 event.preventDefault()
 void endPress('keyboard')
}
function monitorReceipt(){
 if (press !== undefined || scanningLong.value) {
  // Fallback for browsers without video-frame callbacks and streams that
  // stop delivering callbacks while a finger is held on the screen.
  if (video.value && performance.now()-lastSample > 180) sampleMotion(performance.now())
  return
 }
 if(!ready.value||!video.value||capturing.value||picking||document.hidden||points.size){steady.reset();return}
 try{
  const ctx=preview.getContext('2d',{willReadFrequently:true});if(!ctx)return
  const v=video.value,crop=visibleCrop(v)
  if (!crop) { steady.reset(); return }
  sizePreview(crop)
  ctx.drawImage(v,crop.x,crop.y,crop.width,crop.height,0,0,preview.width,preview.height)
  const frame=inspectReceipt(ctx.getImageData(0,0,preview.width,preview.height).data,preview.width,preview.height)
  if(frame)sweepStatus.value=''
  autoStatus.value=!frame?'Fit receipt inside the frame':!frame.sharp?'Hold still for a clear photo':'Hold steady'
  if(steady.update(frame,performance.now())){steady.reset();void capture(false)}
 }catch{steady.reset()}
}
function openLibrary(){picking=true;steady.reset();library.value?.click()}
function loaded(){if(video.value?.videoWidth){
 steady.reset();ready.value=true
}}
const points=new Map<number,{x:number;y:number}>()
function setZoom(value:number){if(press!==undefined||scanningLong.value)return;steady.reset();zoom.value=Math.max(1,Math.min(4,value))}
function pointerDown(e:PointerEvent){
 if(e.pointerType==='mouse'&&e.button!==0)return
 ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
 points.set(e.pointerId,{x:e.clientX,y:e.clientY})
}
function pointerMove(e:PointerEvent){
 if(!points.has(e.pointerId))return
 const before=[...points.values()]
 points.set(e.pointerId,{x:e.clientX,y:e.clientY})
 const after=[...points.values()]
 if(before.length===2&&after.length===2){
  const oldDistance=Math.hypot(before[0]!.x-before[1]!.x,before[0]!.y-before[1]!.y)
  if(oldDistance>0)setZoom(zoom.value*Math.hypot(after[0]!.x-after[1]!.x,after[0]!.y-after[1]!.y)/oldDistance)
 }
}
function pointerUp(e:PointerEvent){points.delete(e.pointerId)}
function preventGesture(e:Event){e.preventDefault()}
const error=ref(''),ready=ref(false),capturing=ref(false)
let stream:MediaStream|undefined,disposed=false,generation=0
function stop(){
 interruptPress();generation++;points.clear();steady.reset()
 stream?.getTracks().forEach(track=>track.stop())
 stream=undefined;ready.value=false
 if(video.value)video.value.srcObject=null
}
async function start(){
 stop();error.value=''
 const attempt=generation
 try{
  if(!navigator.mediaDevices?.getUserMedia)throw new Error('unavailable')
  const constraints:MediaTrackConstraints & {resizeMode:string}={facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1920},resizeMode:'none'}
  const camera=await navigator.mediaDevices.getUserMedia({audio:false,video:constraints})
  if(disposed||attempt!==generation){camera.getTracks().forEach(track=>track.stop());return}
  stream=camera
  if(video.value){video.value.srcObject=camera;await video.value.play()}
 }catch{
  if(disposed||attempt!==generation)return
  stop();error.value='Camera unavailable. Allow camera access or choose a photo.'
 }
}
function pickerCanceled(){picking=false;steady.reset();if(!stream&&!document.hidden)void start()}
function cancelDialog(event:Event){if(event.target===dialog.value)emit('close')}
function select(event:Event){
 picking=false;steady.reset()
 const input=event.target as HTMLInputElement
 const photo=input.files?.[0]
 if(photo){stop();emit('photo',photo)}
 input.value=''
}
function displayCapture(frame: HTMLCanvasElement) {
 const still = captureStill.value
 const context = still?.getContext('2d')
 if (!still || !context) return false
 const scale = Math.min(1, 560 / Math.max(frame.width, frame.height))
 still.width = Math.max(1, Math.round(frame.width * scale))
 still.height = Math.max(1, Math.round(frame.height * scale))
 context.drawImage(frame, 0, 0, still.width, still.height)
 photoCaptured.value = true
 pulseCorners(true)
 return true
}
async function capture(manual = true) {
 const camera = video.value
 if (!ready.value || !camera || capturing.value) return
 const crop = visibleCrop(camera)
 if (!crop) return
 capturing.value = true
 const attempt = generation
 const original = document.createElement('canvas')
 const frame = crop.x === 0 && crop.y === 0 ? original : document.createElement('canvas')
 let handedOff = false
 let photo: HTMLCanvasElement | undefined
 try {
  // Freeze one exposure so a moving phone cannot shift the paper between
  // detecting its edges and cropping the full-resolution photograph.
  original.width = camera.videoWidth
  original.height = camera.videoHeight
  const view = {
   left: crop.x / original.width, right: (crop.x + crop.width) / original.width,
   top: crop.y / original.height, bottom: (crop.y + crop.height) / original.height,
  }
  sizePreview(crop)
  const full = original.getContext('2d')
  const small = preview.getContext('2d', {willReadFrequently:true})
  if (!full || !small) throw new Error('Camera frame unavailable')
  full.drawImage(camera, 0, 0)
  if (frame !== original) {
   frame.width = Math.round(crop.width)
   frame.height = Math.round(crop.height)
   const ctx = frame.getContext('2d')
   if (!ctx) throw new Error('Camera frame unavailable')
   ctx.drawImage(original, crop.x, crop.y, crop.width, crop.height, 0, 0, frame.width, frame.height)
  }
  small.drawImage(frame, 0, 0, preview.width, preview.height)
  const pixels = small.getImageData(0, 0, preview.width, preview.height)
  const paper = findReceiptPhoto(pixels.data, pixels.width, pixels.height)
  if (!paper) {
   if (manual) {
    stop()
    handedOff = true
    emit('manual', original, view)
    return
   }
   sweepStatus.value = 'Center the receipt so its edges are visible. Use a contrasting surface.'
   return
  }
  photo = straightenPhoto(frame, paper)
  if (!photo) {
   const pose = uprightPaper(paper)
   // Give rotated, low-resolution print a finer raster before JPEG encoding.
   // At native size a one-pixel stroke can disappear between output pixels.
   if (pose.b !== 0) {
    const scale = Math.max(1, Math.min(2, 480 / Math.max(frame.width, frame.height)))
    pose.a *= scale
    pose.b *= scale
   }
   const section = paperSection(paper, frame.width, frame.height, pose)
   const source = {x:0, y:0, width:frame.width, height:frame.height}
   photo = drawPaper(frame, source, frame.width, frame.height, pose, section, section.right-section.left)
  }
  const cropped = photo
  const blob = await new Promise<Blob|null>(resolve => cropped.toBlob(resolve, 'image/jpeg', .92))
  if (!blob) throw new Error('JPEG encoding failed')
  if (!disposed && attempt === generation) {
   const feedback = displayCapture(frame)
   stop()
   handedOff = true
   emit('photo', new File([blob], 'receipt.jpg', {type:'image/jpeg'}), original, detectedBounds(paper, view), feedback)
  }
 } catch {
  error.value = 'Could not take the photo. Try again or choose an existing photo.'
 } finally {
  if (!handedOff) original.width = original.height = 0
  if (frame !== original) frame.width = frame.height = 0
  if (photo) photo.width = photo.height = 0
  capturing.value = false
 }
}
function visibility(){if(document.hidden)stop();else if(!disposed&&!photoCaptured.value)void start()}
onMounted(()=>{dialog.value?.addEventListener('gesturestart',preventGesture,{passive:false});dialog.value?.addEventListener('gesturechange',preventGesture,{passive:false});dialog.value?.showModal();void start();monitor=setInterval(monitorReceipt,250);document.addEventListener('visibilitychange',visibility)})
onUnmounted(()=>{disposed=true;clearInterval(monitor);stop();resetSweep();document.removeEventListener('visibilitychange',visibility)})
</script>

<template>
 <Teleport to="body">
  <dialog ref="dialog" class="receipt-camera" aria-label="Scan receipt" @cancel.prevent="cancelDialog">
   <div class="camera-viewfinder" data-touch-interactive @pointerdown="pointerDown" @pointermove="pointerMove" @pointerup="pointerUp" @pointercancel="pointerUp" @lostpointercapture="pointerUp" @wheel.prevent="e=>setZoom(zoom*Math.exp(-e.deltaY*.002))">
    <div class="camera-frame">
     <video ref="video" autoplay muted playsinline aria-label="Receipt camera preview" :style="{transform:'scale('+zoom+')'}" @loadeddata="loaded" @resize="loaded" />
     <canvas v-show="photoCaptured" ref="captureStill" class="capture-still" aria-hidden="true" />
     <svg v-if="ready || photoCaptured" :key="cornerPulse" class="camera-corners" :class="{ pulse: cornerPulse }"
       viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path d="M1 9V1h8m82 0h8v8M1 91v8h8m82 0h8v-8" vector-effect="non-scaling-stroke" />
     </svg>
    </div>
    <div class="panorama-viewport">
     <div v-if="!sectionCount" class="empty-preview"><AppIcon name="receipt" />Scan preview</div>
     <canvas v-show="sectionCount" ref="stripPreview" class="scan-strip" role="img" aria-label="Captured receipt so far" />
    </div>
    <p v-if="ready || sectionCount || photoCaptured" class="auto-capture-status" role="status"><strong v-if="sectionCount">{{ sectionCount }} {{ sectionCount === 1 ? 'section' : 'sections' }} captured · </strong>{{photoCaptured ? 'Photo captured' : sweepStatus || autoStatus}}</p>
   </div>
   <div class="camera-heading"><h2>Scan receipt</h2><button type="button" class="camera-button" aria-label="Close dialog" @click="emit('close')"><AppIcon name="close" /></button></div>
   <div v-if="error" class="camera-error" role="alert"><p>{{error}}</p><button type="button" class="button" @click="start">Try camera again</button></div>
   <div class="camera-zoom" aria-label="Camera zoom">
    <button v-for="level in [1,2,3]" :key="level" type="button" :disabled="scanningLong || photoCaptured" :aria-label="'Camera zoom '+level+'x'" :aria-pressed="Math.abs(zoom-level)<.05" @click="setZoom(level)">{{level}}×</button>
    <label class="sr-only" for="camera-zoom-range">Camera zoom</label><input id="camera-zoom-range" type="range" :disabled="scanningLong || photoCaptured" min="1" max="4" step=".1" :value="zoom" @input="e=>setZoom(Number((e.target as HTMLInputElement).value))" />
    <output>{{zoom.toFixed(1)}}×</output>
   </div>
   <div class="camera-controls">
    <button v-if="sectionCount && !holding" type="button" class="button" :disabled="capturing" @click="resetSweep">Start over</button>
    <button v-else type="button" :disabled="holding || capturing || photoCaptured" class="camera-button library-button" aria-label="Choose existing photo" @click="openLibrary"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3" /><circle cx="8" cy="8" r="2" /><path d="m3 18 6-6 4 4 3-4 5 6" /></svg></button>
    <button type="button" class="shutter" :class="{holding}" aria-label="Take receipt photo" aria-describedby="shutter-hint" :disabled="!ready||capturing"
      @pointerdown="shutterDown" @pointerup="endPress($event.pointerId)" @pointercancel="press === $event.pointerId && interruptPress()" @lostpointercapture="press === $event.pointerId && interruptPress()"
      @touchstart.prevent="touchDown" @touchmove.prevent @touchend.prevent="touchUp($event)" @touchcancel="touchUp($event,true)"
      @keydown="keyDown" @keyup="keyUp" @blur="press === 'keyboard' && interruptPress()" @contextmenu.prevent @click="e => { if (e.detail === 0 && !scanningLong) capture() }"><span /></button>
    <span id="shutter-hint" class="shutter-hint" :class="{ 'sr-only': sectionCount && !holding }">{{ holding ? 'Release to finish' : sectionCount ? 'Hold to continue' : 'Hold to scan a long receipt' }}</span>
    <button v-if="sectionCount && !holding" class="button primary finish-scan" type="button" :disabled="capturing" @click="finishSweep">Finish scan</button>
   </div>
   <input ref="library" hidden type="file" aria-label="Or choose an image" :accept="photoTypes" @change="select" @cancel.stop="pickerCanceled" />
  </dialog>
 </Teleport>
</template>

<style scoped>
.receipt-camera{-webkit-user-select:none;user-select:none;position:fixed;inset:0;width:100%;height:100%;height:100dvh;max-width:none;max-height:none;margin:0;padding:0;border:0;border-radius:0;background:var(--page);color:var(--ink);overflow:hidden;touch-action:none;overscroll-behavior:none}
.receipt-camera[open]{display:grid;grid-template-rows:auto minmax(0,1fr) auto auto}
.receipt-camera input[hidden]{display:none}
.camera-viewfinder{grid-row:2;display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr) 60px;gap:clamp(4px,1.5vw,12px);padding:10px 8px 4px;background:#282225;min-height:0;overflow:hidden;touch-action:none}
.camera-frame,.panorama-viewport{min-width:0;min-height:0;height:100%}
.panorama-viewport{pointer-events:none}
.empty-preview{display:grid;place-content:center;justify-items:center;gap:6px;height:min(100%,160px);border:1px dashed #ffffff65;border-radius:6px;color:#f6e9ee;font-size:12px}
.empty-preview svg{width:26px;height:26px}
.scan-strip{display:block;width:auto;height:auto;max-width:100%;max-height:100%;margin:0 auto;box-shadow:0 0 0 1px #ffffff50,0 2px 6px #0005}
.camera-frame{position:relative;grid-area:1/1/-1/2;border-radius:6px;box-shadow:0 0 0 1px #ffffff80;overflow:hidden}
.camera-frame video{display:block;width:100%;height:100%;object-fit:cover;pointer-events:none}
.capture-still{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.camera-corners{position:absolute;inset:5px;width:calc(100% - 10px);height:calc(100% - 10px);fill:none;stroke:#f8cddd;stroke-width:2;opacity:.58;pointer-events:none}
.camera-corners.pulse{animation:receipt-capture 260ms ease-out}
@keyframes receipt-capture{from{stroke:#fff7dd;opacity:1}to{stroke:#f8cddd;opacity:.58}}
.auto-capture-status{grid-area:2/1/3/-1;z-index:1;place-self:center;max-width:100%;margin:0;padding:8px 12px;border-radius:16px;background:var(--paper);color:var(--ink);font-size:12px;line-height:1.2;text-align:center;pointer-events:none}
.camera-zoom{grid-row:3;justify-self:center;margin:10px 0;display:flex;align-items:center;gap:6px;padding:6px;border-radius:24px;background:var(--paper);max-width:calc(100% - 24px)}
.camera-zoom button{width:40px;height:40px;border:0;border-radius:50%;background:var(--page);color:var(--ink);flex:none;padding:0}
.camera-zoom:has(:disabled){opacity:.55}
.camera-zoom button[aria-pressed=true]{background:var(--rose);color:white}
.camera-zoom input{width:70px;min-height:24px;padding:0;accent-color:var(--rose)}
.camera-zoom output{font-size:12px;min-width:30px;color:var(--ink)}
.camera-heading{grid-row:1;display:flex;align-items:center;justify-content:space-between;padding:calc(16px + env(safe-area-inset-top)) 20px 16px;background:var(--header-pink);border-bottom:1px solid var(--line)}
.camera-heading h2{margin:0;color:#3d3331}
.camera-button{display:grid;place-items:center;width:48px;height:48px;border:1px solid var(--line);border-radius:12px;color:var(--rose-dark);background:var(--paper);cursor:pointer}
.camera-button svg{width:26px;height:26px}
.camera-controls{grid-row:4;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-items:center;padding:24px 24px calc(24px + env(safe-area-inset-bottom));background:var(--page);border-top:1px solid var(--line)}
.library-button{justify-self:start}
.shutter{grid-column:2;justify-self:center;padding:0;display:grid;place-items:center;width:72px;height:72px;border:3px solid var(--rose);border-radius:50%;background:transparent;cursor:pointer}
.shutter{touch-action:none;-webkit-touch-callout:none}
.shutter-hint{font-size:13px;line-height:1.25;text-align:center;justify-self:center;max-width:100px}
.finish-scan{grid-column:3;padding-inline:6px;min-height:48px}
.shutter.holding span{width:34px;height:34px;border-radius:8px}
.shutter span{width:58px;height:58px;background:var(--rose);border-radius:50%;transition:width 150ms ease,height 150ms ease,border-radius 150ms ease}
.shutter:disabled{opacity:.4}
.camera-error{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:min(360px,calc(100% - 40px));padding:16px;background:var(--paper);border:1px solid var(--line);border-radius:var(--radius)}
.camera-error .button{margin:4px}
@media(prefers-reduced-motion:reduce){.camera-corners.pulse{animation:none}.shutter span{transition:none}}
@media (max-height:500px){
 .camera-heading{padding-block:4px}
 .camera-controls{padding-block:4px}
 .camera-zoom{margin-block:2px;padding-block:2px}
 .camera-viewfinder{grid-template-rows:minmax(0,1fr) 44px}
}
</style>
