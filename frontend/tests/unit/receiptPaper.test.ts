import { describe, expect, it } from 'vitest'
import { findReceiptPaper, findReceiptPhoto, sheetRows } from '../../src/lib/receiptPaper'

const width = 180, height = 220
function view(onPaper: (x: number, y: number) => boolean, table: number[], paper = 224) {
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const ink = (y % 14 < 3 && x % 9 < 4 && x > 57 && x < 120)
    const value = ink ? 32 : paper
    pixels.set(onPaper(x, y) ? [value, value, value, 255] : [...table, 255], 4 * (y * width + x))
  }
  return pixels
}

describe('camera paper outline', () => {
  const left = (y: number) => 32 + y * .09
  const right = (y: number) => 136 + y * .13
  const top = (x: number) => 21 - x * .08
  const bottom = (x: number) => 202 - x * .10
  const sheet = (x: number, y: number) => x >= left(y) && x < right(y) && y >= top(x) && y < bottom(x)
  it('maps tapered sides to one width and follows horizontal print inside the sheet', () => {
    const paper = findReceiptPaper(view(sheet, [74, 43, 23]), width, height)!
    const layout = sheetRows(paper)!
    expect(layout.width).toBeGreaterThan(100)
    expect(layout.width).toBeLessThan(115)
    for (const t of [.25, .5, .75]) {
      const row = layout.row(t)
      expect(Math.abs(row.left.x - left(row.left.y))).toBeLessThan(3)
      expect(Math.abs(row.right.x - right(row.right.y))).toBeLessThan(3)
      expect(Math.abs(row.left.y - row.right.y)).toBeLessThan(1.5)
    }
    for (const point of Object.values(layout.row(0))) expect(Math.abs(point.y - top(point.x))).toBeLessThan(3)
    for (const point of Object.values(layout.row(1))) expect(Math.abs(point.y - bottom(point.x))).toBeLessThan(3)
  })
  it('keeps the ordinary crop for partial sheets, sweeps and conflicting angles', () => {
    const partial = view((x,y) => x >= left(y) && x < right(y), [95, 50, 23])
    expect(sheetRows(findReceiptPaper(partial, width, height)!)).toBeUndefined()
    const pixels = view(sheet, [95, 50, 23])
    expect(sheetRows(findReceiptPaper(pixels, width, height, true)!)).toBeUndefined()
    const paper = findReceiptPaper(pixels, width, height)!
    paper.sheet!.bottomSlope = .5
    expect(sheetRows(paper)).toBeUndefined()
  })
  it.each([[95, 50, 23, 224], [248, 248, 248, 198]])('finds a tilted sheet against RGB %i, %i, %i', (r, g, b, paper) => {
    const outline = findReceiptPaper(view(sheet, [r, g, b], paper), width, height)!
    expect(outline.bothSides).toBe(true)
    expect(outline.bottomVisible).toBe(true)
    expect(Math.abs(outline.tilt - .11)).toBeLessThan(.025)
    for (const y of [35, 100, 180]) {
      expect(Math.abs(outline.left[y]! - left(y))).toBeLessThan(3)
      expect(Math.abs(outline.right[y]! - right(y))).toBeLessThan(3)
    }
    expect(Math.abs(outline.top[90]! - top(90))).toBeLessThan(3)
    expect(Math.abs(outline.bottom[90]! - bottom(90))).toBeLessThan(3)
  })
  it('follows the paper inside a tilted fabric outline with stronger outer edges', () => {
    const pixels = view(sheet, [12, 12, 12])
    for (let y = 4; y < height - 5; y++) for (let x = 0; x < width; x++) {
      if (sheet(x, y) || x < 21 - .09*y || x > 159 + .09*y) continue
      const thread = (x + y) % 5 === 0 ? 25 : 0
      pixels.set([145 + thread, 174 + thread, 190 + thread, 255], 4 * (y * width + x))
    }
    const outline = findReceiptPaper(pixels, width, height)!
    expect(Math.abs(outline.tilt - .11)).toBeLessThan(.03)
    for (const y of [40, 100, 175]) {
      expect(Math.abs(outline.left[y]! - left(y))).toBeLessThan(3)
      expect(Math.abs(outline.right[y]! - right(y))).toBeLessThan(3)
    }
    expect(Math.abs(outline.top[90]! - top(90))).toBeLessThan(3)
    expect(Math.abs(outline.bottom[90]! - bottom(90))).toBeLessThan(3)
  })
  it('removes pale fabric at just one corner when the middle already fits', () => {
    const pixels = view(sheet, [255, 255, 255])
    for (let y = 0; y < 100; y++) for (let x = 115; x < 176; x++) {
      if (sheet(x, y) || x > 174 - .19*y) continue
      const thread = (x + y) % 4 === 0 ? 17 : 0
      pixels.set([168 + thread, 185 + thread, 187 + thread, 255], 4 * (y * width + x))
    }
    const outline = findReceiptPaper(pixels, width, height)!
    for (const y of [30, 55, 80, 115, 165]) {
      expect(Math.abs(outline.right[y]! - right(y))).toBeLessThan(3)
      expect(Math.abs(outline.left[y]! - left(y))).toBeLessThan(3)
    }
    expect(Math.abs(outline.tilt - .11)).toBeLessThan(.03)
  })
  it('keeps a shaded paper end above a bright patch on the background', () => {
    const pixels = view(sheet, [135, 157, 164])
    for (let y = 145; y < height; y++) for (let x = 0; x < width; x++) {
      if (sheet(x, y)) pixels.set([161, 160, 156, 255], 4 * (y * width + x))
      else if (y > 203 && x > 70) pixels.set([255, 255, 255, 255], 4 * (y * width + x))
    }
    const outline = findReceiptPaper(pixels, width, height)!
    for (const x of [65, 95, 125]) expect(Math.abs(outline.bottom[x]! - bottom(x))).toBeLessThan(3)
  })
  it('retains the lower section of tinted paper when its colour changes', () => {
    const pixels = view(sheet, [27, 22, 23])
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (!sheet(x, y)) continue
      const tone = y > 135 ? [183, 125, 129] : [207, 169, 170]
      pixels.set([...tone, 255], 4 * (y * width + x))
    }
    const outline = findReceiptPaper(pixels, width, height)!
    expect(Math.abs(outline.bottom[90]! - bottom(90))).toBeLessThan(3)
    expect(outline.right[172]! - outline.left[172]!).toBeGreaterThan(100)
  })
  it('keeps a dim slip up to the frame edge beside a second copy and a diagonal shadow', () => {
    const pixels = view(() => false, [46, 24, 12])
    for (let y = 0; y < 143; y++) for (let x = 0; x < 125; x++) {
      if (x < 23 && y < 132) pixels.set([152, 134, 112, 255], 4 * (y * width + x))
      if (x < 60) continue
      const tone = y < 86 - .45*x ? 114 : 145
      pixels.set([tone + 10, tone, tone - 20, 255], 4 * (y * width + x))
    }
    const outline = findReceiptPaper(pixels, width, height)!
    for (const x of [69, 90, 113]) {
      expect(outline.top[x]).toBe(0)
      expect(Math.abs(outline.bottom[x]! - 143)).toBeLessThan(3)
    }
    for (const y of [7, 40, 102, 132]) {
      expect(Math.abs(outline.left[y]! - 60)).toBeLessThan(3)
      expect(Math.abs(outline.right[y]! - 125)).toBeLessThan(3)
    }
  })
  it.each([1, .85])('separates a shadowed receipt from pale slats at brightness %f', brightness => {
    const pixels = view(() => false, [35, 28, 22])
    for (let y = 0; y < height; y++) for (let x = 11; x < 172; x++) {
      const shade = y > x + 43 ? 32 : 0
      const v = 213 - shade
      const paper = x >= 32 + .05*y && x < 135 + .06*y
      const ink = paper && y % 16 < 3 && x % 8 < 3 && x > 48 && x < 126
      const table = y % 55 < 3 ? [92, 79, 68] : [v+4, v+1, v-8]
      const color = ink ? [42,42,42] : paper ? [v,v,v] : table
      pixels.set([...color.map(c => c * brightness), 255], 4*(y*width+x))
    }
    const result = findReceiptPaper(pixels,width,height)!
    for (const y of [10, 61, 121, 201]) {
      expect(Math.abs(result.left[y]! - (32 + .05*y))).toBeLessThan(3)
      expect(Math.abs(result.right[y]! - (135 + .06*y))).toBeLessThan(3)
    }
    expect(result.top[90]).toBe(0)
    expect(result.bottom[90]).toBe(height)
  })
  it('keeps printed prices on a tinted strip of the same paper', () => {
    const pixels = view(x => x > 28 && x < 156, [42, 29, 18])
    for (let y = 0; y < height; y++) for (let x = 124; x < 156; x++) {
      const v = y % 12 < 3 && x > 130 && x % 7 < 2 ? 40 : 190
      pixels.set([v+4,v,v-8,255],4*(y*width+x))
    }
    expect(findReceiptPaper(pixels,width,height)!.right[100]).toBeGreaterThan(153)
  })
  it('traces bowed sides and keeps the open ends of a middle section', () => {
    const bow = (y: number) => 10 * Math.sin(y / height * Math.PI)
    const outline = findReceiptPaper(view((x, y) => x >= 29 + bow(y) && x < 152 - bow(y), [80, 45, 26]), width, height)!
    expect(outline.bottomVisible).toBe(false)
    expect(outline.top[90]).toBe(0)
    expect(outline.bottom[90]).toBe(height)
    expect(Math.abs(outline.left[110]! - 39)).toBeLessThan(3)
    expect(Math.abs(outline.right[110]! - 142)).toBeLessThan(3)
  })
  it('keeps a continuous sweep edge across bright patches beside the paper', () => {
    const pixels = view(sheet, [60, 54, 135])
    for (let y = 30; y < 180; y++) {
      for (let x = 0; x < width; x++) {
        if (sheet(x,y) || y % 60 > 25) continue
        const gap = x < left(y) ? left(y)-x : x-right(y)
        const color = gap > 6 && gap < 15 ? [255, 255, 255] : [248, 195, 30]
        pixels.set([...color, 255], 4 * (y * width + x))
      }
    }
    const { sides } = findReceiptPaper(pixels, width, height, true)!
    expect(sides).toBeDefined()
    for (const [edge, expected] of [[sides!.left, left], [sides!.right, right]] as const) {
      for (let y = 32; y < 179; y++) {
        expect(Math.abs(edge[y]! - expected(y))).toBeLessThan(2.5)
        expect(Math.abs(edge[y]! - edge[y-1]!)).toBeLessThan(.5)
      }
    }
  })
  it('accepts a close-up on paper and rejects the bare tabletop', () => {
    const close = findReceiptPaper(view(() => true, [0, 0, 0]), width, height)!
    expect(close.left[100]).toBe(0)
    expect(close.right[100]).toBe(width)
    expect(close.bottomVisible).toBe(false)
    expect(findReceiptPaper(view(() => false, [80, 40, 28]), width, height)).toBeUndefined()
  })
})

