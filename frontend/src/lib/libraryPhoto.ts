import { cropFile, fullPhoto } from './receiptCrop'

export const photoTypes = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif'

export function needsConversion(file: File) {
  return file.size > 10 * 1024 * 1024 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
}

// Use the phone's decoder for HEIF, orientation and multi-picture camera files.
export async function convertPhoto(file: File) {
  const image = new Image()
  const url = URL.createObjectURL(file)
  try {
    image.src = url
    try {
      await image.decode()
    } catch {
      throw new Error('This browser couldn’t open the photo. Try a screenshot or a JPEG copy.')
    }
    const copy = await cropFile(image, fullPhoto)
    const name = file.name.replace(/\.[^.]+$/, '') || 'photo'
    return new File([copy], name + (copy.type === 'image/png' ? '.png' : '.jpg'), { type: copy.type })
  } finally {
    URL.revokeObjectURL(url)
  }
}
