<script setup lang="ts">
import DashboardMoment from '../components/DashboardMoment.vue'
import HomeSummary from '../components/HomeSummary.vue'
import { useMoment } from '../state/moments'

const moment = useMoment()
</script>

<template>
  <div class="dashboard-intro">
    <h1>Home</h1>
    <DashboardMoment :moment="moment" />
    <HomeSummary />
  </div>
</template>

<style scoped>
.dashboard-intro {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 18px;
  max-width: 680px;
  margin-inline: auto;
}
@media (max-width: 760px) {
  .dashboard-intro { gap: 14px }
}
</style>
