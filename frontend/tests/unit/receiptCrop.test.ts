import { describe, expect, it } from 'vitest'
import { adjustBounds, cropPixels, detectedBounds, fullPhoto } from '../../src/lib/receiptCrop'
import type { PaperOutline } from '../../src/lib/receiptPaper'

describe('manual receipt crop', () => {
  const start = { left: .25, top: .25, right: .75, bottom: .75 }
  it('maps the actual detected rows back through zoom without including empty rows', () => {
    const paper: PaperOutline = {
      width: 8, height: 4, tilt: 0, bothSides: true, bottomVisible: true,
      top: [], bottom: [], left: [8, 2, 1, 8], right: [8, 6, 7, 8],
    }
    expect(detectedBounds(paper, start)).toEqual({ left: .3125, top: .375, right: .6875, bottom: .625 })
    expect(detectedBounds(paper, { ...start, left: .375, right: .625 })).toEqual({
      left: .40625, top: .375, right: .59375, bottom: .625,
    })
    expect(cropPixels(detectedBounds(paper, fullPhoto), 800, 400)).toEqual({ x: 100, y: 100, width: 600, height: 200 })
  })
  it('limits dragging and preserves size when moving', () => {
    expect(adjustBounds(start, 'move', -1, 1)).toEqual({ left: 0, top: .5, right: .5, bottom: 1 })
    expect(adjustBounds(start, 'n', 1, -1)).toEqual({ ...start, top: 0 })
    expect(adjustBounds(start, 'se', 2, 2)).toEqual({ ...start, right: 1, bottom: 1 })
    expect(adjustBounds(start, 'nw', 1, 1).left).toBeLessThan(start.right)
    expect(adjustBounds(start, 's', 1, -1).bottom).toBeGreaterThan(start.top)
    expect(adjustBounds(fullPhoto, 'move', .3, -.2)).toEqual(fullPhoto)
  })
  it('rounds outward to avoid cutting off partial pixels', () => {
    expect(cropPixels(start, 101, 203)).toEqual({ x: 25, y: 50, width: 51, height: 103 })
  })
})
