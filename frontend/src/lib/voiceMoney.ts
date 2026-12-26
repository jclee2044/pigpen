import { exactMoney } from './money'

const small = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen',
]
const tens = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
const scales = new Map([
  ['trillion', 1_000_000_000_000], ['billion', 1_000_000_000],
  ['million', 1_000_000], ['thousand', 1_000],
])
const numberGroups = [...scales, ['hundred', 100] as const]
const values = new Map(small.map((word, index) => [word, index]))
tens.forEach((word, index) => values.set(word, (index + 2) * 10))
values.set('a', 1)

const units = small.slice(1, 10).join('|')
const underHundred = '(?:' + small.join('|') + '|(?:' + tens.join('|') + ')(?:[ -](?:' + units + '))?)'
const group = '(?:(?:a|' + units + ') hundred(?:,? (?:and )?' + underHundred + ')?|' + underHundred + ')'
const words = group + '(?: (?:' + [...scales.keys()].join('|') + ')(?:,? (?:and )?' + group + ')?){0,4}'
const amount = '(?:(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d{1,2})?(?![.,]?\\d)|' + words + '|a)'
const cents = '(?:,? (?:and )?(' + amount + ') cents?\\b(?!-))?'
const currency = new RegExp(
  '(^|[^\\p{L}\\d$£€¥.,/−-])(minus |negative |[-−])?' +
  '(?:(?:US\\$|USD[ ]*|\\$)[ ]*(' + amount + ')(?: (?:US )?dollars?\\b)?' + cents +
  '|(' + amount + ') (?:US )?dollars?\\b(?!-)' + cents +
  '|(' + amount + ') cents?\\b(?!-))', 'giu',
)

function spokenNumber(text: string) {
  if (/^\d/.test(text)) return Number(text.replaceAll(',', ''))
  let total = 0
  let part = 0
  let lastScale = Infinity
  for (const word of text.toLowerCase().split(/[ ,-]+/)) {
    if (word === 'and') continue
    if (word === 'hundred') {
      part *= 100
      continue
    }
    const scale = scales.get(word)
    if (scale) {
      if (scale >= lastScale) return NaN
      total += part * scale
      part = 0
      lastScale = scale
    } else {
      part += values.get(word) ?? NaN
    }
  }
  return total + part
}

// Only explicit currency units identify amounts. Keep ambiguous numbers and
// foreign currencies as transcribed, including in calls saved on this device.
export function voiceMoney(text: string) {
  return text.replace(currency, (
    match, gap: string, sign: string | undefined, symbolDollars: string | undefined,
    symbolCents: string | undefined, spokenDollars: string | undefined,
    spokenCents: string | undefined, centsOnly: string | undefined,
  ) => {
    const dollars = spokenNumber(symbolDollars ?? spokenDollars ?? 'zero')
    const extra = symbolCents ?? spokenCents ?? centsOnly
    const fraction = extra ? spokenNumber(extra) : 0
    const minor = Math.round(dollars * 100) + fraction
    if (!Number.isSafeInteger(minor) || !Number.isInteger(fraction) ||
      ((symbolCents || spokenCents) && (fraction > 99 || !Number.isInteger(dollars)))) return match
    const formatted = exactMoney(sign ? -minor : minor).replace(/\.00$/, '')
    return gap + formatted
  })
}

function numberWords(value: number): string {
  if (value < 20) return small[value]!
  if (value < 100) {
    const ones = value % 10
    return tens[Math.floor(value / 10) - 2] + (ones ? '-' + small[ones] : '')
  }
  const [name, size] = numberGroups.find(([, size]) => value >= size)!
  const rest = value % size
  return numberWords(Math.floor(value / size)) + ' ' + name + (rest ? ' ' + numberWords(rest) : '')
}

// The written answer has already passed through voiceMoney. Expand only its
// formatted dollar amounts, leaving the rest of the answer intact.
export function dollarSpeech(answer: string) {
  return answer.replace(/(^|[^\p{L}\d$£€¥])(-?)\$(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{2}))?(?![.,]?\d)/gu, (
    match, gap: string, sign: string, whole: string, fraction: string | undefined,
  ) => {
    const dollars = Number(whole.replaceAll(',', ''))
    const cents = Number(fraction ?? 0)
    if (!Number.isSafeInteger(dollars * 100 + cents)) return match
    const parts = []
    if (dollars || !cents) parts.push(numberWords(dollars) + (dollars === 1 ? ' dollar' : ' dollars'))
    if (cents) parts.push(numberWords(cents) + (cents === 1 ? ' cent' : ' cents'))
    return gap + (sign ? 'minus ' : '') + parts.join(' and ')
  })
}
