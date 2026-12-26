<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import coinUrl from '../../../assets/moments/gold-coin.png'
import pigThinking from '../../../assets/states/pig-thinking.svg?url'
import { createStartupChase } from '../lib/startupChase'
import BrandLogo from './BrandLogo.vue'
import LoadingLettering from './LoadingLettering.vue'

const props = withDefaults(defineProps<{ elapsedMs?: number }>(), { elapsedMs: 0 })
const canvas = ref<HTMLCanvasElement>()
const fallback = ref(false)
const motion = matchMedia('(prefers-reduced-motion: reduce)')
let frame = 0
let startedAt = 0
let draw: ((seconds: number) => void) | undefined

function paint(now: number) {
  if (!draw || document.hidden) return
  if (motion.matches) {
    draw(2.19) // Both characters in view, with the runner in mid-stride.
    return
  }
  draw(Math.max(0, now - startedAt) / 1000)
  frame = requestAnimationFrame(paint)
}

function refresh() {
  cancelAnimationFrame(frame)
  paint(performance.now())
}

onMounted(async () => {
  // Keep boot and the artwork request independent. A stalled image must
  // never hold the user on the launch screen.
  startedAt = performance.now() - props.elapsedMs
  const context = canvas.value?.getContext('2d')
  if (!context) {
    fallback.value = true
    return
  }
  const coin = new Image()
  coin.src = coinUrl
  try {
    await coin.decode()
  } catch {
    fallback.value = true
    return
  }
  if (!canvas.value) return
  draw = createStartupChase(context, coin)
  motion.addEventListener('change', refresh)
  document.addEventListener('visibilitychange', refresh)
  refresh()
})

onUnmounted(() => {
  cancelAnimationFrame(frame)
  motion.removeEventListener('change', refresh)
  document.removeEventListener('visibilitychange', refresh)
})
</script>

<template>
  <div class="startup-loading" role="status" aria-live="polite">
    <BrandLogo />
    <img v-if="fallback" :src="pigThinking" alt="">
    <canvas v-else ref="canvas" width="1360" height="468" aria-hidden="true"></canvas>
    <LoadingLettering />
    <span class="sr-only">Loading...</span>
  </div>
</template>

<style scoped>
.startup-loading {
  width: min(100vw, 680px, 145dvh);
  container-type: inline-size;
  text-align: center;
  color: var(--rose);
}
.brand-logo, .loading-lettering {
  display: block;
  height: auto;
  margin-inline: auto;
}
.brand-logo {
  width: min(70%, 364px, 62dvh);
}
canvas, img {
  display: block;
  width: 100%;
  aspect-ratio: 680 / 234;
  object-fit: contain;
  margin-top: min(10cqi, 5dvh, 48px);
}
/* Blend entrances and exits into the blush when the scene is narrower than the screen. */
@media (min-width: 681px), (min-aspect-ratio: 29/20) {
  canvas {
    mask-image: linear-gradient(to right, transparent, black 8%, black 92%, transparent);
  }
}
.loading-lettering {
  width: min(clamp(114px, 34cqi, 162px), 36dvh);
  margin-top: min(3cqi, 2dvh, 16px);
}
</style>
