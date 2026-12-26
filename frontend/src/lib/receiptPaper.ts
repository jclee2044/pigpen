import type { FramePose } from './receiptOverlap'

// Trace the outside of the sheet in a small camera frame. Coordinates are
// pixel boundaries; both the camera JPEG and the growing strip use this path.
interface Edge {
  positions: number[]
  slope: number
  found: boolean
  partial: boolean
}
export interface PaperOutline {
  width: number
  height: number
  left: number[]
  right: number[]
  top: number[]
  bottom: number[]
  tilt: number
  bothSides: boolean
  sides?: { left: number[]; right: number[] }
  sheet?: { left: number[]; right: number[]; topSlope: number; bottomSlope: number; printSlope?: number }
  bottomVisible: boolean
}

function median(values: number[]) {
  values.sort((a, b) => a - b)
  return values[Math.floor(values.length / 2)]!
}

const medianOfThree = (a: number, b: number, c: number) => a + b + c - Math.max(a, b, c) - Math.min(a, b, c)

// Close small dark gaps in the lightness image so printed letters don't
// compete with the outline. The mask is used only for measuring the edges.
function paperLightness(data: Uint8ClampedArray, width: number, height: number) {
  const light = new Uint8Array(width * height)
  for (let i = 0; i < light.length; i++) {
    const r = data[4 * i]!, g = data[4 * i + 1]!, b = data[4 * i + 2]!
    const chroma = Math.max(r, g, b) - Math.min(r, g, b)
    light[i] = Math.max(0, (r + 2 * g + b) / 4 - .85 * chroma)
  }
  return closeInk(light, width, height)
}

function closeInk(light: Uint8Array, width: number, height: number) {
  let scratch: Uint8Array = new Uint8Array(light.length)
  const radius = Math.max(2, Math.round(Math.min(width, height) * .012))
  for (const expand of [true, false]) {
    for (const vertical of [false, true]) {
      const stride = vertical ? width : 1
      const length = vertical ? height : width
      for (let i = 0; i < light.length; i++) {
        const p = vertical ? Math.floor(i / width) : i % width
        let value = light[i]!
        for (let k = Math.max(-p, -radius); k <= Math.min(length - 1 - p, radius); k++) {
          const neighbor = light[i + k * stride]!
          value = expand ? Math.max(value, neighbor) : Math.min(value, neighbor)
        }
        scratch[i] = value
      }
      ;[light, scratch] = [scratch, light]
    }
  }
  return light
}

