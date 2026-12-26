import { ref } from 'vue'
import { transcribe } from '../api/advisor'
import { ApiError } from '../api/client'
import { microphone } from '../lib/microphone'

const formats = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus']
export const draftLimit = 2000

export function insertSpeech(draft: string, caret: number, text: string) {
  const before = draft.slice(0, caret)
  const after = draft.slice(caret)
  const left = before && !/[\s([{“]$/.test(before) && !/^[,.;:!?)]/.test(text) ? ' ' : ''
  const right = after && !/^[\s,.;:!?)\]}”]/.test(after) ? ' ' : ''
  const room = Math.max(0, draftLimit - draft.length - left.length - right.length)
  const words = text.slice(0, room).replace(/[\uD800-\uDBFF]$/, '').trimEnd()
  const insertion = words ? left + words + right : ''
  const value = before + insertion + after
  return { value, caret: before.length + insertion.length, full: value.length >= draftLimit || words !== text }
}

export function useDictation(insert: (text: string, send: boolean) => void) {
  const phase = ref<'idle' | 'permission' | 'recording' | 'transcribing'>('idle')
  const error = ref('')
  const retryClip = ref<Blob>()
  let mic: AbortController | undefined
  let upload: AbortController | undefined
  let recorder: MediaRecorder | undefined
  let limit: number | undefined
  let submit = false

  function release() {
    clearTimeout(limit)
    mic?.abort()
    mic = undefined
    recorder = undefined
  }

  function discard() {
    if (recorder?.state === 'recording') recorder.stop()
    release()
    upload?.abort()
    upload = undefined
    phase.value = 'idle'
    error.value = ''
    retryClip.value = undefined
  }

  async function recognize(clip: Blob, send: boolean) {
    const request = new AbortController()
    upload = request
    phase.value = 'transcribing'
    error.value = ''
    retryClip.value = undefined
    try {
      const result = await transcribe(clip, request.signal)
      if (request.signal.aborted) return
      if (!result?.text?.trim()) throw new Error('No speech detected. Try again.')
      insert(result.text.trim(), send)
    } catch (reason) {
      if (request.signal.aborted) return
      if (reason instanceof ApiError && (!reason.status || reason.status === 429 || reason.status >= 500)) {
        retryClip.value = clip
      }
      error.value = reason instanceof ApiError && !reason.status
        ? 'Could not reach PigPen. Retry when connected.'
        : reason instanceof Error ? reason.message : 'Could not transcribe this recording.'
    } finally {
      if (upload === request) {
        upload = undefined
        phase.value = 'idle'
      }
    }
  }

  function stop(send = false) {
    if (phase.value === 'permission') return discard()
    if (!recorder || recorder.state !== 'recording') return
    submit = send
    phase.value = 'transcribing'
    clearTimeout(limit)
    recorder.stop()
    mic?.abort()
  }

  async function record() {
    if (phase.value !== 'idle') return
    discard()
    const format = typeof MediaRecorder !== 'undefined' && formats.find(type => MediaRecorder.isTypeSupported(type))
    if (!format) {
      error.value = 'This browser cannot record dictation.'
      return
    }
    phase.value = 'permission'
    submit = false
    const capture = new AbortController()
    mic = capture
    try {
      const stream = await microphone(capture.signal)
      if (mic !== capture) return
      const active = new MediaRecorder(stream, { mimeType: format, audioBitsPerSecond: 64000 })
      recorder = active
      const parts: Blob[] = []
      active.ondataavailable = event => {
        if (event.data.size) parts.push(event.data)
      }
      active.onerror = () => {
        if (mic !== capture) return
        discard()
        error.value = 'Recording failed. Try again.'
      }
      active.onstop = () => {
        if (mic !== capture) return
        release()
        if (!parts.length) {
          phase.value = 'idle'
          error.value = 'The recording was empty. Try again.'
          return
        }
        void recognize(new Blob(parts, { type: active.mimeType || format }), submit)
      }
      active.start()
      phase.value = 'recording'
      limit = window.setTimeout(() => stop(), 30000)
    } catch (reason) {
      if (mic !== capture) return
      discard()
      error.value = reason instanceof Error ? reason.message : 'Could not start recording.'
    }
  }

  function retry() {
    if (retryClip.value) void recognize(retryClip.value, false)
  }
  return { phase, error, retryClip, record, stop, discard, retry }
}
