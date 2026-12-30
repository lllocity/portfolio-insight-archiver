import { describe, it, expect } from 'vitest'
import { bucketBadgeClass, bucketBarClass, bucketTextClass } from '../bucketColors'
import { BUCKETS } from '../stockNotes'

describe('bucketColors', () => {
  it('枠ごとに異なる色を返す', () => {
    const badges = new Set([...BUCKETS, null].map(bucketBadgeClass))
    const bars = new Set([...BUCKETS, null].map(bucketBarClass))
    expect(badges.size).toBe(BUCKETS.length + 1)
    expect(bars.size).toBe(BUCKETS.length + 1)
  })

  it('バッジの文字色は文字色クラスと一致する', () => {
    for (const b of [...BUCKETS, null]) {
      expect(bucketBadgeClass(b)).toContain(bucketTextClass(b))
    }
  })
})
