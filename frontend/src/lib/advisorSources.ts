import type { Answer, Source } from '../api/advisor'

function words(text: string) {
  return text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()
}

export function relatedLinks({ answer, sources }: Pick<Answer, 'answer' | 'sources'>): Source[] {
  // Search results can include unrelated records. Require a whole purchase name
  // and skip ambiguous names shared by different purchases.
  const text = ' ' + words(answer) + ' '
  const purchases = new Map<string, Source | null>()
  for (const source of sources) {
    if (!source.path.startsWith('/purchases?detail=')) continue
    const name = words(source.label)
    if (!name || !text.includes(' ' + name + ' ')) continue
    if (!purchases.has(name)) purchases.set(name, source)
    else if (purchases.get(name)?.path !== source.path) purchases.set(name, null)
  }

  const matches = [...purchases].flatMap(([name, source]) =>
    source ? [{ source, position: text.indexOf(' ' + name + ' ') }] : [],
  )
  if (matches.length) {
    return matches.sort((a, b) => a.position - b.position).slice(0, 2).map(match => match.source)
  }

  const budget = sources.find(source => source.path === '/budget')
  return budget && text.includes(' budget ') ? [budget] : []
}
