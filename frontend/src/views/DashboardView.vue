<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'
import BudgetInsights from '../components/BudgetInsights.vue'
import MonthlyReviewCard from '../components/MonthlyReviewCard.vue'
import DashboardMoment from '../components/DashboardMoment.vue'
import HomeSummary from '../components/HomeSummary.vue'
import { useMoment } from '../state/moments'

const chatting = ref(false)
const moment = useMoment()
// Home is already the active route while its chat panel is expanded.
const stopHomeListener = useRouter().afterEach((to, from) => {
  if (to.name === 'dashboard' && from.name === 'dashboard') chatting.value = false
})
onBeforeUnmount(stopHomeListener)
</script>

<template>
  <div class="dashboard-intro" :class="{ drafting: !chatting }">
    <DashboardMoment v-if="!chatting" :moment="moment" />
    <MonthlyReviewCard v-show="!chatting" />
    <BudgetInsights v-model:expanded="chatting" />
    <HomeSummary v-if="!chatting" />
  </div>
</template>

<style scoped>
.dashboard-intro { display: contents }
.dashboard-intro.drafting {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 18px;
  max-width: 680px;
  margin-inline: auto;
}
@media (max-width:760px) {
  .dashboard-intro.drafting { gap:14px }
}
</style>
