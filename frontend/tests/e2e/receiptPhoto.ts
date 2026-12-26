import { expect, type Locator, type Page } from '@playwright/test'

// Compare decoded pixels in the same color space. The local review still uses
// the upload, while the server can finish compacting it in the background.
export async function photoSample(locator: Locator) {
  return locator.evaluate(async el => {
    const img = el as HTMLImageElement
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = Math.round(128 * img.naturalHeight / img.naturalWidth)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data)
  })
}

export async function expectStoredPhoto(page: Page, sample: number[], url: string) {
  const error = await page.evaluate(async ({ sample, url }) => {
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = sample.length / (128 * 4)
    if (Math.abs(img.naturalHeight / img.naturalWidth * 128 - canvas.height) > 1) return Infinity
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const stored = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    return sample.reduce((sum, value, i) => sum + Math.abs(value - stored[i]!), 0) / stored.length
  }, { sample, url })
  expect(error).toBeLessThan(4)
}

// These fixtures already fill the camera sensor. Frame them as a user would
// before checking the OCR result, so no printed columns are outside the pane.
export async function fitCameraFixture(page: Page) {
  const view = page.viewportSize()!
  const height = await page.locator('video').evaluate(video => {
    const pane = video.parentElement!.getBoundingClientRect()
    return Math.round(innerHeight - pane.height + pane.width * video.videoHeight / video.videoWidth)
  })
  await page.setViewportSize({ width: view.width, height })
}
