<script setup lang="ts">
import { ref } from 'vue'
import { shiftMonth } from '../lib/purchaseSpending'

const props = defineProps<{ month: string; maxMonth: string }>()
const emit = defineEmits<{
  'update:month': [string]
  'move-week': [number]
}>()
const edgeOffset = ref(0)
const sliding = ref(false)
const slideDirection = ref(1)
function move(direction: number) {
  if (sliding.value || (direction > 0 && props.month >= props.maxMonth)) return
  const month = shiftMonth(props.month, direction)
  if (month >= '0001-01' && month <= props.maxMonth) {
    slideDirection.value = direction
    sliding.value = true
    emit('update:month', month)
  }
}
function hideLeaving(element: Element) {
  element.setAttribute('inert', '')
  element.setAttribute('aria-hidden', 'true')
}
const gesture = ref<{ x: number; y: number; id: number; week: boolean }>()
let suppressPointerClick = false
function start(event: PointerEvent) {
  if (sliding.value || !event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return
  edgeOffset.value = 0
  suppressPointerClick = false
  const week = event.target instanceof Element && !!event.target.closest('[data-week-swipe]')
  gesture.value = { x: event.clientX, y: event.clientY, id: event.pointerId, week }
}
function track(event: PointerEvent) {
  const initial = gesture.value
  if (!initial || initial.id !== event.pointerId) return
  const dx = event.clientX - initial.x, dy = event.clientY - initial.y
  if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { cancelGesture(); return }
  if (!initial.week && dx < -6 && props.month >= props.maxMonth && Math.abs(dx) > Math.abs(dy) * 1.5) {
    // Resist a forward drag without bringing another month into view.
    edgeOffset.value = -52 * (1 - Math.exp(dx / 130))
    suppressPointerClick = true
    const surface = event.currentTarget as HTMLElement
    if (!surface.hasPointerCapture(event.pointerId)) surface.setPointerCapture(event.pointerId)
    return
  }
  edgeOffset.value = 0
  if (Math.abs(dx) >= 18 && Math.abs(dx) > Math.abs(dy) * 1.5) {
    gesture.value = undefined
    suppressPointerClick = true
    const direction = dx < 0 ? 1 : -1
    if (initial.week) {
      emit('move-week', direction)
    } else {
      move(direction)
    }
  }
}
function finish(event: PointerEvent) {
  track(event)
  cancelGesture()
}
function cancelGesture() {
  if (edgeOffset.value) suppressPointerClick = true
  edgeOffset.value = 0
  gesture.value = undefined
}
function captureClick(event: MouseEvent) {
  if (event.detail > 0 && suppressPointerClick) { event.stopPropagation(); event.preventDefault(); suppressPointerClick = false }
}
</script>

<template>
  <slot name="navigation" :move="move" :sliding="sliding" />
    <div class="month-window swipe-month" :style="{ '--slide-direction': slideDirection }" @pointerdown="start" @pointermove="track" @pointerup="finish" @pointercancel="cancelGesture" @lostpointercapture.self="cancelGesture" @click.capture="captureClick">
      <div class="month-edge-surface" :class="{ 'edge-dragging': edgeOffset !== 0 }" :style="{ transform: `translateX(${edgeOffset}px)` }">
      <Transition name="month-slide" :css="sliding" @before-leave="hideLeaving" @after-enter="sliding = false" @enter-cancelled="sliding = false">
      <div :key="month" class="month-page">
        <slot />
      </div>
      </Transition>
      </div>
    </div>
</template>

<style scoped>
.swipe-month{touch-action:pan-y;user-select:none}
.month-window{display:grid;overflow:hidden;margin:0 -6px;padding:0 6px}
.month-edge-surface{display:grid;min-width:0;transition:transform 320ms cubic-bezier(.22,1,.36,1)}
.month-edge-surface.edge-dragging{transition:none}
.month-page{grid-area:1/1;min-width:0}
.month-slide-enter-active,.month-slide-leave-active{transition:transform 280ms cubic-bezier(.22,1,.36,1),opacity 280ms ease;will-change:transform,opacity}
.month-slide-leave-active{pointer-events:none}
.month-slide-enter-from{transform:translateX(calc(var(--slide-direction) * 105%));opacity:.35}
.month-slide-leave-to{transform:translateX(calc(var(--slide-direction) * -105%));opacity:.15}
@media(prefers-reduced-motion:reduce){.month-edge-surface{transition:none;transform:none!important}.month-slide-enter-active,.month-slide-leave-active{transition:none}.month-slide-enter-from,.month-slide-leave-to{transform:none;opacity:1}}
</style>
