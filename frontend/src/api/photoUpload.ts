import { ApiError } from './client'
import { convertPhoto, needsConversion } from '../lib/libraryPhoto'

export async function uploadPhoto<T>(file: File, send: (photo: File) => Promise<T>): Promise<T> {
  if (!needsConversion(file)) {
    try {
      return await send(file)
    } catch (error) {
      // Only a definitive validation failure allows us to change the bytes.
      if (!(error instanceof ApiError) || error.code !== 'image_format') throw error
    }
  }
  return send(await convertPhoto(file))
}