interface Point { at: number; depth: number }
function traceEdge(light: Uint8Array, width: number, height: number, vertical: boolean, reverse: boolean, from: number, to: number, sweep = false): Edge {
  const count = vertical ? width : height
  const length = vertical ? height : width
  const limit = Math.floor(length * .69)
  const band = Math.max(2, Math.round(length * .013))
  const probes: Point[] = []
  const fallback = { positions: Array<number>(count).fill(reverse ? length : 0), slope: 0, found: false, partial: false }
  const step = Math.max(1, Math.round((to - from) / 60))
  for (let at = 0; at < count; at += step) {
    const start = vertical ? at : width * at
    const stride = vertical ? width : 1
    const pixel = (d: number) => light[start + stride * (reverse ? length - 1 - d : d)]!
    // Prefer the exterior transition. A printed rule or a fold has paper
    // on its far side too, even when its immediate edge has high contrast.
    const interior = medianOfThree(pixel(Math.floor(length * .43)), pixel(Math.floor(length * .50)), pixel(Math.floor(length * .57)))
    const border = pixel(0)
    const polarity = border - interior > 16 ? -1 : 1
    let best = 9, position = 0
    for (let d = 1; d < limit; d++) {
      const inside = pixel(Math.min(length - 1, d + band))
      if (inside < 53) continue
      const outer = pixel(Math.max(0, d - band))
      const distant = medianOfThree(pixel(Math.floor(d * .25)), pixel(Math.floor(d * .6)), pixel(Math.max(0, d - 3 * band)))
      const contrast = Math.min(polarity * (inside - outer), polarity * (inside - distant) + 4, polarity * (inside - border) + 4)
      // A bright stripe on a patterned surface can be stronger than the
      // paper edge. Check for a dark or saturated gap back towards the print.
      if (sweep && contrast >= 8 &&
          Math.min(inside, pixel(d + 2 * band), pixel(d + 3 * band)) < interior * .65) continue
      const gradient = polarity * (pixel(d) - pixel(d - 1))
      const score = contrast + Math.min(contrast, Math.max(0, gradient)) * .7
      if (contrast >= 8 && score > best * 1.08) {
        best = score
        position = d
      }
    }
    if (position) probes.push({ at, depth: position })
  }
  // Across a visible side, separate border samples follow one straight or
  // gently curved path. Reject unrelated edges in a textured tabletop.
  const samples = probes.filter(p => p.at >= from && p.at < to)
  const minVotes = Math.max(5, Math.ceil((to - from) / step * (vertical ? .65 : .40)))
  const partialVotes = vertical ? minVotes : Math.max(5, Math.ceil(minVotes * .55))
  if (samples.length < partialVotes) return fallback
  let inliers: Point[] = [], slope = 0, intercept = 0, bestCost = Infinity
  const tolerance = Math.max(2, length * .023)
  for (let i = 0; i < samples.length; i += 2) {
    const a = samples[i]!
    for (let j = i; j < samples.length; j += 2) {
      const b = samples[j]!
      if (i !== j && b.at - a.at < (to - from) * .2) continue
      const m = i === j ? 0 : (b.depth - a.depth) / (b.at - a.at)
      if (Math.abs(m) > .65) continue
      const c = a.depth - m * a.at
      const hits = samples.filter(p => Math.abs(p.depth - m * p.at - c) <= tolerance)
      // A tilted long edge may enter the camera partway down the frame.
      // Count its visible portion when the fitted line crosses the frame.
      const clipped = Math.min(m * from + c, m * to + c) < 0
      const required = clipped ? partialVotes : minVotes
      if (hits.length < Math.max(required, inliers.length)) continue
      const cost = hits.reduce((s, p) => s + Math.abs(p.depth - m * p.at - c), 0)
      if (hits.length === inliers.length && cost >= bestCost) continue
      inliers = hits; slope = m; intercept = c; bestCost = cost
    }
  }
  if (inliers.length < partialVotes) return fallback
  // Follow bowed edges using nearby measurements. Extrapolate the fitted
  // edge where the top/bottom of the paper leaves no usable samples.
  const deviation = sweep || inliers.length < (to - from) / step * .6 ? tolerance : length * .09
  const path = probes.filter(p => Math.abs(p.depth - slope * p.at - intercept) <= deviation)
  const positions: number[] = []
  for (let at = 0; at < count; at++) {
    const nearby = path.filter(p => Math.abs(p.at - at) <= Math.max(2 * step, count * (sweep ? .095 : .035)))
    const residual = nearby.length >= 2 ? median(nearby.map(p => p.depth - slope * p.at - intercept)) : 0
    const depth = Math.max(0, Math.min(length, slope * at + intercept + residual + .65))
    positions.push(reverse ? length - depth : depth)
  }
  if (sweep) {
    // Smooth the residuals, keeping the fitted slope at either end. This
    // avoids magnifying a one-pixel measuring step in the full-size photo.
    const residuals = positions.map((p, at) => (reverse ? length - p : p) - slope * at)
    const radius = Math.ceil(count * .045)
    for (let at = 0; at < count; at++) {
      const window = residuals.slice(Math.max(0, at-radius), at+radius+1)
      const depth = slope * at + window.reduce((a,b) => a+b, 0) / window.length
      positions[at] = Math.max(0, Math.min(length, reverse ? length - depth : depth))
    }
  }
  return { positions, slope: reverse ? -slope : slope, found: true, partial: inliers.length < minVotes }
}

