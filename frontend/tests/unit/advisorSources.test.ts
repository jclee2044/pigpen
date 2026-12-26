import { describe, expect, it } from 'vitest'
import { relatedLinks } from '../../src/lib/advisorSources'

const budget = { label: 'View budget', path: '/budget' }
const review = { label: 'View monthly analysis', path: '/analyses/2026-12' }
const purchase = (label: string, id: number) => ({ label, path: '/purchases?detail=' + id })
const dinner = purchase('Dinner at The HAMILTON', 1)
const hotpot = purchase('Hotpot', 2)
const bar = purchase('Bar', 3)
const sources = [budget, review, purchase('Gas', 4), bar, hotpot, dinner]

describe('advisor reply links', () => {
  it('shows the first two named purchases in reply order', () => {
    const answer = 'Dinner at the Hamilton ($80), hotpot ($25) and a bar visit ($10).'
    expect(relatedLinks({ answer, sources })).toEqual([dinner, hotpot])
  })

  it('omits routine links, partial words and unrelated purchases', () => {
    for (const answer of ['Thanks!', 'The monthly analysis includes barbecue in Las Vegas.', 'You spent $115.']) {
      expect(relatedLinks({ answer, sources })).toEqual([])
    }
  })

  it('uses a budget link only as a relevant fallback', () => {
    expect(relatedLinks({ answer: 'Check the budget.', sources })).toEqual([budget])
    expect(relatedLinks({ answer: 'Check the budget.', sources: [] })).toEqual([])
    expect(relatedLinks({ answer: 'Hotpot was within budget.', sources })).toEqual([hotpot])
  })

  it('avoids duplicate and ambiguous purchase links', () => {
    expect(relatedLinks({ answer: 'Hotpot', sources: [hotpot, hotpot] })).toEqual([hotpot])
    expect(relatedLinks({ answer: 'Hotpot', sources: [hotpot, purchase('HOTPOT', 5)] })).toEqual([])
  })
})
