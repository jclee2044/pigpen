import { inject, provide, ref, type InjectionKey } from 'vue'

// Canvas components prepare their own assets outside the DOM image lifecycle.
const beginArtwork: InjectionKey<() => () => void> = Symbol('launch artwork')

export function provideLaunchArtwork() {
 const pending = ref(0)
 provide(beginArtwork, () => {
  pending.value++
  let finished = false
  return () => {
   if (!finished) pending.value--
   finished = true
  }
 })
 return pending
}

export function useLaunchArtwork() {
 return inject(beginArtwork, () => () => {})
}
