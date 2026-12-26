<script setup lang="ts">
import { computed } from 'vue'
import { money } from '../lib/money'

const props = defineProps<{ amountMinor: number }>()
const label = computed(() => money(props.amountMinor))
const widthInEm = computed(() => {
  // In Arial, commas and periods are about half the width of digits and the dollar sign.
  const punctuation = label.value.match(/[,.]/g)?.length ?? 0
  return (label.value.length - punctuation / 2) * 0.57
})
</script>

<template>
  <span class="chart-amount" :style="{ '--amount-width': widthInEm }">{{ label }}</span>
</template>

<style scoped>
.chart-amount {
  font-size: min(var(--chart-amount-font-size, 12px), calc(100cqi / var(--amount-width)));
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
</style>
