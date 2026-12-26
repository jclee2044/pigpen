import coinUrl from '../../../assets/moments/gold-coin.png'

// Launch offsets, sizes and delays from the approved Coin sparks preview.
const coins = [[-57,29,11,25],[-26,51,13,0],[22,43,12,62],[-4,33,11,85]] as const
const glints = [
  [-59,-45,8,18],[5,-57,9,65],[28,-21,7,140],[-26,-28,8,245],
  [-47,-16,6,77],[-37,-55,6.5,150],[10,-32,6,195],
] as const
const spread = 1.4
const duration = 1360
const tau = Math.PI * 2
const clamp = (n: number) => Math.max(0,Math.min(1,n))
let coin: HTMLImageElement | undefined
let cancelActive: (() => void) | undefined

function draw(ctx: CanvasRenderingContext2D, image: HTMLImageElement, t: number, drift: number) {
  for (const [i,[dx,h,d,delay]] of coins.entries()) {
    const q = clamp((t-delay)/550)
    if (!q || q === 1) continue
    const spin = .31+.69*Math.abs(Math.cos(tau*q+i*.44))
    const size = d*Math.min(1,q*7,(1-q)*4)
    ctx.save()
    ctx.translate((dx*spread-drift)*(1-(1-q)**2), -h*spread*4*q*(1-q))
    ctx.rotate(dx*.006+Math.sin(tau*q)*.28)
    ctx.globalAlpha = clamp((.96-q)*4)
    ctx.drawImage(image,-size*spin/2,-size/2,size*spin,size)
    ctx.restore()
  }
  for (const [i,[dx,dy,radius,delay]] of glints.entries()) {
    const q = clamp((t-delay)/417)
    if (!q || q === 1) continue
    const fly = 1-(1-q)**4
    const r = radius*Math.sin(q*Math.PI)**.7*(.86+.14*Math.cos(tau*(q*2+i*.35)))
    ctx.save()
    ctx.translate((dx*spread-drift)*fly,(dy*fly+10*q*q)*spread)
    ctx.scale(.82,1)
    ctx.beginPath()
    ctx.moveTo(0,-r)
    for (let corner=0;corner<4;corner++) {
      const a = Math.PI/2*corner
      ctx.quadraticCurveTo(r*.23*(Math.cos(a)+Math.sin(a)),r*.23*(Math.sin(a)-Math.cos(a)),
        r*Math.cos(a),r*Math.sin(a))
    }
    ctx.fillStyle = '#eca619'
    ctx.fill()
    ctx.fillStyle = '#ffe390'
    ctx.beginPath()
    ctx.arc(0,0,r*.19,0,tau)
    ctx.fill()
    ctx.restore()
  }
}

function visibleBox(element: Element | null) {
  if (!element?.isConnected) return
  const box = element.getBoundingClientRect()
  const x = box.left+box.width/2, y = box.top+box.height/2
  if (!element.contains(document.elementFromPoint(x,y))) return
  // A block-level total may be much wider than the amount itself.
  if (element.tagName === 'STRONG') {
    const range = document.createRange()
    range.selectNodeContents(element)
    return range.getBoundingClientRect()
  }
  return box
}

// Capture before the form disappears. Only invoke the returned callback for
// the initiating action, never from background sync or snapshot changes.
export function coinSparksOnSuccess(event: SubmitEvent | MouseEvent) {
  const trigger = 'submitter' in event ? event.submitter ?? event.currentTarget : event.currentTarget
  const button = trigger instanceof HTMLElement ? trigger : null
  const fallback = button?.getBoundingClientRect()
  const route = location.href
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  if (!motion.matches && !coin) {
    coin = new Image()
    coin.src = coinUrl
  }

  return (result: unknown) => {
    // Offline queuing resolves without a record. Leave its pending notice alone.
    if (!result || typeof result !== 'object' || !('id' in result) || typeof result.id !== 'string') return
    if (!coin || !fallback || motion.matches || !button?.isConnected || document.hidden) return
    const id = result.id
    const month = 'transaction_date' in result && typeof result.transaction_date === 'string'
      ? result.transaction_date.slice(0,7) : ''
    const image = coin
    // Keep asset decoding and animation errors out of the submission lifecycle.
    void image.decode().then(() => {
      requestAnimationFrame(() => {
        if (location.href !== route || motion.matches || document.hidden) return
        const amount = document.querySelector('[data-spark-id="'+CSS.escape(id)+'"]')
        const total = month ? document.querySelector('[data-spark-month="'+CSS.escape(month)+'"]') : null
        const anchor = [button,amount,total].find(el => visibleBox(el))
        const dialog = anchor?.closest('dialog[open]')
        if (!dialog && document.querySelector('dialog[open]')) return
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        cancelActive?.()
        canvas.className = 'coin-sparks'
        canvas.setAttribute('aria-hidden','true')
        canvas.width = 600
        canvas.height = 360
        canvas.style.cssText = 'position:fixed;width:200px;height:120px;pointer-events:none;z-index:100'
        // Modal dialogs live in the browser top layer, above even fixed body children.
        const host = dialog ?? document.body
        host.append(canvas)
        const start = performance.now()
        let frame = 0
        function stop() {
          cancelAnimationFrame(frame)
          canvas.remove()
          document.removeEventListener('visibilitychange',stop)
          motion.removeEventListener('change',stop)
          cancelActive = undefined
        }
        const animate = (now: number) => {
          const elapsed = Math.max(0,now-start)
          const box = anchor ? visibleBox(anchor) : fallback
          if (!box || elapsed >= duration || !canvas.isConnected || location.href !== route) return stop()
          const w = document.documentElement.clientWidth
          const x = Math.min(w-22,Math.max(24,box.left+box.width/2))
          const y = Math.min(innerHeight-12,Math.max(96,box.top+(anchor === button ? 8 : 1)))
          const left = Math.max(0,Math.min(x-116,w-200))
          const top = Math.max(0,Math.min(y-100,innerHeight-120))
          canvas.style.left = left+'px'
          canvas.style.top = top+'px'
          ctx.resetTransform()
          ctx.clearRect(0,0,canvas.width,canvas.height)
          ctx.setTransform(3,0,0,3,(x-left)*3,(y-top)*3)
          const drift = Math.max(0,x+51-w)-Math.max(0,96-x)
          draw(ctx,image,elapsed/2,drift)
          frame = requestAnimationFrame(animate)
        }
        cancelActive = stop
        document.addEventListener('visibilitychange',stop)
        motion.addEventListener('change',stop)
        frame = requestAnimationFrame(animate)
      })
    }).catch(() => { /* A missing decorative image must not affect the saved action. */ })
  }
}
