import type { ReceiptScan } from '../api/receipts'

export type ReceiptPhase = 'preparing' | 'sending' | 'queued' | 'reading' | 'applying' | 'saving'

export function scanPhase(status: ReceiptScan['status']): ReceiptPhase | undefined {
  if (status === 'queued') return 'queued'
  if (status === 'processing') return 'reading'
}
