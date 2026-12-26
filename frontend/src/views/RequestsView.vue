<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppIcon from '../components/AppIcon.vue'
import ApprovalsView from './ApprovalsView.vue'
import WishlistView from './WishlistView.vue'

const route = useRoute()
const router = useRouter()
// Older approval links used /requests?detail=... without a view.
const wishes = computed(() => route.query.view
  ? route.query.view === 'wishes'
  : !route.query.detail)
// Keep filters when switching lists, but never leave the other list's dialogs
// or first-visit denial tracking active behind the selected view.
const requestFilter = ref('open')
const owner = ref('')
const status = ref('active')

function showNewRequest() {
  requestFilter.value = 'open'
  selectView(false)
}

function selectView(showWishes: boolean) {
  if (wishes.value === showWishes) return
  void router.push({ path: '/requests', query: showWishes ? {} : { view: 'approvals' } })
}
</script>

<template>
  <div class="requests-page">
    <h1>Requests</h1>
    <div class="request-switch" role="group" aria-label="Request views">
      <button :aria-pressed="wishes" @click="selectView(true)"><AppIcon name="heart" />Wish lists</button>
      <button :aria-pressed="!wishes" @click="selectView(false)"><AppIcon name="shield" />Approvals</button>
    </div>
    <WishlistView v-if="wishes" v-model:owner="owner" v-model:status="status" @requested="showNewRequest" />
    <ApprovalsView v-else v-model:filter="requestFilter" />
  </div>
</template>

<style scoped>
.requests-page {
  display:grid;
  grid-template-columns:minmax(0,1fr);
  align-items:center;
  max-width:1080px;
  margin-inline:auto;
}
.requests-page h1 { margin:0 }
.requests-page :deep(.request-add) { margin-inline-start:auto }
.request-switch {
  display:flex;
  gap:28px;
  margin:16px 0;
  border-bottom:1px solid var(--field-line);
}
.request-switch button {
  display:flex;
  align-items:center;
  justify-content:center;
  gap:8px;
  min-height:48px;
  padding:0 6px;
  background:none;
  color:var(--muted);
  border:0;
  border-bottom:3px solid transparent;
  font-size:15px;
  font-weight:700;
}
.request-switch button[aria-pressed=true] { color:var(--rose); border-color:currentColor }
.request-switch button:hover { color:var(--rose-dark) }
.request-switch svg { width:19px; height:19px }
.requests-page :deep(.request-filters) { display:flex; align-items:center; gap:12px; margin-bottom:16px }
.requests-page :deep(.request-filters select) { width:auto; max-width:240px; font-size:15px; font-weight:500 }
@media (max-width:760px) {
  .request-switch { gap:0; margin:12px 0 }
  .request-switch button { flex:1 }
  .requests-page :deep(.request-filters) { gap:8px }
  .requests-page :deep(.request-filters select) { flex:1; max-width:100%; min-width:0; font-size:16px; padding-inline:10px }
  .requests-page :deep(.request-filters select + select) { flex:1.25 }
}
@media (max-width:360px) {
  .requests-page :deep(.request-filters select) { padding-inline:3px }
}
</style>
