import 'fake-indexeddb/auto'
import { expect, it, vi } from 'vitest'
import { insertSpeech } from '../../src/composables/useDictation'
import { microphone } from '../../src/lib/microphone'
import { saveVoice, voiceHistory, type VoiceRecord } from '../../src/lib/voiceHistory'
import { dollarSpeech, voiceMoney } from '../../src/lib/voiceMoney'
import { conversation, speechText, workLabel } from '../../src/lib/advisorConversation'

it('polishes completed speech without changing decimals, existing punctuation or the next fragment', () => {
  expect(speechText('  how   much is left    ')).toBe('How much is left?')
  expect(speechText('   yes ,   that’s $ 1,250.75  !  ')).toBe('Yes, that’s $1,250.75!')
  expect(speechText('okay. what did I spend  ')).toBe('Okay. What did I spend?')
  expect(speechText('  you have 12 % left   ')).toBe('You have 12% left.')
  expect(speechText(' “does that include gas” ')).toBe('“Does that include gas?”')
  expect(speechText('   ')).toBe('')
  expect(speechText('it’s fine…')).toBe('It’s fine…')
})

it('writes explicit US money in assistant captions with the original value and useful precision', () => {
  expect(voiceMoney('You spent two thousand, six hundred and fifty-three dollars and eighty cents against sixteen thousand five hundred, seventy-seven dollars allocated.'))
    .toBe('You spent $2,653.80 against $16,577 allocated.')
  expect(voiceMoney('That is negative seven dollars and five cents, then 8 cents and USD 1250.5.'))
    .toBe('That is -$7.05, then $0.08 and $1,250.50.')
  expect(voiceMoney('From $2000.00 to US$2,035.10, plus a dollar and twenty cents.'))
    .toBe('From $2,000 to $2,035.10, plus $1.20.')
  const other = '£2,653.80, three hundred pounds eighty pence, 7 purchases, and one hundred allocated.'
  expect(voiceMoney(other)).toBe(other)
})

it('builds a read-aloud script from the written answer by expanding only US dollar amounts', () => {
  const answer = 'You spent $2,653.80 against $16,577 allocated. This covers 12 purchases.'
  const script = dollarSpeech(answer)
  expect(script).toBe('You spent two thousand six hundred fifty-three dollars and eighty cents against sixteen thousand five hundred seventy-seven dollars allocated. This covers 12 purchases.')
  expect(voiceMoney(script)).toBe(answer)
  expect(dollarSpeech('Balances: -$0.01, $0, $1.01, and $3,004,020.05.'))
    .toBe('Balances: minus one cent, zero dollars, one dollar and one cent, and three million four thousand twenty dollars and five cents.')
  expect(dollarSpeech('CAD 10, CA$12.30, £10.05 and 6.2%.')).toBe('CAD 10, CA$12.30, £10.05 and 6.2%.')
})

it('interleaves typed exchanges with older voice history and keeps lookups out of message bubbles', () => {
  const typed = { started: 2, elapsedMs: 16020, question: '  Books? ', answer: ' Yes! ', month: '2026-12', as_of: '', sources: [], checks: ['Checked records.'] }
  const session = { id: 'older', scope: 'A', started: 1, lines: [
    { speaker: 'You' as const, text: '   is it seven dollars   ' },
    { speaker: 'PigPen lookup' as const, text: 'From the budget' },
    { speaker: 'Sir Pennysworth' as const, text: '  $7  ' },
  ] }
  const rows = conversation([typed], [session, { ...session, id: 'newer', started: 3 }], 'Hello')
  expect(rows.map(row => row.kind === 'work' ? workLabel(row.work.elapsedMs) : row.text)).toEqual([
    'Is it seven dollars?', 'View lookup details', '$7.', 'Books?', 'Worked for 16 seconds', 'Yes!',
    'Is it seven dollars?', 'View lookup details', '$7.', 'Hello',
  ])
  expect(workLabel(1100)).toBe('Worked for 1 second')
  expect(workLabel(890)).toBe('Worked for less than a second')
  expect(session.lines[0]?.text).toBe('   is it seven dollars   ')
})

