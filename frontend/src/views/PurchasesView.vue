<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import PurchaseAddMenu from '../components/PurchaseAddMenu.vue'
import AppLoading from '../components/AppLoading.vue'
import { useRoute,useRouter } from 'vue-router'
import PurchaseSpending from '../components/PurchaseSpending.vue'
import PurchaseDetail from '../components/PurchaseDetail.vue'
import { rows,state,mutate,orderedCategories,purchasesById,categoriesById,usersById } from '../state/household'
import { shell } from '../state/shell'
import { spendingDayLabel, spendingWeeks } from '../lib/purchaseSpending'
import { monthLabel, today } from '../lib/money'
import { recent } from '../lib/selectors'
import { filterPurchaseHistory, invalidPurchaseRange, type PurchaseHistoryFilters } from '../lib/purchaseHistory'
import type { Purchase } from '../api/models'
import PurchaseForm from '../components/PurchaseForm.vue'
import PurchaseHistorySearch from '../components/PurchaseHistorySearch.vue'
import PurchaseRows from '../components/PurchaseRows.vue'
import AppDialog from '../components/AppDialog.vue'
import { useSubmission } from '../lib/submission'
const ReceiptScanDialog = defineAsyncComponent(() => import('../components/ReceiptScanDialog.vue'))
const deleting=ref<Purchase>()
const {saving,error,retryId,run}=useSubmission()
async function deletePurchase(){
 const purchase=deleting.value
 if(!purchase)return
 await run(()=>mutate('purchase.delete',{expected_revision:purchase.revision},purchase.id),()=>{deleting.value=undefined})
}
function requestDelete(purchase:Purchase){if(saving.value||retryId.value)return;error.value='';deleting.value=purchase}
const route=useRoute(),router=useRouter()
const detailId=ref(String(route.query.detail??''))
const detail=computed(()=>detailId.value ? purchasesById.value.get(detailId.value) : undefined)
watch(()=>route.query.detail,id=>detailId.value=String(id??''))
function openDetail(purchase:Purchase){detailId.value=purchase.id}
function closeDetail(){
 detailId.value=''
 if(route.query.detail)void router.replace('/purchases')
}
const scanning=ref(false)
const add=ref(false),edit=ref<Purchase>()
const allPurchases = computed(() => recent(rows('purchases')))
const monthPurchases = computed(() => allPurchases.value.filter(p => p.transaction_date.startsWith(shell.month)))
const weekStart = ref('')
const selectedDay = ref('')
watch(weekStart, () => { selectedDay.value = '' })
const weeks = computed(() => spendingWeeks(shell.month, monthPurchases.value))
const selectedWeek = computed(() => weeks.value.find(week => week.start === weekStart.value))
const chartPurchases = computed(() => {
  const items = selectedWeek.value?.items ?? monthPurchases.value
  return selectedDay.value ? items.filter(p => p.transaction_date === selectedDay.value) : items
})
const chartSelection = [() => shell.month, weekStart, selectedDay] as const
const historyFilters = ref<PurchaseHistoryFilters>({
  period: 'chart', keywords: '', from: '', to: '', person: '', category: '', lowestFirst: false,
})
watch(chartSelection, () => {
  historyFilters.value = { ...historyFilters.value, period: 'chart' }
})

const currentMonth = () => today().slice(0, 7)
const historyIsThisMonth = computed(() => historyFilters.value.period === 'month' || (
  historyFilters.value.period === 'chart' && shell.month === currentMonth() && !selectedWeek.value && !selectedDay.value
))
const chartPeriodLabel = computed(() => {
  if (historyFilters.value.period !== 'chart' || historyIsThisMonth.value) return ''
  if (selectedDay.value) return spendingDayLabel.format(new Date(selectedDay.value))
  const month = monthLabel(shell.month)
  return selectedWeek.value ? `${month.split(' ')[0]} ${selectedWeek.value.label}` : month
})
const selectedPerson = computed(() => historyFilters.value.person)
const selectedCategory = computed(() => historyFilters.value.category)
const historyPeople = computed(() => {
  const ids = new Set(allPurchases.value.map(purchase => purchase.purchaser_id))
  if (selectedPerson.value) ids.add(selectedPerson.value)
  return Array.from(ids, id => ({ id, name: usersById.value.get(id)?.name ?? 'Archived profile' }))
    .sort((a, b) => a.name.localeCompare(b.name))
})
const historyCategories = computed(() => {
  const ids = new Set<string>()
  if (selectedCategory.value) ids.add(selectedCategory.value)
  for (const purchase of allPurchases.value) {
    ids.add(purchase.category_id)
    const parent = categoriesById.value.get(purchase.category_id)?.parent_id
    if (parent) ids.add(parent)
  }
  return orderedCategories.value.filter(category => ids.has(category.id))
})
const purchases = computed(() => {
  const filters = historyFilters.value
  let scoped = allPurchases.value
  if (filters.period === 'chart') scoped = chartPurchases.value
  if (filters.period === 'month') {
    const month = currentMonth()
    scoped = scoped.filter(purchase => purchase.transaction_date.startsWith(month))
  }
  return filterPurchaseHistory(scoped, filters, categoriesById.value)
})
const hasNarrowingFilters = computed(() => {
  const { keywords, period, from, to, person, category } = historyFilters.value
  return !!(keywords.trim() || person || category || (period === 'custom' && (from || to)))
})
const pageSize = 5
const loadAhead = 240
const visibleCount = ref(pageSize)
const visiblePurchases = computed(() => purchases.value.slice(0, visibleCount.value))
const hasMorePurchases = computed(() => visibleCount.value < purchases.value.length)
const purchaseHistory = ref<HTMLElement>()