// A sleeve or trouser leg can have a stronger outline than the slip on it.
// Look outwards from the paper for a sustained change in colour, ignoring
// everything beyond that transition (including bright gaps beside the fabric).
function neutralSheet(data: Uint8ClampedArray, width: number, height: number) {
  // Compare colour with the paper under the current lighting. Pale fabric
  // can be nearly grey, but its colour cast differs from that of the sheet.
  const reds: number[] = [], blues: number[] = [], brightness: number[] = []
  for (let y = .3; y < .71; y += .04) for (let x = .4; x < .61; x += .025) {
    const i = 4 * (Math.floor(height*y) * width + Math.floor(width*x))
    reds.push(data[i]! - data[i+1]!)
    blues.push(data[i+2]! - data[i+1]!)
    brightness.push(data[i+1]!)
  }
  const red = median(reds), blue = median(blues), white = median(brightness)
  // Tinted stock can change colour significantly in shadow. Its brightness
  // boundary is more reliable than a colour match to the center.
  if (Math.max(Math.abs(red), Math.abs(blue), Math.abs(red-blue)) >= 15) return
  // A white surround can be brighter than the actual paper. Ignore it
  // only when the sampled paper itself is clearly below saturation.
  const floor = Math.max(60, white * .48)
  const distance = new Uint8Array(width * height)
  for (let i = 0; i < distance.length; i++) {
    const r = data[4*i]!, g = data[4*i+1]!, b = data[4*i+2]!
    const dr = r - g - red, db = b - g - blue
    distance[i] = g > floor && (white > 240 || g < 249)
      ? Math.min(255, Math.max(Math.abs(dr), Math.abs(db), Math.abs(dr-db))) : 255
  }
  function outline(limit: number) {
    const mask = distance.map(value => value < limit ? 1 : 0)
    // Isolated pale threads must not bridge the gap between paper and fabric.
    const dense = new Uint8Array(mask.length)
    for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
      const i = y * width + x
      let count = 0
      for (const row of [i-width, i, i+width]) count += mask[row-1]! + mask[row]! + mask[row+1]!
      if (count >= 5) dense[i] = 255
    }
    return centeredSheet(closeInk(dense, width, height), width, height)
  }
  // A cream tabletop can match the loose mask all the way to its own
  // edge. Try a second fit, but require a sustained colour step across
  // each newly cut side. A shadow can change the cast of the paper too.
  // Dim light compresses the differences between the RGB channels.
  const limit = Math.max(8, Math.min(10, Math.round(white / 20)))
  const broad = outline(15), narrow = outline(limit)
  if (!narrow) return broad
  const band = Math.max(3, Math.round(width * .025))
  const refine = (side: 'left' | 'right') => {
    const direction = side === 'left' ? 1 : -1
    let moved = 0, votes = 0, inkRows = 0
    for (let y = Math.floor(height*.1); y < height*.9; y++) {
      const x = Math.round(narrow[side].positions[y]!)
      const prior = broad?.[side].positions[y] ?? (side === 'left' ? 0 : width)
      if ((x-prior)*direction < band) continue
      moved++
      // Repeated short dark strokes beyond the proposed edge can be
      // letters on shaded paper. A horizontal table seam stays dark
      // across the row, so it does not count as a stroke.
      for (let d = 2; d < Math.abs(x-prior)-2; d++) {
        const j = 4*(y*width + x-direction*d)+1
        if (Math.min(data[j-8]!, data[j+8]!) - data[j]! > 38) {
          if (++inkRows > height*.025) return broad?.[side]
          break
        }
      }
      if (x < band || x + band >= width) continue
      const i = y*width+x
      const inside = distance[i+direction*band]!, outside = distance[i-direction*band]!
      if (inside < limit && outside >= limit-1 && outside-inside >= 4) votes++
    }
    if (moved < height*.1) return broad?.[side] ?? narrow[side]
    if (votes < moved*.40) return broad?.[side]
    // A letter touching the margin can pull a few measurements inward.
    // Follow the outer tenth of the local, slope-corrected measurements
    // and restore the pixel lost to rounding the fitted edge inwards.
    const edge = narrow[side], radius = Math.ceil(height*.06)
    const residual = edge.positions.map((p,y) => direction*(p-edge.slope*y))
    const positions = residual.map((_, y) => {
      const nearby = residual.slice(Math.max(0,y-radius),y+radius+1).sort((a,b) => a-b)
      const x = edge.slope*y + direction*(nearby[Math.floor(nearby.length*.1)]!-1.5)
      const prior = broad?.[side].positions[y] ?? (side === 'left' ? 0 : width)
      return side === 'left' ? Math.max(prior,x) : Math.min(prior,x)
    })
    return { ...edge, positions }
  }
  const left = refine('left'), right = refine('right')
  if (!left || !right || Math.abs(left.slope-right.slope) > .2) return broad
  // Preserve the more forgiving end mask for shaded headers and footers.
  return { left, right, vertical: broad?.vertical ?? narrow.vertical }
}

// Only follow pixels connected to the center in each direction. A second
// slip at the border can otherwise hide an entire edge of the main sheet.
function centeredSheet(mask: Uint8Array, width: number, height: number) {
  function spans(vertical: boolean) {
    const result = new Uint8Array(mask.length)
    const length = vertical ? height : width, stride = vertical ? width : 1
    for (let at = 0; at < (vertical ? width : height); at++) {
      const start = vertical ? at : at * width
      const mid = Math.floor(length / 2)
      for (const direction of [-1, 1]) {
        for (let d = mid; d >= 0 && d < length; d += direction) {
          const i = start + d * stride
          if (!mask[i]) break
          result[i] = 255
        }
      }
    }
    return result
  }
  const horizontal = spans(false)
  const from = Math.floor(height * .1), to = Math.ceil(height * .9)
  const left = traceEdge(horizontal, width, height, false, false, from, to)
  const right = traceEdge(horizontal, width, height, false, true, from, to)
  if (!left.found || !right.found || left.partial || right.partial || Math.abs(left.slope-right.slope) > .2) return
  const mid = Math.floor(height / 2)
  if (right.positions[mid]! - left.positions[mid]! < width * .3) return
  return { left, right, vertical: spans(true) }
}

