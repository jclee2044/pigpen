'use strict'

const root = document.documentElement
const systemTheme = matchMedia('(prefers-color-scheme: dark)')
const systemMotion = matchMedia('(prefers-reduced-motion: reduce)')
const themeToggle = document.querySelector('#theme-toggle')
const motionToggle = document.querySelector('#reduce-motion')
const motionLabel = document.querySelector('#motion-label')
const camera = document.querySelector('#camera-demo')
const previewStatus = camera.querySelector('#camera-status')
const liveStatus = camera.querySelector('[data-live]')
const captureMode = camera.querySelector('.mock-camera-mode')
const modeButtons = camera.querySelectorAll('[data-mode-option]')
let themeOverride = false
let timers = []
let mascotReplayCount = 0

const mascotDemos = [...document.querySelectorAll('[data-mascot-demo]')].map(card => {
  const image = card.querySelector('img')
  return {
    button: card.querySelector('[data-replay-pig]'),
    image,
    source: image.src,
    duration: Number(card.dataset.duration),
    readingStatus: card.querySelector('[data-reading-status]'),
    timeout: undefined,
  }
})

function setTheme(dark) {
  root.dataset.theme = dark ? 'dark' : 'light'
  themeToggle.setAttribute('aria-pressed', String(dark))
}

setTheme(systemTheme.matches)
themeToggle.addEventListener('click', () => {
  themeOverride = true
  setTheme(root.dataset.theme !== 'dark')
})
systemTheme.addEventListener('change', event => {
  if (!themeOverride) setTheme(event.matches)
})

function stop() {
  for (const timer of timers) clearTimeout(timer)
  timers = []
}

function isLongReceipt() {
  return camera.dataset.mode === 'long'
}

function setCamera(step, message, running = false, pulse = false) {
  camera.dataset.step = String(step)
  camera.dataset.running = String(running)
  camera.dataset.pulse = String(pulse)
  previewStatus.textContent = message
  liveStatus.textContent = message
}

function resetCamera() {
  camera.dataset.resetting = 'true'
  setCamera(0, isLongReceipt() ? 'Frame the top of the receipt' : 'Fit receipt inside the frame')
  // Commit the reset before replaying so repeated clicks start at rest.
  void camera.offsetWidth
  delete camera.dataset.resetting
}

function finishCapture(pulse = false) {
  setCamera(3, isLongReceipt() ? '3 sections captured · Ready to finish' : 'Photo captured', false, pulse)
}

function endPulse() {
  camera.dataset.pulse = 'false'
}

function replayCamera() {
  stop()
  if (root.dataset.reduced === 'true') {
    finishCapture()
    return
  }
  resetCamera()
  const frames = isLongReceipt() ? [
    [170, () => setCamera(0, 'Move down steadily', true)],
    [540, () => setCamera(1, '1 section captured', true, true)],
    [720, endPulse],
    [1030, () => setCamera(2, '2 sections captured', true, true)],
    [1210, endPulse],
    [1520, () => finishCapture(true)],
    [1700, endPulse],
  ] : [
    [280, () => finishCapture(true)],
    [470, endPulse],
  ]
  timers = frames.map(([delay, show], index) => setTimeout(() => {
    show()
    if (index === frames.length - 1) timers = []
  }, delay))
}

for (const button of modeButtons) {
  button.addEventListener('click', () => {
    const mode = button.dataset.modeOption
    if (camera.dataset.mode === mode) return
    stop()
    camera.dataset.mode = mode
    captureMode.textContent = isLongReceipt() ? 'Long receipt' : 'Photo'
    for (const option of modeButtons) {
      option.setAttribute('aria-pressed', String(option === button))
    }
    resetCamera()
  })
}
camera.querySelector('[data-replay]').addEventListener('click', replayCamera)

function finishMascot(demo) {
  clearTimeout(demo.timeout)
  demo.timeout = undefined
  if (demo.readingStatus) demo.readingStatus.textContent = 'Receipt ready to review'
}

function playMascot(demo) {
  clearTimeout(demo.timeout)
  if (root.dataset.reduced === 'true') {
    demo.image.src = demo.source
    finishMascot(demo)
    return
  }

  // A fresh URL restarts the SVG timeline when the same demo is replayed.
  const source = new URL(demo.source)
  source.searchParams.set('replay', String(++mascotReplayCount))
  source.hash = 'play'
  demo.image.src = source.href
  if (demo.readingStatus) demo.readingStatus.textContent = 'Reading receipt…'
  demo.timeout = setTimeout(() => finishMascot(demo), demo.duration)
}

for (const demo of mascotDemos) {
  demo.button.addEventListener('click', () => playMascot(demo))
}
document.querySelector('#play-pig-animations').addEventListener('click', () => {
  for (const demo of mascotDemos) playMascot(demo)
})

function setMotion(reduced) {
  root.dataset.reduced = String(reduced)
  motionToggle.checked = reduced
  motionToggle.disabled = systemMotion.matches
  motionLabel.textContent = systemMotion.matches ? 'Reduced motion (system)' : 'Reduced motion'
  if (!reduced) return

  if (timers.length) {
    stop()
    finishCapture()
  }
  for (const demo of mascotDemos) {
    demo.image.src = demo.source
    if (demo.timeout !== undefined) finishMascot(demo)
  }
}

setMotion(systemMotion.matches)
motionToggle.addEventListener('change', () => setMotion(systemMotion.matches || motionToggle.checked))
systemMotion.addEventListener('change', event => setMotion(event.matches))