let previousScrollY = 0
let previousHistoryTop = 0
function rememberScrollPosition() {
  previousHistoryTop = purchaseHistory.value?.getBoundingClientRect().top ?? 0
  previousScrollY = Math.max(0, window.scrollY)
}
const historySelection = [...chartSelection, historyFilters] as const
watch(historySelection, () => { visibleCount.value = pageSize })
watch(historySelection, rememberScrollPosition, { flush: 'post' })

function appendOnScroll() {
  const history = purchaseHistory.value?.getBoundingClientRect()
  if (!history) return
  const scrollY = Math.max(0, window.scrollY)
  // Layout changes can move the scrollbar without moving through the list.
  const scrollingDown = scrollY > previousScrollY && history.top < previousHistoryTop - 0.5
  previousScrollY = scrollY
  previousHistoryTop = history.top
  if (!scrollingDown || !hasMorePurchases.value) return
  if (history.bottom <= window.innerHeight + loadAhead) visibleCount.value += pageSize
}

let viewportFrame = 0
let contentObserver: ResizeObserver | undefined
function fillViewport() {
  cancelAnimationFrame(viewportFrame)
  viewportFrame = requestAnimationFrame(() => {
    const page = document.scrollingElement
    if (hasMorePurchases.value && page && page.scrollHeight <= page.clientHeight) {
      visibleCount.value += pageSize
    }
  })
}

onMounted(() => {
  rememberScrollPosition()
  window.addEventListener('scroll', appendOnScroll, { passive: true })
  window.addEventListener('resize', fillViewport)
  const content = purchaseHistory.value?.closest('main')
  if (content) {
    contentObserver = new ResizeObserver(fillViewport)
    contentObserver.observe(content)
  }
})
onUnmounted(() => {
  window.removeEventListener('scroll', appendOnScroll)
  window.removeEventListener('resize', fillViewport)
  contentObserver?.disconnect()
  cancelAnimationFrame(viewportFrame)
})

const periodSpending = computed(() => chartPurchases.value.reduce((sum, p) => sum + p.amount_minor, 0))
</script>
<template>
<div class="page-heading"><div><h1>Purchases</h1></div><PurchaseAddMenu @scan="scanning=true" @manual="add=true" /></div>
<PurchaseSpending @select="openDetail" v-model:month="shell.month" :selected="selectedWeek" @select-week="weekStart = $event" v-model:selected-day="selectedDay" :weeks="weeks" :purchases="monthPurchases" :period-purchases="chartPurchases" :period-spending="periodSpending" :categories="orderedCategories" />
<section ref="purchaseHistory" class="card purchase-history" aria-label="Purchase history">
  <h2>Purchase history</h2>
  <PurchaseHistorySearch v-model="historyFilters" :count="purchases.length" :people="historyPeople"
    :categories="historyCategories" :this-month="historyIsThisMonth" :chart-period-label="chartPeriodLabel" />
  <template v-if="!invalidPurchaseRange(historyFilters)">
    <p v-if="!purchases.length && hasNarrowingFilters" class="no-history-matches">No purchases match these filters.</p>
    <PurchaseRows v-else :purchases="visiblePurchases" swipe-to-delete @select="openDetail" @delete="requestDelete" />
  </template>
</section>
<AppDialog v-if="deleting" title="Delete purchase?" @close="!saving&&!retryId&&(deleting=undefined)"><AppLoading v-if="saving" compact /><p>Delete “{{deleting.item}}”? It will be removed from spending totals.</p><div v-if="error" class="notice error" role="alert">{{error}}</div><p v-if="!state.online" class="notice">Reconnect to delete this purchase.</p><div class="actions"><button class="button" :disabled="saving||!!retryId" @click="deleting=undefined">Cancel</button><button class="button danger" :disabled="!state.online||saving" @click="deletePurchase">{{saving?'Deleting…':retryId?'Retry saved submission':'Delete purchase'}}</button></div></AppDialog><PurchaseDetail v-if="detail" :purchase="detail" @close="closeDetail" @edit="edit=detail;closeDetail()" /><ReceiptScanDialog v-if="scanning" @close="scanning=false" /><PurchaseForm v-if="add||edit" :purchase="edit" @close="add=false;edit=undefined" />
</template>
<style scoped>
@media (max-width: 760px) {
  .page-heading { margin-bottom: 8px; }
  .page-heading h1 { margin-bottom: 0; }
}
.purchase-history h2 { margin: 0; }
.no-history-matches { margin: 0; padding-top: 16px; font-size: 14px; }
</style>
