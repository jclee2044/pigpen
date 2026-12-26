<script setup lang="ts">
import { RouterLink,RouterView } from 'vue-router'
import { mainNavigation } from './router/navigation'
import { startMoments } from './state/moments'
import { provideLaunchArtwork } from './composables/useLaunchArtwork'
import router from './router'
import bank from './assets/pigpen-bank.png'
import wordmark from './assets/pigpen-horizontal.png'
import { onMounted,onUnmounted,computed,ref,watch,nextTick } from 'vue'
import { state,boot,activeUser,household,refresh,setError,synchronize,startSynchronization } from './state/household'
import AppLoading from './components/AppLoading.vue'
import StartupLoading from './components/StartupLoading.vue'
import ProfilesView from './views/ProfilesView.vue'
import PendingPanel from './components/PendingPanel.vue'
import { registerPwa,applyUpdate,checkForAppUpdate } from './lib/pwa'
let stopSync:(()=>void)|undefined
let pwaRegistration:Promise<void>
let refreshInFlight:Promise<void>|undefined
const initialSyncDone=ref(false)
const updateStarted = ref<number | null>(null)
const progressKey = 'pigpen-update-elapsed'
const minimumMs = 2500
// Carry one loading timer through the worker's reload. The history entry is a fallback
// for browsers that disallow session storage.
function rememberUpdateProgress(elapsed:number) {
 try { sessionStorage.setItem(progressKey,String(elapsed)) }
 catch { history.replaceState({...history.state,[progressKey]:elapsed},'') }
}
function takeUpdateProgress() {
 let elapsed:unknown = history.state?.[progressKey]
 if(elapsed!==undefined){
  const rest={...history.state}
  delete rest[progressKey]
  history.replaceState(rest,'')
 }else{
  try {
   elapsed=Number(sessionStorage.getItem(progressKey))
   sessionStorage.removeItem(progressKey)
  } catch { return 0 }
 }
 return typeof elapsed==='number' && Number.isFinite(elapsed) && elapsed > 0 ? elapsed : 0
}
const launchProgress = takeUpdateProgress()
const alreadyShown = launchProgress >= minimumMs
const minimumElapsed = ref(alreadyShown)
const installingAtLaunch = ref(false)
const content = ref<HTMLElement>()
const pendingArtwork = provideLaunchArtwork()
const imagesReady = ref(false)
const timedOut = ref(false)
const revealed = ref(false)
const starting = computed(() => !revealed.value || installingAtLaunch.value)
let artworkTimer: number

