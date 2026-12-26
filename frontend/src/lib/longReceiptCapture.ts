import type { receiptCrop } from './receiptCapture'
import { drawPaper, findReceiptPaper, paperSection, uprightPaper } from './receiptPaper'
import { chooseSeam, printDetail } from './receiptSharpness'
import { compose, identity, matchReceipt, receiptEndVisible, receiptInk, type FramePose, type InkFrame } from './receiptOverlap'

interface Section {
  canvas: HTMLCanvasElement
  y: number
  skip: number
}
const alignMessage = 'Move back until the last captured lines are in view.'
const lengthMessage = 'Scan limit reached. Start over from slightly farther away to fit the whole receipt.'

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

function release(canvas: HTMLCanvasElement) {
  canvas.width = canvas.height = 0
}

/** Keep completed strips and one full registered frame between samples. */
export class LongReceiptCapture {
  private readonly preview = canvasOf(1, 1)
  private readonly detailCanvas = canvasOf(160, 1)
  private detail?: ReturnType<typeof printDetail>
  private readonly strips: Section[] = []
  private last?: Section
  private anchor?: InkFrame
  private pose = identity
  private firstPose = identity
  private sawBothSides = false
  private captureSize?: { width: number; height: number }
  private top = 0
  private left = 0
  private right = 0
  count = 0
  bottomVisible = false

  sample(video: HTMLVideoElement, crop: ReturnType<typeof receiptCrop>, finish = false): string | undefined {
    if (!crop.width || !crop.height) return 'Wait for the camera and try again.'
    const scale = Math.min(1, 1152 / crop.width, 1536 / crop.height)
    // Keep world coordinates stable if autofocus changes camera resolution.
    const size = this.captureSize ?? { width: Math.round(crop.width * scale), height: Math.round(crop.height * scale) }
    const { width: w, height: h } = size
    if (Math.abs(crop.width * h / (crop.height * w) - 1) > .025) return 'Camera orientation changed. Start over.'
    const previewScale = Math.min(1, 192 / w, 272 / h)
    const pw = Math.max(1, Math.round(w * previewScale)), ph = Math.max(1, Math.round(h * previewScale))
    if (this.preview.width !== pw || this.preview.height !== ph) {
      if (this.anchor) return 'Camera orientation changed. Start over.'
      this.preview.width = pw
      this.preview.height = ph
    }
    const ctx = this.preview.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Camera preview unavailable')
    ctx.imageSmoothingQuality = 'medium'
    ctx.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, pw, ph)
    const pixels = ctx.getImageData(0, 0, pw, ph).data
    const paper = findReceiptPaper(pixels, pw, ph, true)
    if (!paper || (this.sawBothSides && !paper.bothSides)) return 'Center the receipt with both paper edges visible.'
    const atEnd = paper.bottomVisible && (paper.bothSides || receiptEndVisible(pixels,pw,ph))
    // Register the print only. Grain and patterns on the surface underneath
    // can move differently from a curled receipt as the camera tilts.
    for (let y = 0; y < ph; y++) {
      pixels.fill(255, y*pw*4, (y*pw+paper.left[y]!)*4)
      pixels.fill(255, (y*pw+paper.right[y]!)*4, (y+1)*pw*4)
    }
    const next = receiptInk(pixels, pw, ph)
    const previous = this.last
    let pose = uprightPaper(paper)
    if (previous && this.anchor) {
      const match = matchReceipt(this.anchor, next)
      if (!match) return alignMessage
      pose = compose(this.pose, { ...match, x: match.x * w / pw, y: match.y * h / ph })
      const centerY = (p: FramePose) => p.y + (p.b * w + p.a * h) / 2
      const advance = centerY(pose) - centerY(this.pose)
      if (advance < -h * .035) return alignMessage
      // Keep a short final movement when it first brings the edge into view.
      if (advance < (finish || (atEnd && !this.bottomVisible) ? h / ph : h * .055)) return
      const relativeTurn = pose.b*this.firstPose.a - pose.a*this.firstPose.b
      const scale = Math.hypot(pose.a,pose.b)
      const centerX = (p: FramePose) => p.x + (p.a*w - p.b*h)/2
      if (Math.abs(relativeTurn) > .3 || scale < .65 || scale > 1.5 || Math.abs(centerX(pose)-centerX(this.firstPose)) > w*.48) return alignMessage
    } else if (!next.readable) {
      return 'Frame the printed lines at the top, then hold the shutter.'
    }

