import type { ChangePage, Snapshot, Row, Resources } from '../api/models'
import { emptyRecords } from '../api/models'

export function applyPage(snapshot: Snapshot, page: ChangePage): Snapshot {
  const records = { ...emptyRecords(), ...snapshot.records }
  const changed = new Map<keyof Resources, Map<string, Row>>()
  let cursor = snapshot.cursor
  for (const { resource, record, cursor: position } of page.changes) {
    if (!Object.hasOwn(records, resource) || !Number.isSafeInteger(position) || position <= cursor
      || typeof record.id !== 'string' || !Number.isSafeInteger(record.revision)) {
      throw new Error('Could not safely read the latest changes. Update PigPen before syncing again.')
    }
    let index = changed.get(resource)
    if (!index) {
      index = new Map(records[resource].map(row => [row.id, row]))
      changed.set(resource, index)
    }
    const existing = index.get(record.id)
    if (!existing || existing.revision <= record.revision) index.set(record.id, record)
    cursor = position
  }
  if (cursor !== page.next_cursor || (!page.changes.length && page.has_more)) {
    throw new Error('Incomplete sync page. No local cursor was advanced.')
  }
  if (!changed.size) return snapshot
  for (const [resource, index] of changed) Object.assign(records, { [resource]: [...index.values()] })
  return { cursor, records, cursor_token: page.cursor_token }
}
