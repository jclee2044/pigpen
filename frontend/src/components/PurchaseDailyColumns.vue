<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { money } from '../lib/money'
import { spendingDays, spendingDayLabel, type SpendingWeek } from '../lib/purchaseSpending'
import PurchaseChartAmount from './PurchaseChartAmount.vue'

const props = defineProps<{
  week: SpendingWeek
  selectedDay: string
  categories: { id: string; name: string; color: string }[]
}>()
const emit = defineEmits<{ 'select-day': [string] }>()
const direction = ref(1)
watch(() => props.week.start, (start, previous) => { direction.value = start > previous ? 1 : -1 })
function hideLeaving(list: Element) { list.setAttribute('inert', '') }
const days = computed(() => spendingDays(props.week).map(day => ({
  ...day,
  segments: props.categories.map(category => ({
    ...category, amount: day.byCategory.get(category.id) ?? 0,
  })).filter(segment => segment.amount > 0),
})))
const maximum = computed(() => Math.max(1, ...days.value.map(day => day.total)))
</script>

<template>
  <div class="daily-reveal" data-week-swipe>
    <div class="daily-window" :style="{ '--week-direction': direction }">
      <Transition name="week-pan" @before-leave="hideLeaving">
        <ul :key="week.start" class="daily-columns" aria-label="Daily spending" role="list">
          <li v-for="day in days" :key="day.date">
            <button type="button" class="day-column" :aria-pressed="selectedDay === day.date"
              :aria-label="`${spendingDayLabel.format(new Date(day.date))}: ${money(day.total)}`"
              :aria-description="day.segments.map(s => s.name + ' ' + money(s.amount)).join(', ') || undefined"
              @click="emit('select-day', day.date)">
              <PurchaseChartAmount class="day-amount" :amount-minor="day.total" />
              <span v-if="day.total" class="day-stack" :style="{ '--day-share': day.total / maximum }" aria-hidden="true">
                <span v-for="segment in day.segments" :key="segment.id" :style="{
                  height: `${100 * segment.amount / day.total}%`,
                  background: segment.color,
                }" />
              </span>
              <span v-else class="day-zero" aria-hidden="true" />
              <time :datetime="day.date">{{ day.label }}</time>
            </button>
          </li>
        </ul>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.daily-reveal { display: grid; grid-template-rows: 1fr; }
.daily-window { display: grid; min-height: 0; overflow: hidden; }
.daily-columns {
  --plot-height: clamp(96px, 28vw, 116px);
  grid-area: 1 / 1; display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; gap: 2px;
  list-style: none; margin: 10px 0 0; padding: 0; position: relative; isolation: isolate;
}
.daily-columns::before {
  content: ''; position: absolute; z-index: -1; inset: auto 0 22px; height: var(--plot-height);
  border-block: 1px solid var(--line);
  background: linear-gradient(var(--line), var(--line)) center / 100% 1px no-repeat;
}
.day-column {
  container-type: inline-size;
  display: flex; flex-direction: column; align-items: center; justify-content: end;
  width: 100%; height: 100%; min-height: calc(var(--plot-height) + 44px);
  border: 0; border-radius: 4px; padding: 0; background: transparent; color: var(--ink);
  font-variant-numeric: tabular-nums; touch-action: pan-y;
}
.day-column:focus-visible { outline-offset: -2px; }
.day-amount { --chart-amount-font-size: clamp(10px, 2.8vw, 12px); margin-bottom: 4px; }
.day-stack { display: flex; flex-direction: column-reverse; height: calc(var(--plot-height) * var(--day-share)); width: min(60%, 24px); border-radius: 3px 3px 0 0; overflow: hidden; }
.day-zero { height: 2px; width: min(60%, 24px); background: var(--line); }
.day-column time { margin-top: 6px; font-size: 12px; line-height: 16px; color: var(--muted); }
.day-column[aria-pressed="true"] time { color: var(--rose); font-weight: 700; text-decoration: underline 2px; text-underline-offset: 2px; }
.daily-columns:has([aria-pressed="true"]) [aria-pressed="false"] .day-stack { opacity: .35; }
@media (prefers-reduced-motion: no-preference) {
  .week-pan-enter-active, .week-pan-leave-active { transition: transform 260ms ease-out, opacity 260ms ease-out; }
  .week-pan-enter-from { transform: translateX(calc(var(--week-direction) * 100%)); opacity: 0; }
  .week-pan-leave-to { transform: translateX(calc(var(--week-direction) * -100%)); opacity: 0; }
}
@media (max-width: 760px) and (prefers-reduced-motion: no-preference) {
  .daily-enter-active, .daily-leave-active {
    transition: grid-template-rows var(--week-motion), opacity var(--week-motion), transform var(--week-motion);
  }
  .daily-enter-from, .daily-leave-to { grid-template-rows: 0fr; opacity: 0; transform: translateY(8px); }
}
</style>
