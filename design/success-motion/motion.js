// One-shot illustrations. Times are seconds, positions use a 400 × 238 stage.
window.successScene = function successScene(canvas, kind, coin) {
  const ctx = canvas.getContext('2d')
  const { sidePig, frontPig, shadow, art, spark, oval, path, at, alpha,
    step, between, arc, easeOut, mix, tau } = window.penArt(ctx, { coin })
  const amber = '#e89d2d', rose = '#c85a7e'
  const colors = ['#b14366', '#de885a', '#f5b530', '#75955d', '#ed839e', '#599998']
  const floor = 213

  function star(x, y, size, fill, angle = 0) {
    at(x, y, angle, size, size, () => spark(0, 0, 1, fill))
  }

  function coins(t) {
    const launches = [
      // Launch time, flight time, origin, height above midline, diameter
      [0, .54, 34, 148, 104, 36],
      [.18, .59, 361, 124, 109, 38],
      [.39, .61, 60, 150, 122, 44],
    ]
    const size = 1.16, slotX = 200 - 32 * size
    let press = 0, lift = 0
    for (const [start, flight] of launches) {
      const impact = t - start - flight
      press += arc(step(impact, -.046, .084)) - .42 * arc(step(impact, .084, .18))
    }
    const hop = step(t, 1.083, 1.355)
    lift = 58 * hop * (1 - hop)
    press += .73 * arc(step(t, 1.355, 1.47))
    const squash = 1 - .105 * press
    const y = floor - 51 * size * squash - lift
    const slotY = y - 35 * size * squash
    const watch = arc(step(t, 0, 1.02))
    const joy = between(t, .87, 1.15)
    shadow(198, floor, 84 - lift * .75, 7)
    sidePig(200, y, {
      size, squash, slot:-32, headTilt:-.20 * watch + .09 * press - .075 * joy,
      look:-3 * watch, lookY:-3 * watch, mood:joy > .28 ? 'happy' : 'smile',
      blink:press > .64 || joy > .7, hips:[-49,-23,32],
      legs:[[-.57*lift,-.26*lift],[0,-.15*lift],[.69*lift,-.35*lift]],
      hand:{x:14 + .62 * lift, y:33 - .91 * lift, bend:8}
    })

    for (const [start, flight, x0, y0, height, diameter] of launches) {
      const u = (t - start) / flight
      const direction = Math.sign(slotX - x0)
      if (u > 0 && u < 1) {
        const position = q => [
          slotX + (x0 - slotX) * (1 - q) ** 1.55,
          mix(y0, 138, q) - 4 * height * q * (1 - q)
        ]
        const [x, cy] = position(u)
        // Short, tapering comet trail follows the same parabola as the coin.
        for (let i = 1; i <= 15; i++) {
          const q = u - .013 * i
          if (q < 0) break
          const [a,b] = position(q)
          const radius = 3.6 * (1 - i/16)
          alpha(.72 * (1 - i/16), () => oval(a,b,radius,radius,'#f4b334'))
        }
        const roll = direction * (.35 * Math.sin(u * tau) + .16)
        const spin = .17 + .83 * Math.abs(Math.cos(2.5 * Math.PI * u))
        const width = diameter * easeOut(step(u,0,.18)) * (1 - .23 * between(u,.77,1))
        ctx.save()
        if (u > .7) {
          ctx.beginPath()
          ctx.rect(0, 0, 400, slotY)
          ctx.clip()
        }
        art('coin', x, cy, width, roll, spin, 1)
        ctx.restore()
        if (u > .28 && u < .61) {
          star(x - width*.30, cy - width*.32, 7*arc(step(u,.28,.61)), '#fffdf0')
        }
      }
      const hit = step(t - start - flight, -.04, .19)
      if (hit > 0 && hit < 1) {
        const pop = arc(hit)
        star(slotX,slotY-7-19*hit,13*pop,'#fffdf2')
        for (const sign of [-1,1]) {
          star(slotX+sign*(12+22*hit),slotY-5-21*hit,8*pop,amber,.2*sign)
        }
      }
    }
    const shine = arc(step(t,.97,1.47))
    star(81,112-11*shine,6+6*shine,amber,.1)
    star(94,95,3.5+2*shine,rose)
    star(312,78-9*shine,8+6*shine,amber,-.18)
    star(329,91,4+2*shine,rose)
    if (shine > 0) star(205,60-15*shine,12*shine,amber)
  }

  // One repeatable scatter pattern keeps consecutive replays comparable.
  let seed = 46
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  const pieces = Array.from({length:54}, (_, i) => ({
    side:i%2 ? -1 : 1, start:.105+random()*.145, speed:.31+random()*.16,
    reach:21+random()*133, height:69+random()*105,
    size:3.2+random()*3.7, color:colors[i%colors.length],
    phase:random()*tau, spin:(random()-.5)*16, type:i%10
  }))

  function paper(t) {
    for (const p of pieces) {
      const age = t-p.start
      if (age <= 0 || age > 1.28) continue
      const up = step(age,0,p.speed), down = Math.max(0,age-p.speed)
      const travel = 1 - Math.exp(-4.5*age)
      const x = 200 + p.side * (58 + (p.reach-43)*travel + 12*Math.sin(age*8+p.phase)*age)
      const y = 190 - p.height * up * (2-up) + 300*down*down
      if (y > 222) continue
      const turn = p.phase + p.spin*age
      const scale = p.size * easeOut(step(age,0,.09))
      const fade = (1-between(age,.78,1.28)) * (1-between(y,193,222))
      alpha(fade, () => at(x,y,turn,scale,scale*(.20+.80*Math.abs(Math.cos(turn))),()=>{
        if (p.type === 0) {
          path('M0 1C-2 -.35 -.7 -1.65 0 -.64C.7 -1.65 2 -.35 0 1Z',p.color)
        } else if (p.type === 1 || p.type === 2) {
          path('M-1.8 0Q-1 -1.3 0 0T1.8 0',null,p.color,.58)
        } else if (p.type === 3) {
          oval(0,0,.68,.68,p.color)
        } else {
          ctx.fillStyle = p.color
          ctx.beginPath()
          ctx.roundRect(-.5,-1.12,1,2.24,.24)
          ctx.fill()
        }
      }))
    }
  }

  function confetti(t) {
    const jump = step(t,.15,.69)
    const air = 4 * jump * (1-jump)
    const settle = step(t,.785,1.025)
    const rebound = 4 * settle * (1-settle)
    const lift = 50*air + 8*rebound
    const compress = .16*arc(step(t,0,.15)) + .14*arc(step(t,.69,.785))
      + .05*arc(step(t,1.025,1.15))
    const arms = between(t,.085,.32) - between(t,.57,1.08)
    const squash = 1-compress+.065*arc(step(t,.15,.30))
    const size = .87
    const sway = Math.sin(jump*tau)*.095 - .05*rebound
    shadow(200,floor,52-lift*.43,7-lift*.045)
    paper(t)
    frontPig(200, floor-99*size*squash-lift, {
      size, squash, tilt:sway, headTilt:-.12*air+.10*rebound+.075*between(t,1,1.3),
      happy:t<.17?'smile':'happy', blink:(t>.21 && t<.64)||compress>.08,
      feet:[[-25-23*air,91-18*air],[25+21*air,91-12*air]],
      left:[-59-17*arms,43-61*arms], right:[59+17*arms,43-64*arms],
      elbows:[-14,14], knees:[-8,8]
    })
    const pop = arc(step(t,.18,.9))
    star(110-14*pop,87-25*pop,7+6*pop,rose,.1)
    star(96-14*pop,103-25*pop,4+2*pop,amber)
    star(288+17*pop,72-14*pop,9+4*pop,amber,-.14)
    star(304+17*pop,87-14*pop,4+2*pop,rose)
  }

  return {
    duration:kind === 'coins' ? 1.47 : 1.53,
    poster:kind === 'coins' ? .445 : .46,
    draw(t) {
      ctx.setTransform(canvas.width/400,0,0,canvas.height/238,0,0)
      ctx.clearRect(0,0,400,238)
      ctx.lineJoin = ctx.lineCap = 'round'
      if (kind === 'coins') coins(t)
      else confetti(t)
    }
  }
}
