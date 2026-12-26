import { describe, expect, it } from 'vitest'
import { identity, matchReceipt, receiptEndVisible, receiptInk, type FramePose } from '../../src/lib/receiptOverlap'

describe('end of receipt', () => {
  it('recognizes a tilted end of paper and ignores blank frames and isolated shadows', () => {
    const pixels = new Uint8ClampedArray(160 * 240 * 4).fill(235)
    expect(receiptEndVisible(pixels, 160, 240)).toBe(false)
    for (let x = 0; x < 160; x++) {
      for (let y = 208 + Math.floor(x / 7); y < 240; y++) {
        const offset = 4 * (160 * y + x)
        pixels.set([110, 62, 22, 255], offset)
      }
      if (x === 75) expect(receiptEndVisible(pixels, 160, 240)).toBe(false)
    }
    expect(receiptEndVisible(pixels, 160, 240)).toBe(true)
    expect(receiptEndVisible(pixels.fill(45), 160, 240)).toBe(false)
  })

  it('uses the contrast at a shadowed footer even with a narrow bright border', () => {
    const pixels = new Uint8ClampedArray(192 * 256 * 4).fill(240)
    for (let row = 180; row < 253; row++) {
      for (let x = 0; x < 192; x++) {
        const shade = 93 + (x % 7) * 6
        pixels.set(row < 231 ? [shade + 15, shade, shade - 12, 255] : [71, 32, 13, 255], 4 * (192 * row + x))
      }
    }
    expect(receiptEndVisible(pixels, 192, 256)).toBe(true)
  })
})

const width = 180, height = 220, sheetHeight = 900
const paper = new Uint8Array(width * sheetHeight).fill(242)
let seed = 83
function next() {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
  return seed
}
// A tall, lightly printed header followed by distinct small labels and prices.
// The upper part of the first view has almost no ink for alignment.
for (let y = 124; y < sheetHeight - 8; y += 14) {
  for (let x = 19; x < width - 15; x += 5) {
    if (x > 75 + y % 29 && x < 136) continue
    const glyph = next()
    for (let j = 0; j < 6; j++) for (let i = 0; i < 3; i++) {
      if ((glyph >>> (3 * j + i)) & 1) paper[(y + j) * width + x + i] = 40
    }
  }
}
function view(pose: FramePose, exposure = 1) {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = pose.a * x - pose.b * y + pose.x, v = pose.b * x + pose.a * y + pose.y
    const left = Math.floor(u), top = Math.floor(v), fx = u - left, fy = v - top
    let luminance = 242
    if (left >= 0 && left < width - 1 && top >= 0 && top < sheetHeight - 1) {
      const p = top * width + left
      luminance = (1 - fy) * ((1 - fx) * paper[p]! + fx * paper[p + 1]!) + fy * ((1 - fx) * paper[p + width]! + fx * paper[p + width + 1]!)
    }
    const i = 4 * (y * width + x)
    data[i] = data[i + 1] = data[i + 2] = luminance * exposure
    data[i + 3] = 255
  }
  return receiptInk(data, width, height)
}

describe('receipt motion', () => {
  it('locates print below a sparse header through tilt, scale, drift and exposure changes', () => {
    const expected = { a: 1.035, b: .047, x: 3, y: 24 }
    const pose = matchReceipt(view(identity), view(expected, .82))
    expect(pose).toBeDefined()
    for (const [x, y] of [[24, 82], [145, 179]] as const) {
      expect(Math.hypot((pose!.a - expected.a) * x - (pose!.b - expected.b) * y + pose!.x - expected.x,
        (pose!.b - expected.b) * x + (pose!.a - expected.a) * y + pose!.y - expected.y)).toBeLessThan(2)
    }
  })
  it('keeps a stationary frame still and rejects a jump past the common print', () => {
    const first = view({ ...identity, y: 160 })
    expect(matchReceipt(first, first)).toEqual(identity)
    expect(matchReceipt(first, view({ ...identity, y: 570 }))).toBeUndefined()
  })

  it('matches the remaining shared lines after a quick downward move', () => {
    const first = view({ ...identity, y: 160 })
    const travel = 146
    const pose = matchReceipt(first, view({ ...identity, y: 160 + travel }))
    expect(pose?.y).toBeCloseTo(travel, 0)
    expect(pose?.x).toBeCloseTo(0, 0)
  })
})