// Keep the crop outside the print. A shadow can make a very convincing
// straight edge, and a logo can leave a deep notch in an otherwise good fit.
// Work in preview coordinates and only expand the detector's selection.
function protectPrint(data: Uint8ClampedArray, light: Uint8Array, width: number, height: number,
  left: Edge, right: Edge, top: Edge, bottom: Edge) {
  const green = closeInk(light.map((_,i) => data[4*i+1]!), width, height)
  let recovered = false
  for (const [edge, vertical, far] of [[top,true,false], [bottom,true,true],
    [left,false,false], [right,false,true]] as const) {
    if (!edge.found) continue
    const length = vertical ? height : width, count = vertical ? width : height
    const sign = far ? 1 : -1
    const limit = (p: number) => Math.max(0, Math.min(length, p))
    const residual = edge.positions.map((p,i) => sign * (p-i*edge.slope))
    const radius = Math.ceil(count * .065)
    edge.positions = residual.map((p,i) => {
      const local = residual.slice(Math.max(0,i-radius),i+radius+1).sort((a,b) => b-a)
      // A large dark brand mark at the very end may cover a whole
      // neighborhood. Extrapolate from the next intact margin too.
      let outer = Math.max(p,local[Math.floor(local.length*.18)]!)
      if (i < radius || i >= count-radius) {
        const nearby = i < radius ? residual.slice(radius,3*radius) : residual.slice(-3*radius,-radius)
        const typical = median(nearby)
        if (typical - outer > length*.025) outer = typical
      }
      return limit(i*edge.slope + sign*(outer+1.8))
    })

    // Follow rows of letter strokes across a suspected cut. Stop at a
    // sustained gap so a second slip across the table cannot pull us over.
    const start = vertical ? left : top, end = vertical ? right : bottom
    const mid = Math.floor(length / 2)
    const lo = start.positions[mid]!, hi = end.positions[mid]!
    const inset = Math.max(2, Math.round((hi-lo)*.1))
    // Don't let the samples from a single clipped corner hide a whole
    // column of cents, especially when the paper fills the viewfinder.
    const hits = new Uint16Array(length)
    const support = new Uint16Array(length)
    let probes = 0, same = 0, distinct = 0, separated = 0
    for (let at=Math.ceil(lo)+inset; at<hi-inset; at++) {
      const p = edge.positions[at]!
      const stride = vertical ? width : 1
      const origin = vertical ? at : at*width
      probes++
      const inside = Math.floor(p-sign*5), outside = Math.floor(p+sign*5)
      if (Math.min(inside,outside)>=0 && Math.max(inside,outside)<length) {
        const a = origin+inside*stride, b = origin+outside*stride
        // Wood grain can produce many short strokes. A repeated change
        // in color across the edge separates it from shaded print.
        const cast = (i: number) => (data[4*i]! - data[4*i+2]!) / Math.max(70,data[4*i+1]!)
        if (Math.abs(cast(a)-cast(b)) > .16 || (green[a]! > 120 && green[b]! < 50)) distinct++
        // The morphological close can bridge a narrow dark seam
        // between two copies. Check the raw frame for a sustained seam.
        if (!vertical) {
          const near = Math.floor(p-sign*2)
          let darkest = 255
          for (let step=0; step<8; step++) {
            const sample = near + step*sign
            if (sample >= 0 && sample < width) darkest = Math.min(darkest, data[4*(origin+sample)+1]!)
          }
          if (darkest < green[a]!*.48) separated++
        }
        if (green[a]! > 65 && Math.abs(green[a]!-green[b]!) < 9 &&
          Math.abs(light[a]!-light[b]!) < 9) same++
      }
      for (let d=0; d<length; d++) {
        const v = Math.floor(p+sign*(d+.5))
        if (v<0 || v>=length) break
        const i = origin+v*stride
        if (vertical ? green[i]! < 32 || light[i]! < 9 : light[i]! < 58) continue
        support[d] = support[d]! + 1
        const j = i*4+1, tone = data[j]!
        const threshold = vertical || Math.abs(green[i]!-light[i]!) < 15 ? Math.max(10,green[i]!*.12) : 21
        if (i%width<2 || i%width>=width-2 || (vertical ? green : light)[i]!-tone < threshold) continue
        if (Math.min(data[j-8]!,data[j+8]!) - tone >= threshold) hits[d] = hits[d]! + 1
      }
    }
    let gap = 0, last = -1, rows = 0, strokes = 0, stop = 0
    for (; stop<length; stop++) {
      if (support[stop]! < probes*.42) {
        if (++gap >= 3) break
      } else gap = 0
      if (hits[stop]!) {
        last = stop
        rows++
        strokes += hits[stop]!
      }
    }
    const distance = far ? length-edge.positions[Math.floor(count/2)]! : edge.positions[Math.floor(count/2)]!
    if (separated > probes*.62) continue
    if (same > probes*.56 && distance < .19*length && stop >= distance-4) {
      edge.found = false
      edge.positions.fill(far ? length : 0)
      edge.slope = 0
      recovered = true
      continue
    }
    if (distinct > probes*.57) continue
    if (rows < 3 || strokes < Math.max(10,probes*(vertical || same > probes*.3 ? .055 : .09))) continue
    const padding = Math.max(6,Math.ceil(length*.04))
    const extra = Math.min(stop, last+padding)
    edge.positions = edge.positions.map(p => limit(p+sign*extra))
    if (extra > length*.2) {
      // A rejected crease is not a useful estimate of the paper angle.
      edge.slope = 0
      edge.positions.fill(far ? Math.max(...edge.positions) : Math.min(...edge.positions))
    }
    recovered = true
  }
  return recovered
}

