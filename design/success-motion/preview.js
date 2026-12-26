const byId = id => document.getElementById(id)
const reduced = byId('reduced')
const slow = byId('slow')
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)')
reduced.checked = motionPreference.matches
byId('theme').onclick = event => {
  const theme = event.currentTarget
  const dark = document.documentElement.dataset.theme !== 'dark'
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  theme.setAttribute('aria-pressed', String(dark))
  theme.querySelector('use').setAttribute('href',dark ? '#sun' : '#moon')
}

function player(card, kind) {
  const scene = window.successScene(card.querySelector('canvas'),kind,byId('coin'))
  const label = card.querySelector('.confirmation span')
  const original = label.textContent
  const check = card.querySelector('.confirmation path')
  let frame, elapsed = 0
  function paint(t) {
    scene.draw(t)
    check.style.strokeDashoffset = Math.max(0,1-t/.23)
  }
  function still() {
    cancelAnimationFrame(frame)
    paint(reduced.checked ? scene.duration : scene.poster)
  }
  function play() {
    cancelAnimationFrame(frame)
    if (reduced.checked) return still()
    elapsed = 0
    let last = performance.now()
    function advance(now) {
      elapsed += Math.max(0,now-last) / (slow.checked ? 2000 : 1000)
      last = now
      paint(Math.min(elapsed,scene.duration))
      if (elapsed < scene.duration) frame = requestAnimationFrame(advance)
    }
    paint(0)
    frame = requestAnimationFrame(advance)
  }
  card.querySelector('button').onclick = play
  return { play, still, message(text) { label.textContent = text === 'pair' ? original : text } }
}

async function init() {
  await byId('coin').decode()
  const players = [...document.querySelectorAll('article')].map((card,i) => player(card,i ? 'confetti' : 'coins'))
  const both = () => players.forEach(p => p.play())
  function reset() {
    players.forEach(p => p.still())
    for (const control of document.querySelectorAll('.again,#both,#slow')) control.disabled = reduced.checked
  }
  byId('both').onclick = both
  byId('message').onchange = event => {
    players.forEach(p => p.message(event.target.value))
    both()
  }
  reduced.onchange = reset
  slow.onchange = both
  motionPreference.onchange = event => {
    reduced.checked = event.matches
    reset()
  }
  reset()
}
init()
