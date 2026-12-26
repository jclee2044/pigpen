<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { monthLabel } from '../lib/money'
import { summary } from '../lib/selectors'
import { isBudgetPending } from '../lib/storage'
import { rows, state } from '../state/household'
import { shell } from '../state/shell'
import AppIcon from './AppIcon.vue'
import FitMoney from './FitMoney.vue'

const totals = computed(() => {
  // Match the month shown on Budget, including a locally saved plan until it syncs.
  const plan = state.pending.filter(isBudgetPending).find(item => item.operation.data.month === shell.month)
  const draft = plan && plan.state !== 'blocked' ? plan.operation.data : undefined
  return summary(state.records, shell.month, draft)
})
const requests = computed(() => rows('approval-requests').filter(item => item.status === 'open').length)
const wishes = computed(() => rows('wishlist-items').filter(item => item.status === 'active').length)
</script>

<template>
  <section class="home-summary" aria-label="Household at a glance">
    <div class="amounts" role="group" :aria-label="monthLabel(shell.month)">
      <RouterLink to="/budget" :class="{ over: totals.remaining < 0 }">
        <span><AppIcon name="budget" />{{ totals.remaining < 0 ? 'Over budget' : 'Budget left' }}</span>
        <FitMoney :amount="Math.abs(totals.remaining)" />
      </RouterLink>
      <RouterLink to="/purchases">
        <span><AppIcon name="receipt" />Purchases</span>
        <FitMoney :amount="totals.spent" />
      </RouterLink>
    </div>
    <div class="plans">
      <RouterLink to="/requests?view=approvals">
        <AppIcon name="shield" />{{ requests }} open {{ requests === 1 ? 'request' : 'requests' }}
      </RouterLink>
      <RouterLink to="/requests?view=wishes">
        <AppIcon name="heart" />{{ wishes }} active {{ wishes === 1 ? 'wish' : 'wishes' }}
      </RouterLink>
    </div>
  </section>
</template>

<style scoped>
.home-summary { min-width:0 }
.amounts, .plans { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)) }
a {
  min-width:0;
  min-height:44px;
  display:flex;
  align-items:center;
  justify-content:center;
  gap:7px;
  font-size:14px;
  color:var(--ink);
  border-radius:10px;
}
a:hover, a:focus-visible { background:var(--selected) }
svg { flex:none; width:17px; height:17px; color:var(--rose) }
.amounts a { flex-direction:column; padding:2px 10px 9px }
.amounts span { display:flex; align-items:center; gap:6px }
.fit-money { width:100%; font:clamp(23px,6.5vw,30px)/1.1 Georgia,serif; text-align:center; letter-spacing:-.02em }
.over .fit-money { color:var(--danger) }
.plans { border-top:1px solid var(--line) }
.plans a { font-size:13px; font-weight:600 }
@media (max-width:355px) {
  a, .plans a { font-size:12px; gap:4px }
  svg { width:15px; height:15px }
}
</style>
