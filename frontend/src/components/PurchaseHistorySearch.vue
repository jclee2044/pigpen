<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import type { PurchaseHistoryFilters } from '../lib/purchaseHistory'
import { invalidPurchaseRange } from '../lib/purchaseHistory'
import AppIcon from './AppIcon.vue'

type FilterOption = { id: string; name: string }

const props = defineProps<{
  count: number
  people: FilterOption[]
  categories: FilterOption[]
  thisMonth: boolean
  chartPeriodLabel: string
}>()
const filters = defineModel<PurchaseHistoryFilters>({ required: true })
const expanded = ref(false)
const fieldsId = useId()
const rangeErrorId = useId()

const invalidRange = computed(() => invalidPurchaseRange(filters.value))
const activeFilters = computed(() => {
  const { period, person, category, lowestFirst } = filters.value
  return Number(period === 'custom') + Number(!!person) + Number(!!category) + Number(lowestFirst)
})
const resultsLabel = computed(() => {
  const count = props.count === 1 ? '1 purchase' : `${props.count} purchases`
  return props.chartPeriodLabel ? `${props.chartPeriodLabel} · ${count}` : count
})

function update<K extends keyof PurchaseHistoryFilters>(field: K, value: PurchaseHistoryFilters[K]) {
  filters.value = { ...filters.value, [field]: value }
}

function choosePeriod(period: 'month' | 'all' | 'custom') {
  if (period === 'custom') expanded.value = true
  update('period', period)
}
</script>

<template>
  <div class="history-search" role="search" aria-label="Search purchase history">
    <div class="history-search-row">
      <label class="history-keywords">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4 4" /></svg>
        <input type="search" aria-label="Search purchases" placeholder="Search" :value="filters.keywords"
          @input="update('keywords', ($event.target as HTMLInputElement).value)" />
      </label>
      <button type="button" class="history-filter-toggle" :aria-expanded="expanded" :aria-controls="fieldsId" @click="expanded = !expanded">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 7h6m4 0h6M4 12h2m4 0h10M4 17h9m4 0h3M10 5v4M6 10v4M13 15v4" /></svg>
        <span>Filters</span><span v-if="activeFilters" class="history-filter-count">{{ activeFilters }}</span><AppIcon v-else name="arrow" class="history-chevron" />
      </button>
    </div>

    <div class="history-scope">
      <div class="history-period" role="group" aria-label="Purchase period">
        <button type="button" :aria-pressed="thisMonth" @click="choosePeriod('month')">This month</button>
        <button type="button" :aria-pressed="filters.period === 'all'" @click="choosePeriod('all')">All</button>
        <button v-if="expanded || filters.period === 'custom'" type="button" :aria-pressed="filters.period === 'custom'"
          @click="choosePeriod('custom')">Custom</button>
      </div>
      <p class="history-count" role="status">{{ resultsLabel }}</p>
    </div>

    <div v-show="expanded" :id="fieldsId" class="history-fields">
      <template v-if="filters.period === 'custom'">
        <div class="history-pair">
          <label>From<input type="date" :value="filters.from" :aria-invalid="invalidRange || undefined"
            :aria-describedby="invalidRange ? rangeErrorId : undefined" @input="update('from', ($event.target as HTMLInputElement).value)" /></label>
          <label>To<input type="date" :value="filters.to" :aria-invalid="invalidRange || undefined"
            :aria-describedby="invalidRange ? rangeErrorId : undefined" @input="update('to', ($event.target as HTMLInputElement).value)" /></label>
        </div>
      </template>
      <div class="history-pair">
        <label>Person<select :value="filters.person" @change="update('person', ($event.target as HTMLSelectElement).value)">
          <option value="">Everyone</option>
          <option v-for="person in people" :key="person.id" :value="person.id">{{ person.name }}</option>
        </select></label>
        <label>Category<select :value="filters.category" @change="update('category', ($event.target as HTMLSelectElement).value)">
          <option value="">All categories</option>
          <option v-for="category in categories" :key="category.id" :value="category.id">{{ category.name }}</option>
        </select></label>
      </div>
      <label>Sort by<select :value="filters.lowestFirst ? 'amount' : 'recent'"
        @change="update('lowestFirst', ($event.target as HTMLSelectElement).value === 'amount')">
        <option value="recent">Newest first</option>
        <option value="amount">Amount: low to high</option>
      </select></label>
    </div>
    <p v-if="invalidRange" :id="rangeErrorId" class="history-range-error" role="alert">Choose an end date on or after the start date.</p>
  </div>