export function findReceiptPaper(data: Uint8ClampedArray, width: number, height: number, sweep = false) {
  return measurePaper(data, width, height, sweep ? 'sweep' : 'outline')
}

export function findReceiptPhoto(data: Uint8ClampedArray, width: number, height: number) {
  return measurePaper(data, width, height, 'photo')
}

function measurePaper(data: Uint8ClampedArray, width: number, height: number, mode: 'sweep' | 'outline' | 'photo'): PaperOutline | undefined {
  const sweep = mode === 'sweep'
  if (Math.min(width, height) < 20) return
  const light = paperLightness(data, width, height)
  const center = light[Math.floor(height / 2) * width + Math.floor(width / 2)]!
  // Compare the full sides, not just the midpoint. A patch of fabric can
  // extend past one corner even when both outlines coincide halfway down.
  let sheet = sweep ? undefined : neutralSheet(data, width, height)
  if (!sweep && !sheet && center >= 70) {
    // Warm indoor light can tint the whole sheet. On a dark surface the
    // gaps between slips are still much darker than shaded paper.
    const floor = Math.max(45, center * .45)
    sheet = centeredSheet(light.map(value => value >= floor ? 255 : 0), width, height)
  }
  const left = sheet?.left ?? traceEdge(light, width, height, false, false, Math.floor(height * .1), Math.ceil(height * .9), sweep)
  const right = sheet?.right ?? traceEdge(light, width, height, false, true, Math.floor(height * .1), Math.ceil(height * .9), sweep)
  // A short edge entering the picture must agree with the other side of
  // the sheet. A diagonal crease in a full-frame receipt can look similar.
  for (const [edge, other, limit] of [[left, right, 0], [right, left, width]] as const) {
    if (edge.partial && (!other.found || other.partial || Math.abs(edge.slope - other.slope) > .22)) {
      edge.found = false
      edge.positions.fill(limit)
    }
  }
  const middle = Math.floor(height / 2)
  const l = left.positions[middle]!, r = right.positions[middle]!
  if (r - l < width * .17) return
  const from = Math.max(0, Math.floor(l + (r - l) * .07)), to = Math.min(width, Math.ceil(r - (r - l) * .07))
  const straighten = sweep && left.found && right.found
  function end(reverse: boolean) {
    if (sheet) {
      const edge = traceEdge(sheet.vertical, width, height, true, reverse, from, to)
      if (edge.found) return edge
      // If the sheet runs right to the frame, a change in light across
      // its interior (often a diagonal shadow) must not remove the header.
      const offset = reverse ? (height - 1) * width : 0
      let connected = 0
      for (let x = from; x < to; x++) if (sheet.vertical[offset + x]) connected++
      if (connected >= (to - from) * .65) return edge
    }
    return traceEdge(light, width, height, true, reverse, from, to, straighten)
  }
  const top = end(false), bottom = end(true)
  // A close-up may fill the entire frame. Require paper-like margins on
  // unresolved sides, so a lost sheet pauses the scan before saving a table.
  for (const [edge, vertical, far] of [[left, false, false], [right, false, true], [top, true, false], [bottom, true, true]] as const) {
    if (edge.found) continue
    const margin: number[] = []
    for (let k = 0; k < 15; k++) {
      const f = (k + .5) / 15
      const x = vertical ? Math.floor(from + (to - from) * f) : far ? width - 1 : 0
      const y = vertical ? far ? height - 1 : 0 : Math.floor(height * (.2 + .6 * f))
      margin.push(light[y * width + x]!)
    }
    if (median(margin) < Math.max(48, center * .50)) return
  }
  if (![left, right, top, bottom].some(edge => edge.found)) {
    // An evenly lit wall or empty pale table can also fill all four borders.
    let ink = 0
    for (let i = 0; i < light.length; i++) if (light[i]! - data[4 * i + 1]! > 22) ink++
    if (ink < light.length * .003) return
  }
  const recovered = mode === 'photo' && protectPrint(data, light, width, height, left, right, top, bottom)
  const starts: number[] = [], ends: number[] = []
  let area = 0
  for (let y = 0; y < height; y++) {
    let start = Math.ceil(left.positions[y]!), end = Math.floor(right.positions[y]!)
    const outside = (x: number) => y + .5 < top.positions[x]! || y + .5 >= bottom.positions[x]!
    while (start < end && outside(start)) start++
    while (start < end && outside(end - 1)) end--
    starts.push(start); ends.push(end)
    area += end - start
  }
  if (area < width * height * .12) return
  // A tightly framed scan gains almost nothing from a second crop.
  // A folded corner can otherwise erase the last digit of a price.
  if (mode === 'photo' && area >= .96 * width * height) {
    return {
      width, height, left: starts.fill(0), right: ends.fill(width),
      top: top.positions.fill(0), bottom: bottom.positions.fill(height),
      tilt: 0, bothSides: false, bottomVisible: false,
    }
  }
  const slopes = [left, right].filter(e => e.found).map(e => e.slope)
  return {
    width, height, left: starts, right: ends, top: top.positions, bottom: bottom.positions,
    sheet: !sweep && !recovered && left.found && right.found && top.found && bottom.found && !left.partial && !right.partial
      ? { left: left.positions, right: right.positions, topSlope: top.slope, bottomSlope: bottom.slope,
          printSlope: printedAngle(data, light, width, starts, ends, (left.slope + right.slope)/2) }
      : undefined,
    sides: straighten ? { left:left.positions, right:right.positions } : undefined,
    tilt: slopes.length ? slopes.reduce((a, b) => a + b, 0) / slopes.length : 0,
    bothSides: left.found && right.found, bottomVisible: bottom.found && bottom.positions[Math.floor((l + r) / 2)]! > height * .40
  }
}

