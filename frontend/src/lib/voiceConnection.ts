import { createAdvisorSender, startVoice, type ChatContext, type Source, type Turn } from '../api/advisor'
import { microphone } from './microphone'
import { dollarSpeech, voiceMoney } from './voiceMoney'

export type VoiceLine =
  | { speaker: 'You' | 'Sir Pennysworth'; text: string }
  | { speaker: 'PigPen lookup'; text: string; checks?: string[]; sources?: Source[]; elapsedMs?: number; answerFirst?: true; purchase_id?: string }
interface Handlers {
  connected: (sessionId: string) => void
  line: (line: VoiceLine) => void
  closed: (error?: string) => void
  playbackBlocked: () => void
  purchaseSaved: () => void
}

function gatherIce(peer: RTCPeerConnection, signal: AbortSignal) {
  if (peer.iceGatheringState === 'complete') return Promise.resolve()
  return new Promise<void>((resolve, reject) => {
    function cleanUp() {
      peer.removeEventListener('icegatheringstatechange', changed)
      signal.removeEventListener('abort', cancel)
    }
    function changed() {
      if (peer.iceGatheringState !== 'complete') return
      cleanUp()
      resolve()
    }
    function cancel() {
      cleanUp()
      reject(signal.reason)
    }
    peer.addEventListener('icegatheringstatechange', changed)
    signal.addEventListener('abort', cancel)
    if (signal.aborted) cancel()
  })
}

export function voiceConnection(context: ChatContext, audio: HTMLAudioElement, handlers: Handlers) {
  const mic = new AbortController()
  const tasks = new AbortController()
  const calls = new Set<string>()
  const turns: Turn[] = [...context.history]
  const send = createAdvisorSender()
  let peer: RTCPeerConnection | undefined
  let events: RTCDataChannel | undefined
  let timer: number | undefined
  let sessionId = ''
  let connected = false
  let closed = false

  function finish(error?: string) {
    if (closed) return
    closed = true
    clearTimeout(timer)
    mic.abort()
    tasks.abort()
    events?.close()
    peer?.close()
    audio.pause()
    audio.srcObject = null
    handlers.closed(error)
  }

  function end(leaving = false) {
    if (closed) return
    mic.abort()
    if (!tasks.signal.aborted) {
      tasks.abort()
      clearTimeout(timer)
      if (!connected || events?.readyState !== 'open') return finish()
      try {
        events.send(JSON.stringify({ type: 'session.close' }))
      } catch {
        return finish()
      }
      timer = window.setTimeout(() => finish(), 15000)
    }
    if (leaving) finish()
  }

  async function relay(item: { call_id: string; name: string; arguments: string }) {
    if (!item.call_id || calls.has(item.call_id) || tasks.signal.aborted) return
    calls.add(item.call_id)
    let output: { answer: string; read_aloud: string } | { error: string }
    try {
      if (item.name !== 'ask_advisor') throw new Error()
      const question: unknown = JSON.parse(item.arguments)?.question
      if (typeof question !== 'string' || !question.trim() || question.length > 2000) throw new Error()
      const reply = await send({ ...context, history: turns.slice(-6) }, question, tasks.signal)
      if (reply.purchase_id) handlers.purchaseSaved()
      if (tasks.signal.aborted) return
      const answer = voiceMoney(reply.answer.trim())
      turns.push({ role: 'user', content: question }, { role: 'assistant', content: answer.slice(0, 6000) })
      output = { answer, read_aloud: dollarSpeech(answer) }
      handlers.line({
        speaker: 'PigPen lookup', text: answer, elapsedMs: reply.elapsedMs,
        checks: reply.checks, sources: reply.sources, answerFirst: true, purchase_id: reply.purchase_id,
      })
    } catch {
      output = { error: 'PigPen could not confirm the result. For a purchase request, ask the user to check Purchases before retrying.' }
    }
    if (tasks.signal.aborted || events?.readyState !== 'open') return
    try {
      events.send(JSON.stringify({
        type: 'response.item.create',
        item: { type: 'function_call_output', call_id: item.call_id, output: JSON.stringify(output) },
      }))
      events.send(JSON.stringify({ type: 'response.create' }))
    } catch {
      finish('The voice connection was lost.')
    }
  }

  function receive(message: MessageEvent) {
    if (closed) return
    let event
    try { event = JSON.parse(message.data) } catch { return }
    switch (event?.type) {
      case 'session.started':
        if (connected || tasks.signal.aborted) return
        clearTimeout(timer)
        connected = true
        handlers.connected(sessionId)
        break
      case 'session.closed':
        finish()
        break
      case 'error':
        finish('Voice chat ran into an error. Please try again.')
        break
      case 'session.input_transcript.delta':
      case 'session.output_transcript.delta':
        if (typeof event.delta === 'string' && event.delta) {
          handlers.line({ speaker: event.type === 'session.input_transcript.delta' ? 'You' : 'Sir Pennysworth', text: event.delta })
        }
        break
      case 'response.event':
        if (connected && event.event?.type === 'response.output_item.done' && event.event.item?.type === 'function_call') {
          void relay(event.event.item)
        }
    }
  }

  async function connect() {
    try {
      if (!window.RTCPeerConnection) throw new Error('This browser does not support voice chat.')
      const stream = await microphone(mic.signal)
      if (closed) return
      timer = window.setTimeout(() => finish('Voice chat timed out. Please try again.'), 45000)
      const connection = new RTCPeerConnection()
      peer = connection
      for (const track of stream.getAudioTracks()) {
        track.onended = () => finish('Microphone disconnected.')
        connection.addTrack(track, stream)
      }
      connection.ontrack = event => {
        if (closed || event.track.kind !== 'audio') return
        audio.srcObject = event.streams[0] ?? new MediaStream([event.track])
        void audio.play().catch(() => { if (!closed) handlers.playbackBlocked() })
      }
      connection.onconnectionstatechange = () => {
        if (['failed', 'closed'].includes(connection.connectionState)) finish('Voice connection lost.')
      }
      events = connection.createDataChannel('oai-events')
      events.onmessage = receive
      events.onerror = () => finish('Voice connection lost.')
      events.onclose = () => finish(tasks.signal.aborted ? undefined : 'Voice connection lost.')
      const offer = await connection.createOffer()
      if (closed) return
      await connection.setLocalDescription(offer)
      await gatherIce(connection, tasks.signal)
      if (closed || !connection.localDescription) return
      const answer = await startVoice(context, connection.localDescription.sdp, tasks.signal)
      if (closed) return
      sessionId = answer.session_id
      await connection.setRemoteDescription({ type: 'answer', sdp: answer.sdp })
    } catch (error) {
      if (!closed) finish(error instanceof Error ? error.message : 'Could not start voice chat.')
    }
  }

  return { connect, end }
}