</template>

<style scoped>
.history-search { display: grid; gap: 9px; margin-top: 12px; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
.history-search-row, .history-scope { display: flex; align-items: center; gap: 8px; }
.history-keywords { position: relative; flex: 1; min-width: 0; }
.history-keywords svg { color: var(--muted); position: absolute; inset: 50% auto auto 10px; width: 19px; height: 19px; transform: translateY(-50%); pointer-events: none; }
.history-keywords input, .history-fields input, .history-fields select {
  width: 100%; min-width: 0; min-height: 44px; margin: 0; padding: 0 9px; border: 1px solid var(--field-line); border-radius: 9px; background: var(--paper); color: var(--ink);
}
.history-keywords input { padding-left: 35px; font-weight: 400; }
.history-keywords input::placeholder { color: var(--muted); }
.history-filter-toggle {
  display: flex; flex: none; align-items: center; gap: 5px; min-height: 44px; padding: 0 8px; border: 1px solid var(--field-line); border-radius: 9px;
  background: var(--paper); color: var(--ink); font-size: 13px; font-weight: 700;
}
.history-filter-toggle[aria-expanded="true"] { border-color: var(--rose); background: var(--selected); color: var(--rose-dark); }
.history-filter-toggle svg { width: 15px; height: 15px; color: var(--rose); }
.history-filter-toggle .history-chevron { width: 12px; height: 12px; transform: rotate(90deg); }
.history-filter-toggle[aria-expanded="true"] .history-chevron { transform: rotate(-90deg); }
.history-filter-count { min-width: 18px; padding: 1px 4px; border-radius: 10px; background: var(--blush); color: var(--rose-dark); font-size: 11px; }
.history-scope { flex-wrap: wrap; justify-content: space-between; }
.history-period { display: flex; gap: 2px; max-width: 100%; padding: 2px; border: 1px solid var(--line); border-radius: 10px; background: var(--page); }
.history-period button { min-height: 44px; padding: 0 9px; border: 1px solid transparent; border-radius: 7px; background: transparent; color: var(--ink); font-size: 13px; white-space: nowrap; }
.history-period button[aria-pressed="true"] { border-color: var(--field-line); background: var(--blush); color: var(--rose-dark); font-weight: 700; }
.history-count { margin: 0 0 0 auto; font-size: 12px; }
.history-fields { display: grid; gap: 9px; padding: 11px; border: 1px solid var(--line); border-radius: 11px; background: var(--page); }
.history-pair { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
.history-fields label { display: grid; gap: 4px; min-width: 0; font-size: 12px; font-weight: 700; }
.history-fields input, .history-fields select { font-size: 14px; font-weight: 400; }
.history-fields input[type="date"] { appearance: none; -webkit-appearance: none; }
.history-fields input[type="date"]::-webkit-date-and-time-value { min-width: 0; text-align: left; }
.history-fields input[type="date"]::-webkit-datetime-edit { padding: 0; }
.history-range-error { margin: 0; color: var(--error-ink); font-size: 13px; }
@media (max-width: 360px) {
  .history-pair { grid-template-columns: minmax(0, 1fr); }
}
@media (pointer: coarse) {
  .history-keywords input, .history-fields input, .history-fields select { font-size: 16px; }
}
</style>
