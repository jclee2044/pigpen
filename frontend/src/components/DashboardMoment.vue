<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { useMoment } from '../state/moments'
import { animationFor } from '../lib/moments'
import AppIcon from './AppIcon.vue'

import { useLaunchArtwork } from '../composables/useLaunchArtwork'

const beginArtwork=useLaunchArtwork()
const props=defineProps<{moment:ReturnType<typeof useMoment>}>()
const {card,cards,index,select,land}=props.moment
const multiple=computed(()=>cards.value.length>1)
const canvas=ref<HTMLCanvasElement>()
const fallback=ref(false)
const direction=ref(1)
const offset=ref(0)
let gesture:{id:number;x:number;y:number}|undefined

function go(position:number){
  if(!multiple.value)return
  direction.value=position>index.value?1:-1
  select((position+cards.value.length)%cards.value.length)
}
function start(event:PointerEvent){
  if(!multiple.value||!event.isPrimary||event.button!==0)return
  gesture={id:event.pointerId,x:event.clientX,y:event.clientY}
  const slide=event.currentTarget as HTMLElement
  slide.setPointerCapture(event.pointerId)
}
function move(event:PointerEvent){
  if(gesture?.id!==event.pointerId)return
  const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y
  if(Math.abs(dy)>8&&Math.abs(dy)>Math.abs(dx)){cancel();return}
  offset.value=Math.max(-60,Math.min(60,dx*0.4))
}
function cancel(){gesture=undefined;offset.value=0}
function end(event:PointerEvent){
  if(gesture?.id!==event.pointerId)return
  const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y
  cancel()
  if(Math.abs(dx)>=36&&Math.abs(dx)>Math.abs(dy)*1.4)go(index.value+(dx<0?1:-1))
}

watch([canvas,()=>card.value?.event.key,()=>card.value?.payment],async ([target],_,cleanup)=>{
  cancel()
  const event=card.value?.event
  if(!target||!event)return
  const controller=new AbortController()
  const finishArtwork=beginArtwork()
  cleanup(()=>{controller.abort();finishArtwork()})
  fallback.value=false
  try {
    const {renderMoment}=await import('../lib/momentRenderer')
    if(controller.signal.aborted)return
    const scene=animationFor(event)
    await renderMoment(target,scene,!!event.landed,()=>land(event),controller.signal,card.value?.payment)
  } catch {
    if(!controller.signal.aborted)fallback.value=true
  } finally {
    finishArtwork()
  }
},{flush:'post'})
</script>

<template>
  <section v-if="card" class="moment" :data-event="card.event.scene" :data-scene="animationFor(card.event)"
    :data-tone="card.tone" aria-label="Budget update" :aria-roledescription="multiple?'carousel':undefined"
    @keydown.left.prevent="go(index-1)" @keydown.right.prevent="go(index+1)">
    <div class="slide" :class="{swipeable:multiple}" role="status" aria-atomic="true"
      @pointerdown="start" @pointermove="move" @pointerup="end" @pointercancel="cancel" @lostpointercapture="cancel">
      <div :key="card.event.key" class="content" :class="{dragging:offset!==0}"
        :style="{'--offset':offset+'px','--from':direction*36+'px'}">
        <div class="copy">
          <span v-if="multiple" class="sr-only">{{ index+1 }} of {{ cards.length }}</span>
          <strong>{{ card.topic }}</strong>
          <h2>{{ card.title }}</h2>
          <p>{{ card.detail }}</p>
        </div>
        <div class="art" aria-hidden="true">
          <canvas v-show="!fallback" ref="canvas" width="640" height="371"></canvas>
          <img v-if="fallback" src="../../../assets/advisor/pig-face.webp" alt="">
        </div>
      </div>
    </div>
    <div v-if="multiple" class="controls" role="group" aria-label="Choose a budget update">
      <button type="button" aria-label="Previous update" @click="go(index-1)"><AppIcon name="arrow" /></button>
      <button type="button" aria-label="Next update" @click="go(index+1)"><AppIcon name="arrow" /></button>
    </div>
  </section>
</template>

<style scoped>
.moment{--wash:var(--sage);position:relative;min-width:0;border:1px solid color-mix(in srgb,var(--ink) 7%,var(--wash));background:var(--wash);border-radius:20px;container-type:inline-size;overflow:hidden}
.slide{display:grid;min-height:156px}
.swipeable{touch-action:pan-y pinch-zoom;user-select:none;-webkit-user-select:none;cursor:grab;min-height:130px;overflow:clip}
.swipeable:active{cursor:grabbing}
.content{display:grid;grid-template-columns:49% 51%;align-items:center;transform:translateX(var(--offset))}
.controls{display:flex;justify-content:center;gap:4px}
.controls button{display:grid;place-items:center;border:0;padding:0;width:44px;height:44px;background:transparent;color:color-mix(in srgb,var(--ink) 64%,var(--wash));border-radius:12px;outline-offset:-4px}
.controls svg{width:16px;height:16px}
.controls button:first-child svg{transform:rotate(180deg)}
.controls button:is(:focus-visible,:active){color:var(--ink)}
@media(hover:hover){.controls button:hover{color:var(--ink)}}
@media(prefers-reduced-motion:no-preference){
  .moment{transition:background-color .2s}
  .swipeable .content:not(.dragging){transition:transform .16s ease-out}
  .swipeable .content{animation:slide-in .2s ease-out}
  @keyframes slide-in{from{translate:var(--from) 0;opacity:.35}}
}
[data-tone=rose]{--wash:var(--blush)}
[data-tone=gold]{--wash:#f8eacd}
[data-tone=aqua]{--wash:#e2efed}
[data-tone=lavender]{--wash:#eee4f3}
[data-tone=clay]{--wash:var(--clay)}
[data-theme=dark] .moment[data-tone=gold]{--wash:#4a3b29}
[data-theme=dark] .moment[data-tone=aqua]{--wash:#283f40}
[data-theme=dark] .moment[data-tone=lavender]{--wash:#43364e}
.copy{padding:16px 0 16px clamp(12px,4.5cqi,25px);overflow-wrap:anywhere;color:var(--ink)}
strong{font:700 clamp(11px,3.3cqi,13px)/1.3 Arial,sans-serif;color:color-mix(in srgb,var(--ink) 85%,var(--wash))}
h2{font:normal clamp(19px,6.6cqi,32px)/1.06 Georgia,serif;letter-spacing:-.03em;margin:7px 0;text-wrap:balance}
p{font:normal clamp(12px,3.7cqi,15px)/1.38 Arial,sans-serif;margin:0;color:inherit;text-wrap:pretty}
.art{display:grid;align-items:center;align-self:stretch;background:radial-gradient(closest-side,color-mix(in srgb,var(--paper) 52%,transparent),transparent);padding:15px 3px 15px 0}
.swipeable :is(.copy,.art){padding-bottom:0}
canvas{width:100%;height:auto;aspect-ratio:400/232;display:block}
img{width:42%;justify-self:center}
</style>
