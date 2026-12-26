import type { Purchase } from '../api/models'

/** Calendar weeks start Monday; edge weeks contain only this month's dates. */
export function spendingWeeks(month: string, purchases: Purchase[]) {
  const first = new Date(`${month}-01T12:00:00Z`)
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  const firstEnd = Math.min(last, 7 - (first.getUTCDay() + 6) % 7)
  const weeks = []
  for (let start = 1; start <= last;) {
    const end = start === 1 ? firstEnd : Math.min(last, start + 6)
    const date = (day: number) => `${month}-${String(day).padStart(2, '0')}`
    weeks.push({ start: date(start), end: date(end), label: `${start}–${end}`, items: [] as Purchase[],
      total: 0, byCategory: new Map<string, number>() })
    start = end + 1
  }
  for (const p of purchases) {
    if (!p.transaction_date.startsWith(month + '-')) continue
    const day = Number(p.transaction_date.slice(8))
    if (day < 1 || day > last) continue
    const week = weeks[Math.max(0, Math.ceil((day - firstEnd) / 7))]!
    week.items.push(p)
    week.total += p.amount_minor
    week.byCategory.set(p.category_id, (week.byCategory.get(p.category_id) ?? 0) + p.amount_minor)
  }
  return weeks
}

export type SpendingWeek = ReturnType<typeof spendingWeeks>[number]
export const spendingDayLabel = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' })

/** Include every transaction date in the clipped week, even when nothing was spent. */
export function spendingDays(week: SpendingWeek) {
  const days = []
  const cursor = new Date(week.start)
  const end = new Date(week.end)
  while (cursor <= end) {
    days.push({ date: cursor.toISOString().slice(0, 10), label: weekday.format(cursor), total: 0, byCategory: new Map<string, number>() })
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  const byDate = new Map(days.map(day => [day.date, day]))
  for (const purchase of week.items) {
    const day = byDate.get(purchase.transaction_date)!
    day.total += purchase.amount_minor
    const amounts = day.byCategory
    amounts.set(purchase.category_id, (amounts.get(purchase.category_id) ?? 0) + purchase.amount_minor)
  }
  return days
}

export function shiftMonth(month: string, direction: number) {
  const [year = 0, number = 1] = month.split('-').map(Number)
  const index = year * 12 + number - 1 + direction
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String(index % 12 + 1).padStart(2, '0')}`
}
