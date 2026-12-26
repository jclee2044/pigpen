/** A similarity transform maps incoming print back to the reference image. */
export interface FramePose { a: number; b: number; x: number; y: number }
export const identity: FramePose = { a: 1, b: 0, x: 0, y: 0 }

export function compose(outer: FramePose, inner: FramePose): FramePose {
  return {
    a: outer.a * inner.a - outer.b * inner.b, b: outer.b * inner.a + outer.a * inner.b,
    x: outer.a * inner.x - outer.b * inner.y + outer.x,
    y: outer.b * inner.x + outer.a * inner.y + outer.y,
  }
}

interface Plane { ink: Uint8Array; width: number; height: number }
export interface InkFrame extends Plane { coarse: Plane; rows: Float32Array; readable: boolean }

/** Look for the lower paper edge in an accepted frame, before the camera
 * moves onto the tabletop and there is no longer enough print to match. */
export function receiptEndVisible(data: Uint8ClampedArray, width: number, height: number) {
  if (width < 40 || height < 60) return false
  const edges: number[] = []
  const depth = Math.max(4, Math.round(height * .025))
  const end = height - Math.ceil(height * .015)
  for (let column = 0; column < 9; column++) {
    const x = Math.round(width * (.34 + column * .04))
    let background = 0, backgroundSum = 0
    for (let y = end - 1; y >= height * .4; y--) {
      const p = 4 * (y * width + x)
      const g = data[p + 1]!
      // Compare against the background below this column, allowing for
      // shadows, a printed footer and a slight tilt at the paper edge.
      if (background >= depth && g > backgroundSum / background + 36) {
        let paper = 0
        for (let row = y; row > y - depth; row--) {
          const i = 4 * (row * width + x)
          const r = data[i]!, gray = data[i+1]!, b = data[i+2]!
          if (Math.max(r,gray,b) - Math.min(r,gray,b) < 64 &&
              gray > Math.max(90, backgroundSum / background + 42)) paper++
        }
        if (paper >= depth * .7) { edges.push(y); break }
      }
      backgroundSum += g
      background++
      if (background >= depth && backgroundSum / background > 110) break
    }
  }
  // Scattered black letters, a barcode or a shadow across one corner
  // must not turn an incomplete sweep into a finished receipt.
  return edges.some(y => edges.filter(other => Math.abs(y - other) <= height * .05).length >= 7)
}

export function receiptInk(data: Uint8ClampedArray, width: number, height: number): InkFrame {
  const ink = new Uint8Array(width * height), gray = new Uint8Array(ink.length)
  const rows = new Float32Array(height)
  for (let i = 0; i < gray.length; i++) {
    const p = i * 4
    gray[i] = (data[p]! + 2 * data[p + 1]! + data[p + 2]!) / 4
  }
  let marks = 0
  const margin = Math.ceil(width * .09)
  for (let y = 2; y < height - 2; y++) {
    for (let x = margin; x < width - margin; x++) {
      const i = y * width + x, p = i * 4
      const r = data[p]!, g = data[p + 1]!, b = data[p + 2]!
      if (Math.max(r, g, b) - Math.min(r, g, b) > 70) continue
      const paper = Math.max(gray[i - 2]!, gray[i + 2]!, gray[i - 2 * width]!, gray[i + 2 * width]!)
      const value = Math.min(160, Math.max(0, paper - gray[i]! - 5))
      ink[i] = value
      rows[y] = rows[y]! + value
      if (value > 15) marks++
    }
  }
  const cw = Math.floor(width / 2), ch = Math.floor(height / 2)
  const coarse = new Uint8Array(cw * ch)
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const i = 2 * y * width + 2 * x
    coarse[y * cw + x] = (ink[i]! + ink[i + 1]! + ink[i + width]! + ink[i + width + 1]!) / 4
  }
  return { width, height, ink, rows, coarse: { ink: coarse, width: cw, height: ch }, readable: marks > width * height * .005 }
}

interface Point { x: number; y: number }
interface Pair extends Point { u: number; v: number }

// Each window votes independently. Paper curl, glare or a blank header can
// spoil some windows while the remaining print still gives a reliable pose.
const radius = 5
function energy(frame: Plane, x: number, y: number, step: number) {
  let sum = 0
  for (let j = -radius; j <= radius; j++) {
    const row = (y + j * step) * frame.width + x
    for (let i = -radius; i <= radius; i++) sum += frame.ink[row + i * step]! ** 2
  }
  return sum
}

function windows(frame: Plane) {
  const points: Point[] = []
  for (let row = 0; row < 5; row++) for (let col = 0; col < 4; col++) {
    let best: Point | undefined, most = 7000
    const endX = Math.min(frame.width - radius, frame.width * (.09 + (col + 1) * .205))
    const endY = Math.min(frame.height - radius, frame.height * (row + 1) / 5)
    for (let y = Math.max(radius, Math.ceil(frame.height * row / 5)); y < endY; y += 4) {
      for (let x = Math.max(radius, Math.ceil(frame.width * (.09 + col * .205))); x < endX; x += 4) {
        const score = energy(frame, x, y, 1)
        if (score > most) { most = score; best = { x, y } }
      }
    }
    if (best) points.push(best)
  }
  return points
}