function paperPolygon(paper: PaperOutline, width: number, height: number) {
  const left: { x: number; y: number }[] = [], right: typeof left = []
  for (let y = 0; y < paper.height; y++) {
    if (paper.right[y]! <= paper.left[y]!) continue
    const top = y * height / paper.height, bottom = (y + 1) * height / paper.height
    const l = paper.left[y]! * width / paper.width, r = paper.right[y]! * width / paper.width
    left.push({ x: l, y: top }, { x: l, y: bottom })
    right.push({ x: r, y: top }, { x: r, y: bottom })
  }
  return left.concat(right.reverse())
}

type Crop = { x: number; y: number; width: number; height: number }
export function uprightPaper(paper: PaperOutline): FramePose {
  const a = 1 / Math.hypot(1, paper.tilt)
  return { a, b: paper.tilt * a, x: 0, y: 0 }
}

// Project the continuous sides into the same coordinates as the aligned
// print. Keep them separate from the partly visible rows at the paper tips.
function projectedSide(side: number[], sx: number, sy: number, pose: FramePose, top: number, bottom: number) {
  const edge = side.map((position, i) => {
    const x = position * sx, y = (i + .5) * sy
    return { x: pose.x + pose.a*x - pose.b*y, y: pose.y + pose.b*x + pose.a*y }
  })
  let i = 1
  return Array.from({length:bottom-top}, (_, row) => {
    const y = top + row + .5
    while (i < edge.length-1 && edge[i]!.y < y) i++
    const a = edge[i-1]!, b = edge[i]!
    const fraction = Math.max(0, Math.min(1, (y-a.y) / Math.max(.01, b.y-a.y)))
    return a.x + (b.x-a.x) * fraction
  })
}

