import type { Purchase } from '../api/models'

export interface PurchaseHistoryFilters {
  period: 'chart' | 'month' | 'all' | 'custom'
  keywords: string
  from: string
  to: string
  person: string
  category: string
  lowestFirst: boolean
}

export function invalidPurchaseRange({ period, from, to }: PurchaseHistoryFilters) {
  return period === 'custom' && !!from && !!to && from > to
}

function searchable(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

export function filterPurchaseHistory(
  purchases: Purchase[],
  filters: PurchaseHistoryFilters,
  categories: ReadonlyMap<string, { parent_id: string | null }>,
) {
  if (invalidPurchaseRange(filters)) return []

  const { period, from, to, person, category, lowestFirst } = filters
  const terms = searchable(filters.keywords).trim().split(/\s+/).filter(Boolean)
  const matches = purchases.filter(purchase => {
    const date = purchase.transaction_date
    if (period === 'custom' && ((from && date < from) || (to && date > to))) return false
    if (person && purchase.purchaser_id !== person) return false
    if (category && purchase.category_id !== category && categories.get(purchase.category_id)?.parent_id !== category) return false
    if (!terms.length) return true
    const text = searchable(`${purchase.item} ${purchase.merchant ?? ''} ${purchase.description ?? ''}`)
    return terms.every(term => text.includes(term))
  })

  // The input is newest first, which also breaks ties in the amount sort.
  return lowestFirst ? matches.sort((a, b) => a.amount_minor - b.amount_minor) : matches
}