function findPatch(from: Plane, to: Plane, source: Point, center: Point, rangeX: number, above: number, below: number, step: number) {
  const pad = radius * step, w = to.width
  const left = Math.max(pad, center.x - rangeX), right = Math.min(w - pad - 1, center.x + rangeX)
  const top = Math.max(pad, center.y - above), bottom = Math.min(to.height - pad - 1, center.y + below)
  const power = energy(from, source.x, source.y, step)
  if (!power || right < left || bottom < top) return
  const scores = new Float32Array((right - left + 1) * (bottom - top + 1))
  let peak = 0, u = 0, v = 0
  for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
    let dot = 0, norm = 0
    for (let j = -radius; j <= radius; j++) {
      const oldRow = (y + j * step) * w + x, newRow = (source.y + j * step) * w + source.x
      for (let i = -pad; i <= pad; i += step) {
        const a = to.ink[oldRow + i]!, b = from.ink[newRow + i]!
        dot += a * b
        norm += a * a
      }
    }
    const score = dot / Math.sqrt(Math.max(1, power * norm))
    scores[(y - top) * (right - left + 1) + x - left] = score
    if (score > peak) { peak = score; u = x; v = y }
  }
  if (peak < .68) return
  if (step === 1) {
    // A repeated product/price row alone cannot establish displacement.
    for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) {
      if (Math.abs(x - u) <= 2 && Math.abs(y - v) <= 2) continue
      if (scores[(y - top) * (right - left + 1) + x - left]! > peak - .025) return
    }
  }
  const index = (v - top) * (right - left + 1) + u - left
  function offset(stride: number) {
    const l = scores[index - stride]!, r = scores[index + stride]!
    const curvature = 2 * (2 * peak - l - r)
    return curvature > .001 ? (r - l) / curvature : 0
  }
  return { x: u + (u > left && u < right ? offset(1) : 0), y: v + (v > top && v < bottom ? offset(right - left + 1) : 0) }
}

function fit(pairs: Pair[]): FramePose {
  let x = 0, y = 0, u = 0, v = 0
  for (const p of pairs) { x += p.x; y += p.y; u += p.u; v += p.v }
  x /= pairs.length; y /= pairs.length; u /= pairs.length; v /= pairs.length
  let dot = 0, cross = 0, spread = 0
  for (const p of pairs) {
    dot += (p.x - x) * (p.u - u) + (p.y - y) * (p.v - v)
    cross += (p.x - x) * (p.v - v) - (p.y - y) * (p.u - u)
    spread += (p.x - x) ** 2 + (p.y - y) ** 2
  }
  const a = dot / spread, b = cross / spread
  return { a, b, x: u - a * x + b * y, y: v - b * x - a * y }
}

function supports(p: Pair, pose: FramePose) {
  return (pose.a * p.x - pose.b * p.y + pose.x - p.u) ** 2 + (pose.b * p.x + pose.a * p.y + pose.y - p.v) ** 2 < 2.4 ** 2
}

function inkAgreement(previous: InkFrame, next: InkFrame, pose: FramePose) {
  // Verify the proposed warp across the overlap. Similar labels or a row
  // of repeated prices must agree with independent print elsewhere too.
  const { width: w, height: h } = previous
  let good = 0, tested = 0, total = 0
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
    let dot = 0, aa = 0, bb = 0, area = 0
    for (let y = Math.max(2, Math.ceil(r * h / 4)); y < Math.min(h - 2, (r + 1) * h / 4); y += 2) {
      for (let x = Math.ceil(w * (.12 + c * .25)); x < w * (.12 + (c + 1) * .25); x += 2) {
        const u = pose.a * x - pose.b * y + pose.x, v = pose.b * x + pose.a * y + pose.y
        if (u < w * .1 || u >= w * .9 || v < 2 || v >= h - 3) continue
        const ix = Math.floor(u), iy = Math.floor(v), fx = u - ix, fy = v - iy, i = iy * w + ix, ink = previous.ink
        const a = (1 - fy) * ((1 - fx) * ink[i]! + fx * ink[i + 1]!) + fy * ((1 - fx) * ink[i + w]! + fx * ink[i + w + 1]!)
        const b = next.ink[y * w + x]!
        dot += a * b; aa += a * a; bb += b * b; area++
      }
    }
    if (area < 25 || Math.max(aa, bb) < area * 22) continue
    const agreement = dot / Math.sqrt(Math.max(1, aa * bb))
    tested++; total += agreement
    if (agreement > .52) good++
  }
  return tested >= 2 && good >= tested * .72 ? total / tested : 0
}