export function paperSection(paper: PaperOutline, w: number, h: number, pose: FramePose) {
  const path = new Path2D()
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const [i, p] of paperPolygon(paper, w, h).entries()) {
    if (i === 0) path.moveTo(p.x, p.y)
    else path.lineTo(p.x, p.y)
    const x = pose.x + pose.a * p.x - pose.b * p.y, y = pose.y + pose.b * p.x + pose.a * p.y
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
  }
  path.closePath()
  // A curled end can have two tips at the same height with tabletop
  // between them. Clip the crosswise contour as well as both long edges.
  const ends = new Path2D()
  for (let x = 0; x < paper.width; x++) {
    const y = paper.top[x]! * h / paper.height
    if (x === 0) ends.moveTo(0, y)
    if (paper.sides) ends.lineTo((x + .5) * w / paper.width, y)
    else {
      ends.lineTo(x * w / paper.width, y)
      ends.lineTo((x + 1) * w / paper.width, y)
    }
  }
  for (let x = paper.width - 1; x >= 0; x--) {
    const y = paper.bottom[x]! * h / paper.height
    if (paper.sides) ends.lineTo((x + .5) * w / paper.width, y)
    else {
      ends.lineTo((x + 1) * w / paper.width, y)
      ends.lineTo(x * w / paper.width, y)
    }
  }
  ends.closePath()
  if (paper.sides) {
    // A tilted camera can see one corner of the next row before the other.
    // Keep only rows spanning both sides of the frame. Otherwise a triangle
    // of tabletop can extend past the real end and block the last exposure.
    const edgeY = (x: number, y: number) => pose.y + pose.b*x*w/paper.width + pose.a*y
    for (const side of [paper.sides.left, paper.sides.right]) {
      top = Math.max(top, edgeY(side[0]!, 0))
      bottom = Math.min(bottom, edgeY(side[side.length-1]!, h))
    }
  }
  top = Math.floor(top); bottom = Math.ceil(bottom)
  const project = (side: number[]) => projectedSide(side, w/paper.width, h/paper.height, pose, top, bottom)
  const sides = paper.sides && { left:project(paper.sides.left), right:project(paper.sides.right) }
  if (sides) {
    left = Math.min(...sides.left)
    right = Math.max(...sides.right)
  }
  // A protruding corner or an isolated patch of tabletop must not change
  // the scale of every line in this section.
  const width = sides ? Math.round(median(sides.left.map((x,y) => sides.right[y]! - x))) : Math.ceil(right) - Math.floor(left)
  return { path, ends, sides, width, left: Math.floor(left), right: Math.ceil(right), top, bottom }
}

export function drawPaper(source: CanvasImageSource, crop: Crop, width: number, height: number, pose: FramePose,
  section: ReturnType<typeof paperSection>, outputWidth: number, left = section.left, right = section.right) {
  const canvas = document.createElement('canvas')
  const { sides } = section
  canvas.width = sides ? section.right - section.left : outputWidth
  canvas.height = section.bottom - section.top
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Receipt image unavailable')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.scale(canvas.width / (right - left), 1)
  ctx.translate(-left, -section.top)
  ctx.transform(pose.a, pose.b, -pose.b, pose.a, pose.x, pose.y)
  if (!sides) ctx.clip(section.path)
  ctx.clip(section.ends)
  ctx.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height)
  if (!sides) return canvas
  // Straighten both edges before cutting at a seam. Only horizontal
  // coordinates change, so the print stays on the registered scan lines.
  const strip = document.createElement('canvas')
  strip.width = outputWidth
  strip.height = canvas.height
  const out = strip.getContext('2d')
  if (!out) throw new Error('Receipt image unavailable')
  out.fillStyle = 'white'
  out.fillRect(0, 0, strip.width, strip.height)
  for (let y = 0; y < strip.height;) {
    const start = sides.left[y]!, end = sides.right[y]!
    // Group consecutive rows with the same subpixel crop on straight paper.
    let next = y + 1
    while (next < strip.height && Math.abs(sides.left[next]! - start) < .1 && Math.abs(sides.right[next]! - end) < .1) next++
    if (end > start) out.drawImage(canvas, start-left, y, end-start, next-y, 0, y, outputWidth, next-y)
    y = next
  }
  canvas.width = canvas.height = 0
  return strip
}

// Find the angle at which ink clusters into distinct text rows. Restrict
// the search to plausible angles near the outline and ignore blank sheets.
function printedAngle(data: Uint8ClampedArray, light: Uint8Array, width: number,
  left: number[], right: number[], tilt: number) {
  const xs: number[] = [], ys: number[] = []
  for (let y = 0; y < left.length; y++) {
    const margin = Math.ceil((right[y]!-left[y]!)*.06)
    for (let x = left[y]!+margin; x < right[y]!-margin; x++) {
      const i = y*width+x
      if (light[i]! - data[4*i+1]! > 42) { xs.push(x); ys.push(y) }
    }
  }
  if (xs.length < 120) return
  const bins = new Uint32Array(left.length + 2*width)
  let best = 0, angle = 0, sum = 0
  for (let step = -30; step <= 30; step++) {
    const slope = -tilt + step*.005
    bins.fill(0)
    let score = 0
    for (let k = 0; k < xs.length; k++) {
      const index = width + ys[k]! - Math.round(xs[k]!*slope)
      score += bins[index]!
      bins[index] = bins[index]! + 1
    }
    sum += score
    if (score > best) { best = score; angle = slope }
  }
  return best > 1.12 * sum/61 ? angle : undefined
}

