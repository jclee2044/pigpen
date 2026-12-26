<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Category, Purchase } from '../api/models'
import { money, monthLabel, today } from '../lib/money'
import { orderCategories } from '../lib/categoryOrder'
import { shiftMonth, spendingDayLabel, type SpendingWeek } from '../lib/purchaseSpending'
import AppIcon from './AppIcon.vue'
import PurchaseChartAmount from './PurchaseChartAmount.vue'
import PurchaseDailyColumns from './PurchaseDailyColumns.vue'
const props = defineProps<{
  month: string
  weeks: SpendingWeek[]
  selected?: SpendingWeek
  selectedDay: string
  purchases: Purchase[]
  periodPurchases: Purchase[]
  periodSpending: number
  categories: Category[]
}>()
const emit = defineEmits<{
  'update:month': [string]
  'select-week': [string]
  'update:selectedDay': [string]
  select: [Purchase]
}>()
const currentDate = today()
const currentMonth = currentDate.slice(0, 7)
const edgeOffset = ref(0)
const sliding = ref(false)
const slideDirection = ref(1)
const total = computed(() => props.purchases.reduce((sum, p) => sum + p.amount_minor, 0))
const maximum = computed(() => Math.max(...props.weeks.map(w => w.total), 1))
const periodLabel = computed(() => props.selectedDay ? 'daily' : props.selected ? 'weekly' : 'monthly')
const breakdownHeading = computed(() => {
  if (props.selectedDay) return spendingDayLabel.format(new Date(props.selectedDay)) + ' by category'
  return props.selected ? 'Week by category' : 'Monthly categories'
})
const colors = ['#a94665', '#759b87', '#d79a63', '#839dc4', '#b48cba', '#baa257']
const purchaseDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 })
function spendingShare(amount: number) {
  const share = amount / props.periodSpending
  return share > 0 && share < 0.001 ? '<0.1%' : percent.format(share)
}
const categories = computed(() => {
  const used = new Set(props.purchases.map(p => p.category_id))
  const ordered = orderCategories(props.categories).filter(c => used.has(c.id))
  const byId = new Map(ordered.map(c => [c.id, c]))
  return [...new Set([...byId.keys(), ...used])].map((id, i) => {
    const category = byId.get(id)
    return { id, name: category?.name ?? 'Uncategorized', personal: category?.kind === 'personal', color: colors[i % colors.length]! }
  })
})
const breakdown = computed(() => {
  const groups = new Map<string, {items: Purchase[]; total: number}>()
  for (const p of props.periodPurchases) {
    const group = groups.get(p.category_id) ?? {items: [], total: 0}
    group.items.push(p)
    group.total += p.amount_minor
    groups.set(p.category_id, group)
  }
  return categories.value.filter(c => groups.has(c.id)).map(c => ({ ...c, ...groups.get(c.id)! }))
    .sort((a, b) => Number(a.personal) - Number(b.personal) || b.total - a.total)
})
function move(direction: number) {
  if (sliding.value) return
  const month = shiftMonth(props.month, direction)
  if (month >= '0001-01' && month <= currentMonth) {
    slideDirection.value = direction
    sliding.value = true
    emit('update:month', month)
  }
}
watch(() => props.month, (month, previous) => {
  if (month > currentMonth) { emit('update:month', currentMonth); return }
  if (previous) slideDirection.value = month > previous ? 1 : -1
  emit('select-week', '')
}, { immediate: true })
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
  if (!initial.week && dx < -6 && props.month >= currentMonth && Math.abs(dx) > Math.abs(dy) * 1.5) {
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
      const index = props.weeks.findIndex(week => week.start === props.selected?.start)
      const next = props.weeks[index + direction]
      if (index >= 0 && next && next.start <= currentDate) emit('select-week', next.start)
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
function select(start: string) {
  emit('select-week', props.selected?.start === start ? '' : start)
}
</script>

<template>
  <section class="card spending-card" aria-label="Monthly spending">
    <div class="month-navigation">
      <button class="icon-button" aria-label="Previous month" :disabled="sliding || month === '0001-01'" @click="move(-1)">‹</button>
      <h2 aria-live="polite">{{ monthLabel(month) }}</h2>
      <button class="icon-button" aria-label="Next month" :disabled="sliding || month >= currentMonth" @click="move(1)">›</button>
    </div>
    <div class="month-window swipe-month" :style="{ '--slide-direction': slideDirection }" @pointerdown="start" @pointermove="track" @pointerup="finish" @pointercancel="cancelGesture" @lostpointercapture.self="cancelGesture" @click.capture="captureClick">
      <div class="month-edge-surface" :class="{ 'edge-dragging': edgeOffset !== 0 }" :style="{ transform: `translateX(${edgeOffset}px)` }">
      <Transition name="month-slide" @before-enter="sliding = true" @before-leave="hideLeaving" @after-enter="sliding = false" @enter-cancelled="sliding = false">
      <div :key="month" class="month-page" :class="{ 'week-open': selected }">
      <div class="month-total"><span>Total spent</span><strong data-testid="month-spending-total" :data-spark-month="month">{{ money(total) }}</strong></div>
      <div class="weekly-chart" aria-label="Spending by week">
        <button v-for="week in weeks" :key="week.start" class="week-column" :class="{ selected: selected?.start === week.start, faded: selected && selected.start !== week.start }"
          :aria-label="`${monthLabel(month)} ${week.label}: ${money(week.total)}`" :aria-pressed="selected?.start === week.start" :disabled="week.start > currentDate" @click="select(week.start)">
          <PurchaseChartAmount class="week-value" :amount-minor="week.total" />
          <span class="bar-track"><span class="week-bar" :style="{ height: `${week.total / maximum * 100}%` }">
            <span v-for="c in categories" :key="c.id" :style="{ height: `${week.total ? (week.byCategory.get(c.id) ?? 0) / week.total * 100 : 0}%`, background: c.color }" />
          </span><span v-if="!week.total" class="zero-bar" /></span>
          <span class="week-label">{{ week.label }}</span>
        </button>
      </div>
    <Transition name="daily" @before-leave="hideLeaving">
      <PurchaseDailyColumns v-if="selected" :week="selected" :categories="categories" :selected-day="selectedDay" @select-day="emit('update:selectedDay', selectedDay === $event ? '' : $event)" />
    </Transition>
    <h3 v-if="!selected || selectedDay || breakdown.length" class="breakdown-heading" :class="{ 'weekly-categories-heading': selected }">
      {{ breakdownHeading }}
    </h3>
    <ul v-if="breakdown.length" :key="(selected?.start ?? '') + '/' + selectedDay" class="category-breakdown">
      <li v-for="category in breakdown" :key="category.id">
        <details>
          <summary class="category-summary">
            <span class="category-dot" :style="{ background: category.color }" />
            <span>
              <span>{{ category.name }}</span>
              <small v-if="periodSpending > 0" class="category-share">{{ spendingShare(category.total) }} of total {{ periodLabel }}</small>
            </span>
            <strong>{{ money(category.total) }}</strong>
            <AppIcon name="arrow" class="category-chevron" />
          </summary>
          <ul class="category-purchases">
            <li v-for="purchase in category.items" :key="purchase.id">
              <button type="button" class="breakdown-purchase" aria-haspopup="dialog" @click="emit('select', purchase)">
                <span class="breakdown-item">{{ purchase.item }}</span>
                <strong>{{ money(purchase.amount_minor) }}</strong>
                <span class="breakdown-meta">
                  <time :datetime="purchase.transaction_date">{{ purchaseDate.format(new Date(purchase.transaction_date)) }}</time>
                  · {{ purchase.merchant || 'No merchant recorded' }}
                </span>
              </button>
            </li>
          </ul>
        </details>
      </li>
    </ul>
    <p v-else class="no-spending" aria-live="polite">No spending {{ selectedDay ? 'this day' : selected ? 'this week' : 'this month' }}.</p>
      </div>
      </Transition>
      </div>
    </div>
  </section>
</template>

<style scoped>
.month-window{display:grid;overflow:hidden;margin:0 -6px;padding:0 6px}
.month-edge-surface{display:grid;min-width:0;transition:transform 320ms cubic-bezier(.22,1,.36,1)}
.month-edge-surface.edge-dragging{transition:none}
.month-page{grid-area:1/1;min-width:0}
.month-slide-enter-active,.month-slide-leave-active{transition:transform 280ms cubic-bezier(.22,1,.36,1),opacity 280ms ease;will-change:transform,opacity}
.month-slide-leave-active{pointer-events:none}
.month-slide-enter-from{transform:translateX(calc(var(--slide-direction) * 105%));opacity:.35}
.month-slide-leave-to{transform:translateX(calc(var(--slide-direction) * -105%));opacity:.15}
@media(prefers-reduced-motion:reduce){.month-edge-surface{transition:none;transform:none!important}.month-slide-enter-active,.month-slide-leave-active{transition:none}.month-slide-enter-from,.month-slide-leave-to{transform:none;opacity:1}}

.spending-card{margin-bottom:24px}.month-navigation{display:flex;align-items:center;justify-content:space-between;gap:8px}.month-navigation h2{margin:0;text-align:center;font-size:24px}.month-navigation button{font-size:32px}.swipe-month{touch-action:pan-y;user-select:none}.month-total{display:grid;gap:8px;margin-top:20px}.month-total>span{font-size:13px;color:var(--muted)}.month-total strong{font-size:clamp(28px,6vw,48px);font-weight:400;letter-spacing:-.04em;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.weekly-chart{margin-top:16px;display:flex;gap:12px;padding-bottom:18px;border-bottom:1px solid var(--line);background:repeating-linear-gradient(to top,transparent 0,transparent 49px,var(--line) 50px,transparent 51px);background-clip:content-box}.week-column{container-type:inline-size;flex:1;min-width:0;display:flex;align-items:center;flex-direction:column;gap:10px;border:0;background:transparent;color:var(--ink);padding:6px 2px;border-radius:8px;min-height:210px}.bar-track{height:144px;display:flex;align-items:end;justify-content:center;width:100%;position:relative;margin-top:auto}.week-bar{display:flex;flex-direction:column-reverse;width:min(100%,56px);overflow:hidden;border-radius:5px 5px 0 0}.week-bar>span{display:block;width:100%;flex-shrink:0}.zero-bar{height:3px;width:min(100%,56px);background:var(--line)}.week-label{font-size:12px;white-space:nowrap}.week-column.selected{background:var(--selected);outline:2px solid var(--rose);outline-offset:1px}.week-column.faded .week-bar{opacity:.35}.breakdown-heading{margin:20px 0 0}.no-spending{margin:14px 0 0;font-size:14px}@media(max-width:380px){.weekly-chart{gap:5px}.week-value{--chart-amount-font-size:10px}.week-label{font-size:11px}.month-navigation h2{font-size:21px}}

.category-breakdown, .category-purchases {
  list-style: none;
  padding: 0;
  font-size: 14px;
}
@media (max-width: 760px) {
  .month-page { --week-motion: 320ms cubic-bezier(.22,.82,.28,1); }
  .month-total { position: relative; display: block; padding-top: 24px; }
  .month-total > span { position: absolute; top: 0; left: 0; line-height: 18px; }
  .month-total strong { display: block; }
  .week-open .month-total { margin-top: 2px; padding: 0 0 0 76px; }
  .week-open .month-total strong { font-size: 14px; line-height: 18px; letter-spacing: normal; }
  .week-open .weekly-chart { padding-bottom: 0; border-color: transparent; }
  .week-open .week-column { min-height: 142px; gap: 6px; }
  .week-open .bar-track { height: 112px; }
  .week-column.selected { background: transparent; outline: none; }
  .week-column.selected:focus-visible { outline: 3px solid var(--focus); outline-offset: 1px; }
  .week-column.selected .week-label { color: var(--rose); font-weight: 700; text-decoration: underline 2px; text-underline-offset: 4px; }
  .weekly-categories-heading { border-top: 1px solid var(--line); margin: 16px 0 0; padding-top: 14px; font-size: 14px; }
}
@media (max-width: 760px) and (prefers-reduced-motion: no-preference) {
  .month-total { transition: margin-top var(--week-motion), padding var(--week-motion); }
  .month-total strong { transition: font-size var(--week-motion); }
  .weekly-chart { transition: padding-bottom var(--week-motion); }
  .week-column { transition: min-height var(--week-motion), gap var(--week-motion); }
  .bar-track { transition: height var(--week-motion); }
}
.category-breakdown { margin: 8px 0 0; }
.category-summary {
  display: grid;
  grid-template-columns: 10px minmax(0, 1fr) auto 16px;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 4px 0;
  font-weight: normal;
  border-radius: 6px;
  overflow-wrap: anywhere;
  list-style: none;
  cursor: pointer;
}
.category-summary::-webkit-details-marker { display: none; }
.category-summary:focus-visible { outline: 2px solid var(--focus); }
.category-dot { width: 10px; height: 10px; border-radius: 50%; }
.category-share { display: block; font-variant-numeric: tabular-nums; }
.category-breakdown strong { white-space: nowrap; font-variant-numeric: tabular-nums; }
.category-chevron { width: 16px; height: 16px; color: var(--muted); transform: rotate(90deg); }
details[open] > .category-summary .category-chevron { transform: rotate(-90deg); }
.category-breakdown details::details-content {
  display: grid;
  grid-template-rows: minmax(0, 0fr);
  overflow: hidden;
  content-visibility: visible;
  visibility: hidden;
}
.category-breakdown details[open]::details-content {
  grid-template-rows: minmax(0, 1fr);
  visibility: visible;
}
@media (prefers-reduced-motion: no-preference) {
  .category-breakdown details {
    --category-slide: 240ms cubic-bezier(.25, .1, .25, 1);
  }
  .category-breakdown details::details-content {
    transition: grid-template-rows var(--category-slide), visibility var(--category-slide);
  }
  .category-chevron { transition: transform var(--category-slide); }
}
.category-purchases {
  margin: 0 0 8px 4px;
  padding-left: 15px;
  border-left: 2px solid var(--line);
}
.breakdown-purchase {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: baseline;
  gap: 4px 12px;
  width: 100%;
  padding: 10px 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
}
.breakdown-purchase:focus-visible { outline-offset: -2px; }
.breakdown-purchase:active { background: var(--selected); }
@media (hover: hover) {
  .breakdown-purchase:hover .breakdown-item { color: var(--rose); text-decoration: underline; }
}
.category-purchases li + li { border-top: 1px solid var(--line); }
.breakdown-item, .breakdown-meta { overflow-wrap: anywhere; }
.breakdown-meta { grid-column: 1 / -1; color: var(--muted); font-size: 13px; line-height: 1.4; }
.breakdown-meta time { white-space: nowrap; }
</style>