// A straight sweep across repeated item names may contain few distinctive
// individual patches. Match the text and prices together before trying a warp.
function translation(previous: InkFrame, next: InkFrame, quickMove = false): FramePose | undefined {
  const old = previous.coarse, current = next.coarse, w = old.width, h = old.height
  const margin = Math.ceil(w * .16), top = Math.ceil(h * .09)
  const usualLimit = Math.ceil(h * .56)
  const firstShift = quickMove ? usualLimit : 2 - top
  const lastShift = quickMove ? Math.floor(h * .70) + 1 : usualLimit
  const candidates: { x: number; y: number; score: number }[] = []
  for (let y = firstShift; y < lastShift; y++) {
    // After a quick move, compare just the rows still present in both frames.
    const bottom = Math.min(Math.floor(h * .41), h - y - 2)
    for (let x = -margin + 2; x < margin - 1; x++) {
      let aa = 0, bb = 0, ab = 0
      for (let j = top; j < bottom; j += 2) for (let i = margin; i < w - margin; i += 2) {
        const a = old.ink[(j + y) * w + i + x]!, b = current.ink[j * w + i]!
        aa += a * a; bb += b * b; ab += a * b
      }
      if (Math.min(aa, bb) < (bottom - top) * (w - 2 * margin) * 8) continue
      const score = ab / Math.sqrt(aa * bb)
      candidates.push({ x, y, score })
    }
  }
  const peaks: typeof candidates = []
  for (const c of candidates.sort((a, b) => b.score - a.score)) {
    if (c.score < .7 || peaks.length === 5) break
    if (peaks.every(p => Math.abs(p.y - c.y) > 2 || Math.abs(p.x - c.x) > 2)) peaks.push(c)
  }
  let best = 0, runnerUp = 0, pose: FramePose | undefined
  for (const peak of peaks) {
    let score = 0, alignment = identity
    for (let y = peak.y * 2 - 1; y <= peak.y * 2 + 1; y++) for (let x = peak.x * 2 - 1; x <= peak.x * 2 + 1; x++) {
      const candidate = { a: 1, b: 0, x, y }
      const quality = inkAgreement(previous, next, candidate)
      if (quality > score) { score = quality; alignment = candidate }
    }
    if (score > best) { runnerUp = best; best = score; pose = alignment }
    else runnerUp = Math.max(runnerUp, score)
  }
  if (!pose || best < (quickMove ? .86 : .80) || best - runnerUp < .045) return
  const center = pose
  for (const dy of [-.5, 0, .5]) for (const dx of [-.5, 0, .5]) {
    const candidate = { ...center, x: center.x + dx, y: center.y + dy }
    const quality = inkAgreement(previous, next, candidate)
    if (quality > best) { best = quality; pose = candidate }
  }
  return pose
}

function patchAlignment(previous: InkFrame, next: InkFrame, points: Point[], nearby: boolean) {
  const coarse = next.coarse, pairs: Pair[] = []
  const sideways = Math.ceil(coarse.width * (nearby ? .065 : .17))
  const above = Math.ceil(coarse.height * (nearby ? .06 : .13))
  const below = Math.ceil(coarse.height * (nearby ? .15 : .58))
  for (const point of points) {
    const guess = findPatch(coarse, previous.coarse, point, point, sideways, above, below, 1)
    if (!guess) continue
    const source = { x: point.x * 2, y: point.y * 2 }, center = { x: Math.round(guess.x * 2), y: Math.round(guess.y * 2) }
    const precise = findPatch(next, previous, source, center, 3, 3, 3, 2)
    if (precise) pairs.push({ ...source, u: precise.x, v: precise.y })
  }
  let support: Pair[] = []
  for (let i = 0; i < pairs.length; i++) for (let j = i + 1; j < pairs.length; j++) {
    const p = pairs[i]!, q = pairs[j]!
    if (Math.hypot(p.x - q.x, p.y - q.y) < Math.min(next.width, next.height) * .16) continue
    const pose = fit([p, q])
    if (Math.abs(pose.b) > .16 || pose.a < .85 || pose.a > 1.17) continue
    const inliers = pairs.filter(pair => supports(pair, pose))
    if (inliers.length > support.length) support = inliers
  }
  if (support.length < 3) return
  const pose = fit(support)
  const score = inkAgreement(previous, next, pose)
  const centerTravel = pose.y + pose.b * next.width / 2 + (pose.a - 1) * next.height / 2
  const minimum = support.length === 3 || centerTravel > next.height * .44 ? .82 : .71
  if (score > minimum) return { pose, score }
}

export function matchReceipt(previous: InkFrame, next: InkFrame): FramePose | undefined {
  if (!previous.readable || !next.readable || previous.width !== next.width || previous.height !== next.height) return
  if (inkAgreement(previous, next, identity) > .96) return identity
  // In continuous video the next pose is usually nearby. Find the local
  // alignment before considering distant, similar-looking grocery rows.
  const points = windows(next.coarse)
  const near = patchAlignment(previous, next, points, true)
  if (near && near.score > .91) return near.pose

  const shift = translation(previous, next)
  const shiftScore = shift ? inkAgreement(previous, next, shift) : 0
  if (near && near.score >= Math.max(.76, shiftScore - .015)) return near.pose
  if (shift) return shift

  const wide = patchAlignment(previous, next, points, false)
  // Give local motion priority over a similar-looking row far down the page.
  return wide?.pose ?? translation(previous, next, true)
}