// A single rotation cannot level both ends of a tapered receipt. Trace
// horizontal lines from one side to the other at interpolated end angles.
export function sheetRows(paper: PaperOutline) {
  const { sheet, width, height, tilt } = paper
  if (!sheet || Math.abs(sheet.topSlope + tilt) > .22 || Math.abs(sheet.bottomSlope + tilt) > .22) return
  const mid = Math.floor(height / 2)
  const center = (sheet.left[mid]! + sheet.right[mid]!) / 2
  const span = sheet.right[mid]! - sheet.left[mid]!
  const start = Math.floor(center - span * .25), end = Math.ceil(center + span * .25)
  function intercept(edge: number[], slope: number) {
    return median(edge.slice(start, end).map((v,i) => v - (start+i+.5-center)*slope))
  }
  const top = intercept(paper.top, sheet.topSlope), bottom = intercept(paper.bottom, sheet.bottomSlope)
  if (bottom-top < height * .4 || bottom-top < span * .9) return
  // Smooth measurement steps before scaling to camera resolution. Use the
  // continuous sides here, since at the corners a clipped row is narrower.
  const radius = Math.max(2, Math.round(height * .025))
  function smooth(edge: number[]) {
    return edge.map((_, i) => {
      const first = Math.max(0, i-radius), last = Math.min(height-1, i+radius)
      let sum = 0
      for (let j = first; j <= last; j++) sum += edge[j]! - (j-i)*tilt
      return sum / (last-first+1)
    })
  }
  const left = smooth(sheet.left), right = smooth(sheet.right)
  function point(edge: number[], y: number, slope: number) {
    let x = center
    for (let k = 0; k < 5; k++) {
      const index = Math.max(0, Math.min(height-1, y + (x-center)*slope - .5))
      const i = Math.floor(index)
      x = edge[i]! + (index-i)*(edge[Math.min(i+1,height-1)]!-edge[i]!)
    }
    return { x, y: y + (x-center)*slope }
  }
  const { topSlope, bottomSlope, printSlope } = sheet
  function row(t: number) {
    const y = top + t*(bottom-top)
    const edgeSlope = topSlope + t*(bottomSlope-topSlope)
    // Ease back to the paper ends to preserve the first and last lines.
    const weight = Math.min(1, t*5, (1-t)*5)
    const slope = edgeSlope + weight*((printSlope ?? edgeSlope)-edgeSlope)
    return { left: point(left,y,slope), right: point(right,y,slope) }
  }
  const widths: number[] = []
  for (let i = 0; i <= 20; i++) {
    const { left: l, right: r } = row(i/20)
    if (l.x < 1 || r.x > width-1 || Math.min(l.y,r.y) < 0 || Math.max(l.y,r.y) > height ||
        r.x-l.x < span*.68 || r.x-l.x > span*1.32) return
    widths.push(Math.hypot(r.x-l.x,r.y-l.y))
  }
  return { row, width: median(widths), height: (bottom-top)/Math.hypot(1,tilt) }
}

// Sample the frozen camera frame once so the crop and perspective adjustment
// do not repeatedly resample small print. Fall back to the ordinary outline
// for partial sheets, extreme perspective and very large camera frames.
export function straightenPhoto(frame: HTMLCanvasElement, paper: PaperOutline) {
  const layout = sheetRows(paper)
  if (!layout || frame.width*frame.height > 12000000) return
  const sx = frame.width/paper.width, sy = frame.height/paper.height
  const output = document.createElement('canvas')
  output.width = Math.round(layout.width*sx)
  output.height = Math.round(layout.height*sy)
  const ctx = output.getContext('2d'), source = frame.getContext('2d')
  if (!ctx || !source) return
  const pixels = source.getImageData(0,0,frame.width,frame.height).data
  const image = ctx.createImageData(output.width,output.height)
  const stride = 4*frame.width
  for (let y = 0; y < output.height; y++) {
    const { left, right } = layout.row((y+.5)/output.height)
    const dx = (right.x-left.x)/output.width, dy = (right.y-left.y)/output.width
    for (let x = 0; x < output.width; x++) {
      const px = left.x+(x+.5)*dx, py = left.y+(x+.5)*dy
      const u = px*sx-.5, v = py*sy-.5
      const i = Math.floor(u), j = Math.floor(v)
      const pos = 4*(y*output.width+x)
      image.data[pos+3] = 255
      if (i < 0 || j < 0 || i+1 >= frame.width || j+1 >= frame.height ||
          py < paper.top[Math.floor(px)]! || py >= paper.bottom[Math.floor(px)]! ||
          px < paper.sheet!.left[Math.floor(py)]! || px >= paper.sheet!.right[Math.floor(py)]!) {
        image.data[pos] = image.data[pos+1] = image.data[pos+2] = 255
        continue
      }
      const fx = u-i, fy = v-j
      for (let c = 0; c < 3; c++) {
        const a = j*stride + i*4 + c, b = a+stride
        image.data[pos+c] = (1-fy)*((1-fx)*pixels[a]!+fx*pixels[a+4]!) + fy*((1-fx)*pixels[b]!+fx*pixels[b+4]!)
      }
    }
  }
  ctx.putImageData(image,0,0)
  return output
}