describe('single-photo print protection', () => {
  it('keeps the amount and footer below a dark horizontal shadow', () => {
    const pixels = view(x => x >= 34 && x < 146, [39, 26, 13])
    for (let y=143; y<height; y++) for (let x=34; x<146; x++) {
      const tone = y%14 < 3 && x%9 < 4 && x>55 && x<125 ? 18 : 75
      pixels.set([tone, tone, tone, 255], 4*(y*width+x))
    }
    const paper = findReceiptPhoto(pixels, width, height)!
    expect(paper.bottom[90]).toBeGreaterThan(211)
    expect(paper.left[210]).toBeLessThan(56)
    expect(paper.right[210]).toBeGreaterThan(124)
    expect(sheetRows(paper)).toBeUndefined()
  })

  it('keeps the whole logo where a dark letter meets the paper edge', () => {
    const pixels = view(x => x >= 30 && x < 144, [41, 31, 24])
    for (let y=3; y<21; y++) for (let x=30; x<46; x++) {
      pixels.set([15,15,15,255], 4*(y*width+x))
    }
    const paper = findReceiptPhoto(pixels, width, height)!
    for (let y=3; y<21; y++) expect(paper.left[y]).toBeLessThanOrEqual(30)
    expect(paper.right[100]).toBeLessThan(150)
  })

  it('stops at the gap before another printed sheet', () => {
    const pixels = view(x => x >= 44 && x < 158, [27,19,11])
    for (let y=0; y<height; y++) for (let x=0; x<33; x++) {
      const tone = y%14 < 3 && x%9 < 4 ? 16 : 216
      pixels.set([tone,tone,tone,255], 4*(y*width+x))
    }
    const paper = findReceiptPhoto(pixels,width,height)!
    expect(paper.left[110]).toBeGreaterThan(35)
    expect(paper.left[110]).toBeLessThanOrEqual(44)
  })
})

it('keeps a nearly full-frame scan intact even with folded corners', () => {
  const pixels = view((x,y) => y > 1 && y < height-1 && x + height-y > 24, [12,12,12])
  const photo = findReceiptPhoto(pixels,width,height)!
  expect(photo.left.every(x => x === 0)).toBe(true)
  expect(photo.right.every(x => x === width)).toBe(true)
  expect(photo.top.every(y => y === 0)).toBe(true)
  expect(photo.bottom.every(y => y === height)).toBe(true)
  expect(photo.tilt).toBe(0)
})
