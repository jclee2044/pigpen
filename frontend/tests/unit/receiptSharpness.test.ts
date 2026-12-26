import { expect, test } from 'vitest'
import { identity } from '../../src/lib/receiptOverlap'
import { chooseSeam, printDetail } from '../../src/lib/receiptSharpness'

function frame(start: number, exposure = 1, blur = 1) {
  const data = new Uint8ClampedArray(160 * 400 * 4)
  for (let row = 0; row < 400; row++) {
    for (let column = 0; column < 160; column++) {
      let dark = 0
      for (let i = 0; i < blur; i++) {
        if ((start + row + i) % 24 < 6 && column % 7 < 3) dark++
      }
      data[4 * (row * 160 + column) + 1] = 220 - 140 * exposure * dark / blur
    }
  }
  return printDetail(data, 160, 400, { ...identity, y: start }, 560)
}

test('pause on motion blur and resume without penalizing a change in lighting', () => {
  const clear = frame(0)
  expect(chooseSeam(clear, frame(112, 1, 9))).toBe('blur')
  expect(chooseSeam(clear, frame(112, .45))).toBe(.5)
  expect(chooseSeam(clear, frame(112))).toBe(.5)
  expect(chooseSeam(frame(0, 0), frame(112, 0))).toBe(.5)
  expect(chooseSeam(frame(0, 1, 9), frame(112))).toBeLessThan(.5)
  expect(chooseSeam(clear, frame(112, 1, 2))).toBeGreaterThan(.5)
})