it('renders the written voice lookup once and keeps follow-up chat out of its spoken reply', () => {
  const record = { id: 'call', scope: 'A', started: 1, lines: [
    { speaker: 'Sir Pennysworth', text: 'Let me check.' },
    { speaker: 'PigPen lookup', text: 'You have $7.50 left.', answerFirst: true },
    { speaker: 'Sir Pennysworth', text: 'Seven dollars and fifty cents remaining.' },
    { speaker: 'You', text: 'thanks' },
    { speaker: 'Sir Pennysworth', text: 'Of course.' },
  ] } satisfies VoiceRecord
  const rows = conversation([], [record], '')
  expect(rows.map(row => row.kind === 'work' ? row.work.narration : row.text)).toEqual([
    'Let me check.', '$7.50 remaining.', 'You have $7.50 left.', 'Thanks.', 'Of course.',
  ])
})

it('keeps surrounding text and punctuation, reserving space for the draft suffix', () => {
  expect(insertSpeech('One three', 3, 'two')).toEqual({ value: 'One two three', caret: 7, full: false })
  expect(insertSpeech('One.', 3, 'two').value).toBe('One two.')
  expect(insertSpeech('One\nthree', 4, 'two').value).toBe('One\ntwo three')
  expect(insertSpeech('x'.repeat(2000), 0, 'words')).toEqual({ value: 'x'.repeat(2000), caret: 0, full: true })
  expect(insertSpeech('x'.repeat(1995) + '?', 1995, 'one').full).toBe(true)
})

it('claims the mic synchronously and releases a late grant without disturbing the new owner', async () => {
  const first = new AbortController()
  const second = new AbortController()
  const stop = vi.fn()
  const track = { stop }
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] }
  const late = Promise.withResolvers<typeof stream>()
  const getUserMedia = vi.fn().mockReturnValueOnce(late.promise).mockResolvedValue(stream)
  vi.stubGlobal('window', { isSecureContext: true })
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  try {
    const pending = microphone(first.signal)
    await expect(microphone(second.signal)).rejects.toThrow('already in use')
    expect(getUserMedia).toHaveBeenCalledTimes(1)
    first.abort()
    await microphone(second.signal)
    late.resolve(stream)
    await expect(pending).rejects.toThrow()
    expect(stop).toHaveBeenCalledTimes(1)
    await expect(microphone(new AbortController().signal)).rejects.toThrow('already in use')
  } finally {
    second.abort()
    vi.unstubAllGlobals()
  }
  expect(stop).toHaveBeenCalledTimes(2)
})

it('limits voice history to this conversation and purges expired captions and lookups', async () => {
  const record = { id: 'first', scope: 'profile A', started: Date.now(), lines: [{ speaker: 'You' as const, text: 'Hi' }] }
  await saveVoice(record)
  await saveVoice({ ...record, id: 'expired', started: Date.now() - 7 * 86400000 })
  await saveVoice({ ...record, id: 'second', scope: 'profile B' })
  expect(await voiceHistory('profile A')).toEqual([record])
  expect(await voiceHistory('profile B')).toHaveLength(1)
})

it('attaches late punctuation to its speaker without breaking a reply in a saved call', async () => {
  await saveVoice({ id: 'overlap', scope: 'overlap', started: Date.now(), lines: [
    { speaker: 'You', text: 'I have a question' },
    { speaker: 'Sir Pennysworth', text: 'That' },
    { speaker: 'You', text: '.' },
    { speaker: 'Sir Pennysworth', text: '’s fine.' },
  ] })
  expect((await voiceHistory('overlap'))[0]?.lines).toEqual([
    { speaker: 'You', text: 'I have a question.' },
    { speaker: 'Sir Pennysworth', text: 'That’s fine.' },
  ])
})