// Mount the route under cover so downloads overlap the chase. Cached launches
// must not depend on a successful background sync or a responsive image server.
watch(() => state.booted && minimumElapsed.value, async ready => {
 if (!ready) return
 artworkTimer = window.setTimeout(() => { timedOut.value = true }, 3000)
 await router.isReady().catch(() => {})
 await nextTick()
 const images = Array.from(content.value?.querySelectorAll('img:not([loading="lazy"])') ?? []) as HTMLImageElement[]
 if (activeUser.value) {
  for (const src of [bank, wordmark]) {
   const image = new Image()
   image.src = src
   images.push(image)
  }
 }
 await Promise.allSettled(images.map(image => image.decode()))
 imagesReady.value = true
}, { flush:'post' })
watch(() => timedOut.value || (imagesReady.value && !pendingArtwork.value), ready => {
 if (ready) {
  clearTimeout(artworkTimer)
  revealed.value = true
 }
}, { flush:'post' })
let minimumTimer: number
let launchMinimum: Promise<void>
startMoments()
onMounted(async()=>{
 launchMinimum = alreadyShown ? Promise.resolve() : new Promise<void>(resolve=>{
  minimumTimer=window.setTimeout(()=>{
   minimumElapsed.value=true
   resolve()
  },minimumMs-launchProgress)
 })
 pwaRegistration=registerPwa()
 await boot()
 // Existing unread notifications on launch belong in the inbox, not a new banner.
 initialSyncDone.value=true
 stopSync=startSynchronization(()=>refreshApp(false))
 // An update reload has just activated the new worker. Don't start another check on that reload.
 if(state.hasCache&&!launchProgress){
  refreshInFlight=checkUpdate('launch').finally(()=>{refreshInFlight=undefined})
 }
})
onUnmounted(()=>{clearTimeout(minimumTimer);clearTimeout(artworkTimer);stopSync?.()})
import AppIcon from './components/AppIcon.vue'
import HouseholdMenu from './components/HouseholdMenu.vue'
import BrandLogo from './components/BrandLogo.vue'
import PullToRefresh from './components/PullToRefresh.vue'
import NotificationBanner from './components/NotificationBanner.vue'
import NotificationPrompt from './components/NotificationPrompt.vue'
import MobileNavigation from './components/MobileNavigation.vue'
const entered=computed(()=>!starting.value&&state.hasCache&&!!household.value&&!!activeUser.value)
function refreshApp(pulled=true):Promise<void>{
 if(updateStarted.value!==null||installingAtLaunch.value)return Promise.resolve()
 // A foreground event can arrive after the data pull, while the update check is still waiting.
 if(refreshInFlight)return pulled?refreshInFlight.then(()=>refreshApp()):synchronize()
 refreshInFlight=syncAndUpdate(pulled).finally(()=>{refreshInFlight=undefined})
 return refreshInFlight
}
async function syncAndUpdate(pulled:boolean){
 const started=performance.now()
 await synchronize()
 await checkUpdate(pulled?'pull':'foreground',started)
}
function canApplyUpdate(){
 return state.online&&state.booted&&!state.busy&&!state.syncing&&!state.pending.length&&!state.error&&
  document.visibilityState==='visible'&&!document.querySelector('dialog[open],[data-defer-app-update]')&&
  !document.activeElement?.matches('input,textarea,select,[contenteditable]')
}
async function checkUpdate(source:'launch'|'pull'|'foreground',started=performance.now()){
 if(!state.online||state.error||state.pending.length||updateStarted.value!==null)return
 const pulled=source==='pull'
 const atLaunch=source==='launch'||starting.value
 await pwaRegistration
 const showUpdate=()=>{
  if(!canApplyUpdate())return
  // Keep the mounted chase running. A late check must never bring it back over the dashboard.
  if(atLaunch)installingAtLaunch.value=starting.value
  else if(pulled)updateStarted.value??=performance.now()
 }
 const available=await checkForAppUpdate(showUpdate)
 if(available){
  showUpdate() // An already downloaded version skips the installing phase.
  if(atLaunch)await launchMinimum
  if(pulled)await new Promise(resolve=>setTimeout(resolve,Math.max(0,650-(performance.now()-started))))
  if(canApplyUpdate()&&await applyUpdate()){
   if(atLaunch)rememberUpdateProgress(minimumMs)
   else if(updateStarted.value!==null)rememberUpdateProgress(performance.now()-updateStarted.value)
   location.reload()
   return
  }
 }
 installingAtLaunch.value=false
 if(pulled)updateStarted.value=null
}
</script>
<template>
 <div :inert="updateStarted!==null" :aria-hidden="updateStarted!==null||undefined">
 <a href="#main" class="skip-link">Skip to content</a>
 <PullToRefresh :class="{'app-entered':entered}" @error="setError" :refresh="refreshApp" :disabled="!entered||state.busy">
 <template #header><header v-if="entered" class="app-header"><RouterLink to="/" class="wordmark" aria-label="PigPen home"><BrandLogo /></RouterLink><div class="header-actions"><HouseholdMenu :profile="activeUser" :household-name="household?.name" /></div></header></template>
 <main v-if="starting" class="entry-screen loading-screen">
  <StartupLoading v-if="!alreadyShown" :elapsed-ms="launchProgress" />
 </main>
 <main v-show="!starting" ref="content" id="main" tabindex="-1" :class="{'entry-screen':!entered}">
  <div v-if="state.error" role="alert" class="notice error">{{state.error}} <button class="button small" @click="refresh().then(()=>state.error='').catch(setError)">Retry connection</button> <button class="icon-button" aria-label="Dismiss error" @click="state.error=''">×</button></div><div v-if="state.notice" class="notice success" role="status">{{state.notice}} <button class="icon-button" aria-label="Dismiss message" @click="state.notice=''">×</button></div>
  <template v-if="state.booted && state.hasCache"><p v-if="!state.online" class="notice" role="status">Offline · saved on this device</p><PendingPanel /><ProfilesView v-if="!household||!activeUser" entry /><RouterView v-else /></template><section v-else class="card empty"><h1>Unable to connect</h1><p>Connect to your household server to open PigPen for the first time.</p></section>
 </main>
 </PullToRefresh>
 <AppLoading v-if="!starting&&state.hasCache&&state.syncing" compact class="sync-loading" />
 <aside v-if="entered" class="sidebar"><nav aria-label="Main navigation"><RouterLink v-for="[path,label,icon] in mainNavigation" :key="path" :to="path" exact-active-class="active"><AppIcon :name="icon" /><span>{{label}}</span></RouterLink></nav></aside>
 <MobileNavigation v-if="entered" />
 <NotificationBanner v-if="entered&&initialSyncDone" />
 <NotificationPrompt v-if="entered" />
 </div>
 <div v-if="updateStarted!==null" class="loading-screen update-screen">
  <StartupLoading />
 </div>
</template>
<style src="./style.css"></style>
