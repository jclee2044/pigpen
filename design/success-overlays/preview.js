const el = id => document.getElementById(id)
const preference = matchMedia('(prefers-reduced-motion: reduce)')
const reduce = el('reduce')
reduce.checked = preference.matches
const context = el('context')
const sections = [...document.querySelectorAll('section')]
let previews = []

function createPreview(section) {
  const type = section.dataset.kind
  const action = context.value === 'both' ? (type === 'confetti' ? 'approval' : 'purchase') : context.value
  const sample = section.querySelector('.sample')
  sample.replaceChildren(el(action).content.cloneNode(true))
  for (const face of sample.querySelectorAll('.avatar')) {
    face.append(el(face.classList.contains('second') ? 'other' : 'portrait').content.cloneNode(true))
  }
  const card = sample.querySelector('.card')
  const target = card.querySelector('.target')
  const effect = window.createBurst(card,target,type,el('coin'))
  let frame
  function draw(time) {
    if (action === 'purchase') {
      target.closest('.row').style.visibility = time < 0 ? 'hidden' : 'visible'
    } else {
      const sent = time >= 0
      if (sent !== card.classList.contains('done')) {
        card.classList.toggle('done',sent)
        card.querySelector('.pill').textContent = sent ? 'Approved' : 'Awaiting approval'
        target.textContent = sent ? 'Approved' : 'Approve'
      }
    }
    effect.draw(time)
  }
  function stop() {
    cancelAnimationFrame(frame)
    draw(effect.duration)
  }
  function play(lead = 0) {
    stop()
    if (reduce.checked) return
    const speed = el('slow').checked ? .5 : 1
    const start = performance.now()+lead
    function tick(now) {
      const t = (now-start)*speed
      draw(t)
      if (t < effect.duration) frame = requestAnimationFrame(tick)
    }
    tick(start-lead)
  }
  target.onclick = () => play()
  section.querySelector('.replay').onclick = () => play(180)
  return {play,stop,draw}
}
function replay() { previews.forEach(p=>p.play(180)) }
function reset() {
  previews.forEach(p=>p.stop())
  previews = sections.map(createPreview)
  replay()
}
function setMotion() {
  for (const button of document.querySelectorAll('.replay,#replay-all,#slow')) button.disabled = reduce.checked
  if (reduce.checked) previews.forEach(p=>p.stop())
  else replay()
}
el('theme').onclick = e => {
  const dark = document.documentElement.dataset.theme !== 'dark'
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  e.currentTarget.setAttribute('aria-pressed',String(dark))
}
el('coin').decode().then(() => {
  el('replay-all').onclick = replay
  el('slow').onchange = replay
  context.onchange = reset
  reduce.onchange = setMotion
  preference.onchange = e => {
    reduce.checked = e.matches
    setMotion()
  }
  setMotion()
  reset()
})
