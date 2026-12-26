import { openDb, writeMeta } from './storage'
import type { VoiceLine } from './voiceConnection'

export interface VoiceRecord {
  id: string
  scope: string
  started: number
  lines: VoiceLine[]
}

const prefix = 'voice:'
const lifetime = 7 * 24 * 60 * 60 * 1000

// The two caption streams can overlap. A late full stop belongs to the
// previous speaker and must not split the other speaker's current word.
export function joinSpeech(lines: VoiceLine[], fragment: VoiceLine) {
  if (fragment.speaker === 'PigPen lookup') return false
  const last = lines.at(-1)
  if (last?.speaker === fragment.speaker) {
    last.text += fragment.text
    return true
  }
  if (!/^[\s.,?!:;…。，！？"”’']*$/u.test(fragment.text)) return false
  for (let index = lines.length - 1; index >= 0; index--) {
    const previous = lines[index]
    if (previous?.speaker === fragment.speaker) {
      previous.text += fragment.text
      break
    }
  }
  return true
}

export function saveVoice(record: VoiceRecord) {
  return writeMeta(prefix + record.id, { ...record, lines: record.lines.map(line => ({ ...line, text: line.text.trim() })) })
}

export async function voiceHistory(scope: string) {
  const db = await openDb()
  return new Promise<VoiceRecord[]>((resolve, reject) => {
    const tx = db.transaction('meta', 'readwrite')
    const cursor = tx.objectStore('meta').openCursor(IDBKeyRange.bound(prefix, prefix + '\uffff'))
    const records: VoiceRecord[] = []
    const cutoff = Date.now() - lifetime
    cursor.onsuccess = () => {
      const entry = cursor.result
      if (!entry) return
      const record: VoiceRecord = entry.value
      if (record.started <= cutoff) entry.delete()
      else if (record.scope === scope) {
        // Repair the same split in calls stored by earlier versions.
        const lines: VoiceLine[] = []
        for (const line of record.lines) {
          if (!joinSpeech(lines, line)) lines.push(line)
        }
        records.push({ ...record, lines })
      }
      entry.continue()
    }
    tx.oncomplete = () => {
      db.close()
      resolve(records.sort((a, b) => a.started - b.started))
    }
    tx.onabort = () => {
      db.close()
      reject(tx.error)
    }
  })
}
