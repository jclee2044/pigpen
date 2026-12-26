let owner: AbortSignal | undefined

/** Reserve before the permission prompt. Aborting also cancels a pending acquisition. */
export async function microphone(signal: AbortSignal) {
  signal.throwIfAborted()
  if (owner) throw new Error('The microphone is already in use.')
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('Open PigPen over HTTPS or localhost to use the microphone.')
  }
  owner = signal
  let stream: MediaStream | undefined
  function release() {
    stream?.getTracks().forEach(track => track.stop())
    if (owner === signal) owner = undefined
  }
  signal.addEventListener('abort', release, { once: true })
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    signal.throwIfAborted()
    if (!stream.getAudioTracks().length) throw new Error()
    return stream
  } catch (error) {
    release()
    signal.removeEventListener('abort', release)
    if (error instanceof DOMException && error.name === 'NotAllowedError') {
      throw new Error('Allow microphone access in your browser to continue.')
    }
    throw new Error('Could not open the microphone. Check your audio input.')
  }
}
