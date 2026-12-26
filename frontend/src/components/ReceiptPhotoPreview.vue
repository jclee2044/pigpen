<script setup lang="ts">
import { ref, watchEffect, watchPostEffect } from 'vue'
import { cropPixels, fullPhoto, type CropBounds, type CropSource } from '../lib/receiptCrop'
import cropIcon from '../../../assets/mobile/receipts/adjust-crop.svg?url'

const props = defineProps<{ src: string | CropSource; bounds?: CropBounds; disabled?: boolean }>()
const emit = defineEmits<{ adjust: [] }>()
const image = ref<string>()
const thumbnail = ref<HTMLCanvasElement>()

watchEffect(onCleanup => {
  const source = props.src
  if (source instanceof File) {
    const url = URL.createObjectURL(source)
    image.value = url
    onCleanup(() => URL.revokeObjectURL(url))
  } else image.value = typeof source === 'string' ? source : undefined
})

// An unrecognized camera frame stays local until the user accepts a selection.
watchPostEffect(() => {
  const canvas = thumbnail.value, frame = props.src
  if (!canvas || !(frame instanceof HTMLCanvasElement)) return
  const area = cropPixels(props.bounds ?? fullPhoto, frame.width, frame.height)
  const scale = Math.min(1, 800 / Math.max(area.width, area.height))
  canvas.width = Math.round(area.width * scale)
  canvas.height = Math.round(area.height * scale)
  canvas.getContext('2d')?.drawImage(frame, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height)
})
</script>
<template>
  <button type="button" class="receipt-photo" aria-label="Adjust receipt corners" aria-haspopup="dialog"
          :disabled="disabled" @click="emit('adjust')">
    <img v-if="image" :src="image" alt="Receipt photo" />
    <canvas v-else ref="thumbnail" role="img" aria-label="Receipt photo" />
    <span class="crop-icon" aria-hidden="true"><img :src="cropIcon" alt="" width="20" height="20" /></span>
  </button>
</template>
<style scoped>
.receipt-photo{position:relative;display:block;max-width:100%;margin:0 auto 12px;padding:0;border:0;background:transparent;border-radius:10px;overflow:hidden;cursor:pointer}
.receipt-photo>img,.receipt-photo canvas{display:block;max-width:100%;max-height:260px;object-fit:contain}
.crop-icon{position:absolute;right:6px;bottom:6px;display:grid;place-items:center;width:32px;height:32px;border:1px solid var(--line);border-radius:8px;background:var(--paper);pointer-events:none}
[data-theme=dark] .crop-icon img{filter:brightness(1.65) saturate(.75)}
</style>