    const box = paperSection(paper,w,h,pose)
    const top = previous ? this.top : box.top
    const left = previous ? this.left : box.left, right = previous ? this.right : box.left + box.width
    const width = right-left, height = box.bottom-top
    if (height > 14000 || height*width > 10_000_000) return lengthMessage
    const strip = this.detailCanvas
    if (strip.height !== h) strip.height = h
    const detailCtx = strip.getContext('2d', { willReadFrequently: true })
    if (!detailCtx) throw new Error('Camera preview unavailable')
    detailCtx.imageSmoothingQuality = 'medium'
    detailCtx.drawImage(video, crop.x + crop.width * .24, crop.y, crop.width * .52, crop.height, 0, 0, strip.width, h)
    const detail = printDetail(detailCtx.getImageData(0, 0, strip.width, h).data, strip.width, h, pose, w)
    let join = top
    if (previous) {
      const lastBottom = previous.y + previous.canvas.height
      // A newly visible edge may trim a few rows from the last exposure.
      // Use the measured end for both the preview and the saved image.
      if (box.bottom <= lastBottom && !(atEnd && !this.bottomVisible && lastBottom-box.bottom <= h*.025)) return
      // Prefer the clearer exposure, then find whitespace away from corners.
      const start = Math.max(previous.y, box.top)
      const overlap = lastBottom - start
      if (overlap < h * .13) return alignMessage
      const seam = this.detail ? chooseSeam(this.detail, detail) : .5
      if (seam === 'blur') return 'Motion blur. Pause here until the print is sharp.'
      const mid = start + overlap * seam
      join = Math.round(mid)
      let lowest = Infinity
      for (let row = 3; row < ph - 3; row++) {
        const y = Math.round(pose.y + pose.b * w / 2 + pose.a * row * h / ph)
        if (Math.abs(y - mid) > overlap * (seam === .5 ? .16 : .08)) continue
        const cost = next.rows[row]! + next.rows[row - 1]! + Math.abs(y - mid) * .1
        if (cost < lowest) { lowest = cost; join = y }
      }
      join = Math.max(previous.y + previous.skip, join)
    }
    const canvas = drawPaper(video,crop,w,h,pose,box,width,
      paper.bothSides ? box.left : left, paper.bothSides ? box.right : right)
    if (previous) {
      const y = previous.y + previous.skip, height = join - y
      if (height > 0) {
        const strip = canvasOf(previous.canvas.width, height)
        const stripContext = strip.getContext('2d')
        if (!stripContext) throw new Error('Camera strip unavailable')
        stripContext.drawImage(previous.canvas, 0, -previous.skip)
        this.strips.push({ canvas: strip, y, skip: 0 })
      }
      release(previous.canvas)
    }
    this.last = { canvas, y: box.top, skip: join - box.top }
    this.top = top
    this.left = left
    this.right = right
    this.anchor = next
    this.bottomVisible = atEnd
    this.detail = detail
    this.captureSize = size
    if (!previous) this.firstPose = pose
    this.sawBothSides ||= paper.bothSides
    this.pose = pose
    this.count++
  }

  drawPreview(canvas: HTMLCanvasElement) {
    if (!this.last) return
    const width = this.right - this.left, height = this.last.y + this.last.canvas.height - this.top
    const scale = Math.min(520 / width, 4096 / height)
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    this.draw(canvas)
  }

  private draw(target: HTMLCanvasElement) {
    if (!this.last) return
    const ctx = target.getContext('2d')
    if (!ctx) throw new Error('Receipt image unavailable')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, target.width, target.height)
    ctx.scale(target.width / (this.right - this.left), target.height / (this.last.y + this.last.canvas.height - this.top))
    for (const { canvas, y, skip } of [...this.strips, this.last]) {
      const height = canvas.height - skip
      ctx.drawImage(canvas, 0, skip, canvas.width, height, 0, y + skip - this.top, canvas.width, height)
    }
  }

  async photo() {
    if (!this.last) throw new Error('No receipt captured')
    const joined = canvasOf(this.right - this.left, this.last.y + this.last.canvas.height - this.top)
    try {
      this.draw(joined)
      for (const quality of [.91, .78]) {
        const blob = await new Promise<Blob | null>(resolve => joined.toBlob(resolve, 'image/jpeg', quality))
        if (blob && blob.size <= 10 * 1024 * 1024) return new File([blob], 'long-receipt.jpg', { type: 'image/jpeg' })
      }
      throw new Error('Receipt image too large')
    } finally { release(joined) }
  }

  dispose() {
    for (const section of this.strips) release(section.canvas)
    if (this.last) release(this.last.canvas)
    release(this.preview)
    release(this.detailCanvas)
    this.detail = undefined
    this.last = undefined
    this.anchor = undefined
    this.strips.length = 0
  }
}
