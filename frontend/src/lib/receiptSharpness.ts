import type { FramePose } from './receiptOverlap'

// Keep the full vertical resolution. The small alignment preview smooths out
// precisely the vertical streaks that make adjacent lines hard to read.
export function printDetail(rgba: Uint8ClampedArray, width: number, height: number, pose: FramePose, frameWidth: number) {
  const fine = new Float32Array(height), coarse = new Float32Array(height)
  const stride = width * 4
  for (let y = 5; y < height; y++) {
    let near = 0, far = 0
    for (let x = 0; x < width; x++) {
      const i = y * stride + 4 * x + 1
      const value = rgba[i]!
      near += (value - rgba[i - stride]!) ** 2
      far += (value - rgba[i - 5 * stride]!) ** 2
    }
    fine[y] = near / width
    coarse[y] = far / width
  }
  const start = pose.y + pose.b * frameWidth / 2
  return { fine, coarse, start, end: start + height * pose.a, scale: pose.a }
}

type Detail = ReturnType<typeof printDetail>

function contrast(frame: Detail, top: number, bottom: number) {
  const first = Math.max(5, Math.ceil((top - frame.start) / frame.scale))
  const last = Math.min(frame.fine.length, Math.floor((bottom - frame.start) / frame.scale))
  let near = 0, far = 0
  for (let row = first; row < last; row++) {
    near += frame.fine[row]!
    far += frame.coarse[row]!
  }
  return { strength: Math.sqrt(near / Math.max(1, last - first)), detail: Math.sqrt(near / Math.max(1, far)) }
}

// Compare the same lines in both exposures. A change in lighting reduces
// contrast at both distances, whereas motion smears the fine edges first.
export function chooseSeam(previous: Detail, next: Detail) {
  const start = Math.max(previous.start, next.start), end = Math.min(previous.end, next.end)
  if (end - start < 60) return .5
  const margin = (end - start) * .15
  const a = contrast(previous, start + margin, end - margin)
  const b = contrast(next, start + margin, end - margin)
  if (a.strength >= 5 && b.strength < .6 * a.strength && b.detail < Math.min(.48, .85 * a.detail)) return 'blur'
  if (Math.min(a.strength, b.strength) < 3) return .5
  if (b.detail < .88 * a.detail && b.strength < a.strength) return .72
  if (a.detail < .88 * b.detail && a.strength < b.strength) return .28
  return .5
}
