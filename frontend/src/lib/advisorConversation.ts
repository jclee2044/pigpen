import type { Answer, Exchange, Source } from '../api/advisor'
import type { VoiceRecord } from './voiceHistory'
import { voiceMoney } from './voiceMoney'

export interface Work {
  elapsedMs?: number
  checks?: string[]
  text?: string
  sources?: Source[]
  answerFirst?: true
  narration?: string
}

export function workLabel(ms?: number) {
  if (ms === undefined) return 'View lookup details'
  if (ms < 1000) return 'Worked for less than a second'
  const seconds = Math.round(ms / 1000)
  return 'Worked for ' + seconds + (seconds === 1 ? ' second' : ' seconds')
}

// Format the joined text, never individual deltas. A fragment can be part of
// a word, a space on its own or the decimal point in a dollar amount.
export function speechText(raw: string) {
  const text = raw.trim().replace(/\s+/g, ' ')
    .replace(/ +([.,!?…:;%])/g, '$1')
    .replace(/([$£€]) +(?=\d)/g, '$1')
    .replace(/(^|[.!?] +)(["“‘']?)(\p{Ll})/gu, (_, gap, quote, letter) => gap + quote + letter.toUpperCase())
  if (!text || /[.!?…]["”’')\]]*$/.test(text)) return text
  const last = text.split(/[.!?…]\s+/).at(-1)!
  const question = /^["“‘']?(?:how|what|why|which|who|when|where|whose|can|could|would|should|will|do|does|did|is|are|am|was|were|have|has|had)\b/i.test(last)
  return text.replace(/[,;:]?(["”’']*)$/, (question ? '?' : '.') + '$1')
}

type Row = { key: string } & (
  | { kind: 'sent'; text: string }
  | { kind: 'received'; text: string; reply?: Pick<Answer, 'answer' | 'sources'> }
  | { kind: 'work'; work: Work }
)

export function conversation(turns: Exchange[], records: VoiceRecord[], pending: string): Row[] {
  const groups = [
    ...turns.map((turn, index) => ({ started: turn.started, turn, index })),
    ...records.map(record => ({ started: record.started, record })),
  ].sort((a, b) => a.started - b.started)
  const rows: Row[] = []
  for (const group of groups) {
    if ('turn' in group) {
      const { turn, index } = group
      rows.push({ key: 'question-' + index, kind: 'sent', text: turn.question.trim() })
      if (turn.checks?.length) rows.push({ key: 'checks-' + index, kind: 'work', work: turn })
      rows.push({ key: 'answer-' + index, kind: 'received', text: turn.answer.trim(), reply: turn })
      continue
    }
    let lookup: Work | undefined
    group.record.lines.forEach((line, index) => {
      const key = group.record.id + '-' + index
      if (line.speaker === 'PigPen lookup') {
        const work: Work = { ...line, sources: line.purchase_id ? undefined : line.sources }
        rows.push({ key, kind: 'work', work })
        const answer = line.text.trim()
        lookup = line.answerFirst && answer ? work : undefined
        if (lookup) rows.push({
          key: key + '-answer', kind: 'received', text: voiceMoney(answer),
          ...(line.purchase_id && { reply: { answer, sources: line.sources ?? [] } }),
        })
        return
      }
      if (!line.text.trim()) return
      if (line.speaker === 'You') {
        lookup = undefined
        rows.push({ key, kind: 'sent', text: speechText(line.text) })
      } else {
        const text = voiceMoney(speechText(line.text))
        if (lookup) lookup.narration = text
        else rows.push({ key, kind: 'received', text })
      }
    })
  }
  // Reuse this key when the pending question gains its reply.
  if (pending) rows.push({ key: 'question-' + turns.length, kind: 'sent', text: pending.trim() })
  return rows
}
