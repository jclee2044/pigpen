import type { PaperOutline } from './receiptPaper'

// Fractions of the original, upright photo. Never measure from a previous JPEG.
export interface CropBounds { left: number; top: number; right: number; bottom: number }
export type CropHandle = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se' | 'move'
export type CropSource = HTMLCanvasElement | File
export const fullPhoto: CropBounds = { left: 0, top: 0, right: 1, bottom: 1 }

export function detectedBounds(paper: PaperOutline, view: CropBounds): CropBounds {
  let left = paper.width, right = 0, top = paper.height, bottom = 0
  for (let y = 0; y < paper.height; y++) {
    if (paper.right[y]! <= paper.left[y]!) continue
    left = Math.min(left, paper.left[y]!)
    right = Math.max(right, paper.right[y]!)
    top = Math.min(top, y)
    bottom = y + 1
  }
  if (left >= right || top >= bottom) return view
  const width = view.right - view.left, height = view.bottom - view.top
  return {
    left: view.left + left / paper.width * width, right: view.left + right / paper.width * width,
    top: view.top + top / paper.height * height, bottom: view.top + bottom / paper.height * height,
  }
}

const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v))

export function adjustBounds(start: CropBounds, handle: CropHandle, dx: number, dy: number): CropBounds {
  const { left, top, right, bottom } = start
  if (handle === 'move') {
    const x = clamp(dx, -left, 1 - right), y = clamp(dy, -top, 1 - bottom)
    return { left: left + x, top: top + y, right: right + x, bottom: bottom + y }
  }
  // Keep handles in order even when a finger travels past the opposite edge.
  const minWidth = Math.min(.08, right - left), minHeight = Math.min(.08, bottom - top)
  return {
    left: handle.includes('w') ? clamp(left + dx, 0, right - minWidth) : left,
    right: handle.includes('e') ? clamp(right + dx, left + minWidth, 1) : right,
    top: handle.includes('n') ? clamp(top + dy, 0, bottom - minHeight) : top,
    bottom: handle.includes('s') ? clamp(bottom + dy, top + minHeight, 1) : bottom,
  }
}

export function cropPixels(bounds: CropBounds, width: number, height: number) {
  const x = Math.floor(bounds.left * width), y = Math.floor(bounds.top * height)
  return { x, y, width: Math.ceil(bounds.right * width) - x, height: Math.ceil(bounds.bottom * height) - y }
}

export async function cropFile(source: HTMLCanvasElement | HTMLImageElement, bounds: CropBounds) {
  const w = source instanceof HTMLImageElement ? source.naturalWidth : source.width
  const h = source instanceof HTMLImageElement ? source.naturalHeight : source.height
  const area = cropPixels(bounds, w, h)
  // Leave headroom under mobile canvas limits for large library photos.
  const scale = Math.min(1, Math.sqrt(12000000 / (area.width * area.height)))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(area.width * scale)
  canvas.height = Math.round(area.height * scale)
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Cannot open this photo. Try a smaller image.')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(source, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height)
    // Another JPEG pass can erase a faint pen stroke. Prefer a lossless
    // crop when even the raw pixels fit comfortably under the upload cap.
    if (canvas.width * canvas.height <= 2000000) {
      const png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
      if (png && png.size <= 10 * 1024 * 1024) return new File([png], 'receipt.png', { type: 'image/png' })
    }
    for (const quality of [.98, .8]) {
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
      if (blob && blob.size <= 10 * 1024 * 1024) return new File([blob], 'receipt.jpg', { type: 'image/jpeg' })
    }
    throw new Error('The photo is too large. Select a smaller area and try again.')
  } finally {
    canvas.width = canvas.height = 0
  }
}
