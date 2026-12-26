// The launch scene uses the same coin, colors and profile as the Home cards.
// Keep the renderer independent of Vue so the launch screen owns its lifetime.
export function createStartupChase(ctx: CanvasRenderingContext2D, coin: HTMLImageElement) {
  const ink = '#71363c', eye = '#41272b', pink = '#ffb4c3', rose = '#f48da3'
  const lightPink = '#ffe2e8', hoof = '#d96f87', shade = '#f7a9b8'
  const scarf = '#49852e', scarfShade = '#38682a', cream = '#fff9ec'
  const tau = Math.PI * 2
  const step = 60 / 120 / 2
  const width = 680, ground = 205, diameter = 168
  const reach = 90, trailingEdge = 76
  const crossing = 3
  const speed = (width + reach + trailingEdge) / crossing
  // The original 0.75-second head start included the coin's full width.
  const gap = 4 * (0.75 * speed - diameter)
  const lead = (diameter + gap) / speed
  const cycle = lead + crossing + 1

  function transform(x: number, y: number, angle: number, sx: number, sy: number, paint: () => void) {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.scale(sx, sy)
    paint()
    ctx.restore()
  }

  function paintShape(shape: Path2D, fill: string | null, stroke: string | undefined, lineWidth: number) {
    if (fill) {
      ctx.fillStyle = fill
      ctx.fill(shape)
    }
    if (stroke) {
      ctx.strokeStyle = stroke
      ctx.lineWidth = lineWidth
      ctx.stroke(shape)
    }
  }

  function path(data: string, fill: string | null, stroke?: string, lineWidth = 2.4) {
    paintShape(new Path2D(data), fill, stroke, lineWidth)
  }

  function oval(x: number, y: number, rx: number, ry: number, fill: string | null, stroke?: string, lineWidth = 2.1) {
    const shape = new Path2D()
    shape.ellipse(x, y, rx, ry, 0, 0, tau)
    paintShape(shape, fill, stroke, lineWidth)
  }

  function glint(x: number, y: number, size: number) {
    if (size <= 0) return
    transform(x, y, 0.12, size, size, () => {
      path('M0 -1 Q.12 -.12 .8 0 Q.12 .12 0 1 Q-.12 .12 -.8 0 Q-.12 -.12 0 -1Z', cream)
    })
  }

  // The rim on the original coin is the strip between two offset circles.
  // Move its grooves with the face, keeping the beveled outline stationary.
  function rollRim(angle: number) {
    const rim = new Path2D()
    rim.arc(174, 163, 136.5, -1.04, 2.095)
    rim.arc(150.4, 149.6, 141, 2.095, -1.04, true)
    rim.closePath()
    ctx.save()
    ctx.clip(rim)
    ctx.fillStyle = '#d98a32'
    ctx.fillRect(0, 0, 324, 312)
    ctx.beginPath()
    for (let i = 0; i < 30; i++) {
      const theta = (angle + tau * i / 30 + 1.04) % tau - 1.04
      if (theta > 2.095) continue
      const x = Math.cos(theta) * 138
      const y = Math.sin(theta) * 138
      ctx.moveTo(150.4 + x, 149.6 + y)
      ctx.lineTo(174 + x, 163 + y)
    }
    ctx.strokeStyle = '#ac622d'
    ctx.lineWidth = 4.5
    ctx.stroke()
    ctx.restore()
  }

  function rollingCoin(seconds: number) {
    const distance = seconds * speed
    const x = distance - diameter / 2
    const angle = distance / (diameter / 2)
    if (x > width + diameter / 2) return
    oval(x, 0, 52, 6, '#71363c21')
    oval(x + 3, -1, 24, 3, '#71363c19')
    const scale = diameter / 296
    transform(x - 162 * scale, -304 * scale, 0, scale, scale, () => {
      ctx.drawImage(coin, 0, 0)
      rollRim(angle)
      transform(150.6, 149.3, angle, 1, 1, () => {
        ctx.beginPath()
        ctx.arc(0, 0, 116, 0, tau)
        ctx.clip()
        ctx.drawImage(coin, -150.6, -149.3)
      })
    })
    const flash = Math.max(0, Math.cos(angle * 2 + 0.3)) ** 5
    glint(x - 62, -142, 13 * flash)
    glint(x - 45, -158, 6 * flash)
    glint(x + 55, -45, 8 * Math.max(0, Math.sin(angle * 2)) ** 6)
  }

  // The profile, eye, snout and smile are the Home scene's side view.
  // Separate ear pivots let the tips trail behind the rise of the head.
  function face(seconds: number, beat: number, lift: number) {
    const flap = Math.sin(beat - 0.58)
    const tilt = -0.018 + 0.032 * Math.cos(beat - 0.9)
    transform(3 + 1.2 * flap, -111 - lift, tilt, 1.045, 1.045, () => {
      transform(32, -33, -0.08 * flap, 1, 1, () => {
        path('M-12 -3 Q-2 -26 12 -18 Q22 -10 15 10', shade, ink, 2.9)
        path('M-2 -5 Q8 -17 12 -12 L11 -2Z', hoof)
      })
      transform(-9, -30, -0.14 - 0.18 * flap, 1, 1, () => {
        path('M-11 5 Q-28 -19 -10 -25 Q7 -30 17 -9', shade, ink, 2.9)
        path('M-12 -7 Q-18 -19 -10 -19 L2 -12Z', hoof)
      })
      path('M-30 -11 C-33 -32 -13 -43 11 -42 C34 -41 51 -30 53 -11 L64 -7 Q72 -3 69 8 Q65 16 53 17 C46 32 28 39 7 37 C-18 36 -31 18 -30 -11Z', pink, ink, 3.1)
      path('M-18 -29 l7 -5', null, lightPink, 3.2)
      oval(26, 12, 10, 5.4, rose)
      path('M22 11 l-2 4 M28 10 l-2 4', null, hoof, 1.4)
      oval(61, 4, 6.5, 9.2, rose, ink, 1.6)
      oval(63, 3, 1.4, 2.8, '#9b475a')
      path('M25 -19 Q31 -24 38 -20', null, ink, 2.1)
      if (seconds > 1.66 && seconds < 1.735) {
        path('M28 -8 Q34 -14 40 -8', null, ink, 2.8)
      } else {
        oval(35, -9, 3.9, 5.8, eye)
        oval(36, -11, 1.2, 1.8, cream)
      }
      path('M31 20 Q42 25 52 16 Q47 32 37 29Z', ink, ink, 1.7)
      path('M37 28 Q41 24 46 25 L43 29Z', hoof)
    })
  }

  function leg(seconds: number, near: boolean, lift: number) {
    const phase = (seconds / step + (near ? 0 : 1)) % 2
    // Keep the hoof fixed on the ground until the push-off.
    // The recovery curls up at the heel, then reaches past the other foot.
    let x: number, y: number
    if (phase < 0.44) {
      x = 16 - speed * step * phase
      y = -8.4
    } else {
      const swing = (phase - 0.44) / 1.56
      const arc = Math.sin(swing * Math.PI)
      const toeOff = 16 - speed * step * 0.44
      x = toeOff + (16 - toeOff) * swing - 38 * Math.sin(tau * swing) * (0.59 + 0.56 * arc)
      y = -8.4 - arc * (8 + 16 * Math.sin(tau * swing) ** 2 + 5 * Math.sin(tau * swing))
    }
    const hip = near ? -13 : 3
    const knee = (x + hip) / 2 + 11 + Math.max(0, -y - 9) * 0.35
    const joint = (y - 38 - lift) / 2 + 3
    const limb = `M${hip} ${-38 - lift} Q${knee} ${joint} ${x} ${y}`
    path(limb, null, ink, 22)
    path(limb, null, near ? shade : '#e996a9', 16.7)
    transform(x, y, (x - 12) * 0.009, 1, 1, () => {
      oval(0, 0, 9.2, 7.5, near ? hoof : '#bf566e', ink, 2.3)
    })
  }

  function reachForCoin(near: boolean, beat: number) {
    // Rotate at the shoulders. The two foreshortened arms reach on
    // opposite halves of a stride and stay tucked under the chin.
    const swing = Math.sin(beat / 2 - 0.7) * (near ? 1 : -1)
    const shoulderX = (near ? 8 : 34) + 1.8 * swing
    const shoulderY = near ? -52 : -66
    const angle = (near ? 0.12 : -0.34) - 0.04 * swing + 0.047 * Math.sin(beat - 1)
    transform(shoulderX, shoulderY, angle, near ? 1.06 : 0.98, near ? 0.98 : 0.85, () => {
      const armColor = near ? shade : '#e996a9'
      // The open end of the contour blends into the shoulder.
      const contour = near
        ? 'M-4 -8 C5 -12 14 -4 23 -4 C31 -4 37 -8 44 -9 L48 6 C35 12 23 15 10 12 Q0 10 -5 4'
        : 'M-4 -9 C11 -6 24 -4 44 -9 L48 6 Q23 12 -5 7'
      path(contour, armColor, ink, 2.9)
      path('M41 -9 Q47 -13 53 -9 Q58 -6 55 -2 Q60 4 53 7 Q49 9 44 7 Q39 0 41 -9Z', near ? hoof : '#bf566e', ink, 2.5)
      path('M55 -2 L51 -1', null, ink, 2)
    })
  }

  function torso(beat: number) {
    // Keep the neck and back steady as the belly settles after each landing.
    const settle = Math.cos(beat - 2.25)
    const low = -21 + 2.5 * settle
    const front = 42 + 1.6 * settle
    const outline = new Path2D()
    outline.moveTo(-20, -81)
    outline.bezierCurveTo(-32, -71, -44, -61, -43, -46)
    outline.bezierCurveTo(-42, -29, -23, low, 1, low)
    outline.bezierCurveTo(28, low, front, -32, front, -47)
    outline.bezierCurveTo(front, -62, 35, -76, 25, -84)
    outline.closePath()
    paintShape(outline, shade, ink, 3)
    oval(14, low - 16, 18, 11.5, pink)
    path('M-34 -54 Q-32 -60 -28 -62', null, lightPink, 3.2)
  }

  function kerchief(beat: number) {
    const flutter = Math.sin(beat - 1.7)
    transform(-27, -79, 0.15 * flutter, 1, 1, () => {
      path('M2 0 C-12 2 -24 6 -42 2 Q-31 21 -1 10Z', scarfShade, ink, 2.4)
      path('M1 1 C-13 -13 -25 -2 -47 -9 Q-37 10 -4 7Z', scarf, ink, 2.4)
      oval(-1, 3, 7, 6, scarf, ink, 2)
    })
    path('M-28 -84 Q-3 -69 36 -81 Q39 -64 30 -55 Q-4 -60 -29 -76Z', scarf, ink, 2.6)
    path('M-11 -71 Q9 -63 29 -68 Q12 -58 -11 -71Z', scarfShade)
  }

  function runner(seconds: number) {
    const x = seconds * speed - reach
    const beat = seconds / step * tau
    const lift = 5.7 * (1 - Math.cos(beat - 1.08))
    const headLift = 5.2 * (1 - Math.cos(beat - 1.36))
    oval(x, 0, 53 - 0.8 * lift, 6, '#71363c21')
    transform(x, 0, 0, 1, 1, () => {
      leg(seconds, false, lift)
      leg(seconds, true, lift)
      transform(-42, -45 - lift, 0.15 * Math.sin(beat - 1.8), 1, 1, () => {
        path('M2 0 C-13 13 -32 -1 -22 -10 C-14 -17 -8 -4 -18 -4', null, ink, 3)
      })
      transform(0, -lift, 0, 1, 1, () => {
        reachForCoin(false, beat)
        torso(beat)
        kerchief(beat)
        reachForCoin(true, beat)
      })
      face(seconds, beat, headLift)
    })
  }

  function puffs(seconds: number) {
    const current = Math.floor(seconds / step)
    for (let footfall = current; footfall >= Math.max(0, current - 1); footfall--) {
      const contact = footfall * step
      const x = contact * speed - reach + 16
      const age = (seconds - contact) / 0.41
      if (x < 0 || x > width || age >= 1) continue
      const size = Math.sin(Math.sqrt(age) * Math.PI * 0.77)
      const drift = (footfall % 2 ? 32 : 39) * age
      transform(x - 6 - drift, -3 - 22 * age, -0.23 * age, size, size, () => {
        ctx.globalAlpha = 1 - age ** 1.8
        path('M17 3 C13 9 5 9 1 7 C-6 12 -15 9 -15 4 C-25 1 -20 -11 -12 -10 C-10 -20 4 -20 7 -11 C14 -12 18 -6 16 -3 Q25 -2 17 3Z', cream, '#b88478', 1.9)
        path('M-14 0 Q-13 -5 -8 -5 M5 5 Q11 6 12 1', null, '#eed6c3', 2)
        oval(-21 - age * 8, 8, 4, 3.2, cream, '#b88478', 1.6)
        oval(-6 - age * 9, -17 - age * 8, 2.4, 2.4, cream, '#b88478', 1.5)
      })
    }
  }

  return function draw(seconds: number) {
    const time = seconds % cycle
    ctx.setTransform(ctx.canvas.width / width, 0, 0, ctx.canvas.height / 234, 0, 0)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.clearRect(0, 0, width, 234)
    ctx.translate(0, ground)
    rollingCoin(time)
    const run = time - lead
    if (run >= 0 && run < crossing) {
      puffs(run)
      runner(run)
    }
  }
}
