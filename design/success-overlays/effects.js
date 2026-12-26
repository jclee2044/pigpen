// Draw in CSS pixels around the top edge of a successful action.
window.createBurst = function createBurst(card, target, type, coin) {
  const canvas = document.createElement('canvas')
  canvas.className = 'burst'
  canvas.setAttribute('aria-hidden','true')
  const spread = 1.4
  const timeScale = 2
  const width = 252, height = 172
  canvas.width = width*3
  canvas.height = height*3
  canvas.style.width = width+'px'
  canvas.style.height = height+'px'
  const ctx = canvas.getContext('2d')
  const tau = Math.PI*2
  const clamp = x => Math.min(1,Math.max(0,x))
  const colors = ['#b5446b','#ef9eb2','#81a36d','#e5a632','#d4815f','#659692']
  const duration = (type === 'coins' ? 680 : 790)*timeScale
  const combined = type === 'combined'
  // Choose a few spaced trajectories from each fan, preserving the outer arcs.
  const coinPaths = combined
    ? [[-35,51,13,0],[19,44,12,60]]
    : [[-57,29,11,25],[-26,51,13,0],[22,43,12,62],[-4,33,11,85]]
  const glints = combined
    ? [[-58,-40,8,18],[-8,-57,9,88],[23,-22,7,245]]
    : [[-59,-45,8,18],[5,-57,9,65],[28,-21,7,140],[-26,-28,8,245],
       [-47,-16,6,77],[-37,-55,6.5,150],[10,-32,6,195]]
  const paperPaths = combined ? [6,9,14,16,21] : [0,2,3,5,6,7,9,10,14,17,20,21]
  let coinDrift = 0, paperDrift = 0

  function place() {
    const a = card.getBoundingClientRect()
    const b = target.getBoundingClientRect()
    const center = b.left-a.left+b.width/2-card.clientLeft
    const x = Math.min(center,card.clientWidth-37)
    // Both layers start at the target. The wider paper fan needs more room.
    const room = card.clientWidth-x
    coinDrift = Math.max(0,30*spread+9-room)
    paperDrift = Math.max(0,68*spread+6-room)
    const left = Math.min(x,card.clientWidth-width/2)
    canvas.style.left = left+'px'
    canvas.style.top = (b.top-a.top-card.clientTop+(target.classList.contains('primary') ? 8 : 1))+'px'
    ctx.setTransform(3,0,0,3,3*(width/2+x-left),3*height*.75)
  }

  function sparkle(x,y,r) {
    ctx.save()
    ctx.translate(x,y)
    ctx.scale(.82,1)
    ctx.beginPath()
    ctx.moveTo(0,-r)
    for(let i=0;i<4;i++) {
      const a = Math.PI/2*i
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

  function coins(t) {
    // A small asymmetric fan biased away from the right screen edge.
    for (const [i,[dx,h,d,delay]] of coinPaths.entries()) {
      const q = clamp((t-delay)/550)
      if (!q || q===1) continue
      const x = (dx*spread-coinDrift)*(1-(1-q)**2)
      const y = -h*spread*4*q*(1-q)
      const spin = .31+.69*Math.abs(Math.cos(tau*q+i*.44))
      const size = d*Math.min(1,q*7,(1-q)*4)
      ctx.save()
      ctx.translate(x,y)
      ctx.rotate(dx*.006+Math.sin(tau*q)*.28)
      ctx.globalAlpha = clamp((.96-q)*4)
      ctx.drawImage(coin,-size*spin/2,-size/2,size*spin,size)
      ctx.restore()
    }
    // Stagger two waves of four-point glints so they last through the descent.
    for (const [i,[dx,dy,r,delay]] of glints.entries()) {
      const q = clamp((t-delay)/417)
      if (!q || q===1) continue
      const fly = 1-(1-q)**4
      const twinkle = Math.sin(q*Math.PI)**.7 * (.86+.14*Math.cos(tau*(q*2+i*.35)))
      sparkle((dx*spread-coinDrift)*fly,(dy*fly+10*q*q)*spread,r*twinkle)
    }
  }

  // Each strip has its own launch time, rotation and fall speed.
  function confetti(t) {
    for(const [index,i] of paperPaths.entries()) {
      const seed = i*2.39996
      const q = clamp((t-i%5*15)/(600+(i%4)*41))
      if (!q || q===1) continue
      const side = i%2 ? 1 : -1
      const reach = side * (2+59*((Math.floor(i/2)*7+i%2*3)%11)/10)
      const x = 3*side*spread+(reach*spread-paperDrift)*(1-(1-q)**2.7)+Math.sin(seed+q*9)*4*q*spread
      const height = 20+Math.cos(seed)*11+(1-Math.abs(reach)/68)*30
      const rise = Math.min(1,q/.39)
      const y = (-height*rise*(2-rise)+Math.max(0,q-.39)**2*(height+20)*2.7)*spread
      const turn = seed+q*(i%3+1)*3.4
      const scale = Math.min(1,q*10)
      ctx.save()
      ctx.translate(x,y)
      ctx.rotate(turn)
      ctx.scale(scale,scale*(.32+.68*Math.abs(Math.sin(turn))))
      ctx.globalAlpha = clamp((1-q)*3.6)
      const colorIndex = combined ? [1,5,2,0,4][index] : (i+Math.floor(i/6))%colors.length
      ctx.fillStyle = ctx.strokeStyle = colors[colorIndex]
      ctx.beginPath()
      if (i%8===2) {
        ctx.lineWidth=2.4
        ctx.lineCap='round'
        ctx.moveTo(-5,0)
        ctx.bezierCurveTo(-1,-6,0,6,5,0)
        ctx.stroke()
      } else if (i%4===0) {
        ctx.arc(0,0,2.4,0,tau)
        ctx.fill()
      } else {
        ctx.roundRect(-1.95,-4.3,3.9,8.6,.8)
        ctx.fill()
      }
      ctx.restore()
    }
  }

  function draw(ms) {
    if (ms < 0 || ms >= duration) {
      canvas.remove()
      return
    }
    if (!canvas.isConnected) card.append(canvas)
    ctx.resetTransform()
    ctx.clearRect(0,0,canvas.width,canvas.height)
    place()
    const t = ms/timeScale
    if (type !== 'coins') confetti(t)
    if (type !== 'confetti') coins(combined ? t-45 : t)
  }
  return {draw, duration}
}
