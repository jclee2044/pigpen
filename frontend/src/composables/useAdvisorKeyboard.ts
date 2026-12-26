import { onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'

export function useAdvisorKeyboard(
  frame: Ref<HTMLElement | undefined>,
  expanded: Readonly<Ref<boolean>>,
  { dockToKeyboard = false } = {},
) {
  const composing = ref(false)
  const root = document.documentElement
  const viewport = window.visualViewport
  let restingHeight = window.innerHeight
  let keyboardVisible = false
  let savedScroll = 0
  let navTimer = 0
  let blurTimer = 0
  let draftScrollFrame = 0
  let draftScrollTarget = 0
  let draftScrollMain: HTMLElement | undefined
  function stopDraftScroll() {
    cancelAnimationFrame(draftScrollFrame)
    draftScrollFrame = 0
    draftScrollMain?.removeEventListener('wheel', stopDraftScroll)
    draftScrollMain?.removeEventListener('touchstart', stopDraftScroll)
    draftScrollMain = undefined
  }
  function scrollDraft(main: HTMLElement, target: number) {
    target = Math.max(0, Math.min(target, main.scrollHeight - main.clientHeight))
    if (draftScrollMain === main && draftScrollFrame && Math.abs(target - draftScrollTarget) < 1) return
    stopDraftScroll()
    const start = main.scrollTop
    if (Math.abs(target - start) < 1 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      main.scrollTop = target
      return
    }
    draftScrollMain = main
    draftScrollTarget = target
    main.addEventListener('wheel', stopDraftScroll, { passive: true })
    main.addEventListener('touchstart', stopDraftScroll, { passive: true })
    const started = performance.now()
    function step(now: number) {
      const progress = Math.min(1, (now - started) / 260)
      main.scrollTop = start + (target - start) * (1 - (1 - progress) ** 3)
      if (progress < 1) draftScrollFrame = requestAnimationFrame(step)
      else stopDraftScroll()
    }
    draftScrollFrame = requestAnimationFrame(step)
  }
  function focusComposer() {
    clearTimeout(blurTimer)
    composing.value = true
  }
  function blurComposer() {
    composing.value = false
    clearTimeout(navTimer)
    root.classList.remove('advisor-awaiting-keyboard')
    clearTimeout(blurTimer)
    // Keyboard dismissal may end without a final visualViewport event in Safari.
    // Keep its closing frames, but never leave an unfocused composer locking the page.
    blurTimer = window.setTimeout(() => {
      if (composing.value) return
      keyboardVisible = false
      layout()
    }, 500)
  }
  function rememberViewport() {
    if (!keyboardVisible && !composing.value) restingHeight = viewport?.height ?? window.innerHeight
  }

  // Handle the first tap inside the user gesture so the browser opens the native
  // keyboard without first centering the input. Drags and caret edits stay native.
  let touchOrigin: Touch | undefined
  function startTouch(event: TouchEvent) {
    touchOrigin = event.touches.length === 1 && event.target !== document.activeElement ? event.touches[0] : undefined
  }
  function moveTouch(event: TouchEvent) {
    const touch = event.touches[0]
    if (!touchOrigin || !touch || event.touches.length !== 1 ||
        Math.hypot(touch.clientX - touchOrigin.clientX, touch.clientY - touchOrigin.clientY) > 8) touchOrigin = undefined
  }
  function endTouch(event: TouchEvent) {
    const tap = touchOrigin
    touchOrigin = undefined
    if (!tap || event.touches.length || !event.cancelable) return
    event.preventDefault()
    focusInput(event.currentTarget as HTMLTextAreaElement)
  }

  function focusInput(input: HTMLTextAreaElement) {
    rememberViewport()
    root.classList.add('advisor-awaiting-keyboard')
    clearTimeout(navTimer)
    navTimer = window.setTimeout(() => root.classList.remove('advisor-awaiting-keyboard'), 500)
    input.focus({ preventScroll: true })
  }

  // Only the content between the two bars is resized. Keep listening through
  // blur, since the keyboard can finish closing after the input loses focus.
  let layoutWidth = window.innerWidth
  function layout({ resizedCard = false } = {}) {
    const visible = viewport?.height ?? window.innerHeight
    if (window.innerWidth !== layoutWidth || (!composing.value && !keyboardVisible)) {
      layoutWidth = window.innerWidth
      restingHeight = window.innerHeight
    }
    const pan = Math.max(0, viewport?.offsetTop ?? 0)
    const lostHeight = restingHeight - visible
    keyboardVisible = (composing.value || keyboardVisible) &&
      (lostHeight > 65 || (composing.value && pan > 64))
    const editing = composing.value || keyboardVisible
    const expandedLayout = expanded.value && !dockToKeyboard
    const locked = expandedLayout || keyboardVisible
    const wasLocked = root.classList.contains('chat-open')
    const drafting = keyboardVisible && !expandedLayout
    const wasDrafting = root.classList.contains('advisor-drafting')
    const previousPan = parseFloat(root.style.getPropertyValue('--chat-pan')) || 0
    const cardTop = drafting && !wasDrafting ? frame.value?.getBoundingClientRect().top : undefined
    if (locked && !wasLocked) savedScroll = window.scrollY
    const dashboardBottom = !wasLocked && drafting && !dockToKeyboard
      ? frame.value?.getBoundingClientRect().bottom : undefined
    root.classList.toggle('advisor-keyboard', keyboardVisible)
    root.classList.toggle('advisor-drafting', drafting)
    root.classList.toggle('review-keyboard', drafting && dockToKeyboard)
    root.classList.toggle('chat-open', locked)
    if (wasDrafting && !drafting) {
      // Cancel any in-flight dashboard scroll before the expanded transcript
      // takes over this container, or before document scrolling is restored.
      stopDraftScroll()
      frame.value?.closest('main')?.scrollTo({ top: 0, behavior: 'instant' })
    }
    if (keyboardVisible) root.classList.remove('advisor-awaiting-keyboard')
    if (editing && pan) root.style.setProperty('--chat-pan', pan + 'px')
    else root.style.removeProperty('--chat-pan')
    if (!locked) {
      root.style.removeProperty('--chat-height')
      if (wasLocked) window.scrollTo(0, savedScroll)
      return
    }
    const nav = document.querySelector<HTMLElement>('.mobile-nav')
    const gap = (nav?.offsetHeight ?? 0) + 4
    const height = keyboardVisible ? visible : Math.min(visible, window.innerHeight - gap)
    if (dashboardBottom !== undefined) {
      // Start docking at the card's existing edge, including on a scrolled Home.
      root.style.setProperty('--chat-height', Math.max(1, dashboardBottom - pan) + 'px')
      frame.value?.getBoundingClientRect()
    }
    root.style.setProperty('--chat-height', height + 'px')
    if (drafting && frame.value) {
      const main = frame.value.closest('main')
      if (main) {
        if (cardTop !== undefined) {
          // Rebase document scrolling into the keyboard's scroll area without
          // moving the card on the first frame. Then reveal it from that position.
          main.scrollTop += frame.value.getBoundingClientRect().top - pan - (cardTop - previousPan)
        }
        const card = frame.value.getBoundingClientRect()
        if (dockToKeyboard) {
          scrollDraft(main, main.scrollTop + card.bottom - main.getBoundingClientRect().bottom)
          return
        }
        const headerHeight = document.querySelector<HTMLElement>('.app-header')?.offsetHeight ?? 0
        const relativeTop = card.top - main.getBoundingClientRect().top
        const cardGap = 16
        const available = visible - headerHeight - cardGap
        // Align the complete card just below the header when it fits. On very
        // short screens keep the input reachable without compressing the card.
        const dockedScroll = main.scrollTop + relativeTop + card.height - (visible - headerHeight)
        const target = card.height <= available
          ? main.scrollTop + relativeTop - cardGap
          : resizedCard ? dockedScroll : Math.max(main.scrollTop, dockedScroll)
        scrollDraft(main, target)
      }
    }
  }
  watch([expanded, composing], ([open], [wasOpen]) => {
    if (wasOpen && !open) {
      // Dismissal ends this editing session. Safari may never restore the exact
      // pre-keyboard height, so its latched keyboard state must not lock the page.
      frame.value?.querySelector<HTMLTextAreaElement>('textarea:focus')?.blur()
      composing.value = false
      keyboardVisible = false
      clearTimeout(blurTimer)
      clearTimeout(navTimer)
      root.classList.remove('advisor-awaiting-keyboard')
    }
    layout()
  }, { flush: 'post' })
  const layoutViewport = () => layout()
  onMounted(() => {
    viewport?.addEventListener('resize', layoutViewport)
    viewport?.addEventListener('scroll', layoutViewport)
    window.addEventListener('resize', layoutViewport)
  })
  watch(frame, (card, _, cleanup) => {
    if (!card) return
    const observer = new ResizeObserver(() => {
      if (keyboardVisible && (dockToKeyboard || !expanded.value)) layout({ resizedCard: true })
    })
    observer.observe(card)
    cleanup(() => observer.disconnect())
  }, { flush: 'post' })
  onBeforeUnmount(() => {
    viewport?.removeEventListener('resize', layoutViewport)
    viewport?.removeEventListener('scroll', layoutViewport)
    window.removeEventListener('resize', layoutViewport)
    clearTimeout(navTimer)
    clearTimeout(blurTimer)
    stopDraftScroll()
    root.classList.remove('chat-open', 'advisor-keyboard', 'advisor-drafting', 'advisor-awaiting-keyboard', 'review-keyboard')
    root.style.removeProperty('--chat-pan')
    root.style.removeProperty('--chat-height')
  })
  function cancelTouch() { touchOrigin = undefined }

  return { composing, focusComposer, blurComposer, rememberViewport, startTouch, moveTouch, cancelTouch, endTouch, focusInput }
}
