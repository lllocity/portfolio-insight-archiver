import { describe, it, expect } from 'vitest'
import { formatBucket, summarizeBuckets } from '../stockNotes'
import type { EnrichedHolding, InvestmentBucket, StockStatus } from '@/types/portfolio'

function holding(
  tickerCode: string,
  totalValuation: string,
  opts: { bucket?: InvestmentBucket | null; status?: StockStatus | null; profitLoss?: string; dividend?: string | null } = {},
): EnrichedHolding {
  return {
    tickerCode,
    companyName: null,
    sectorName: '電気機器',
    totalQuantity: '100',
    weightedAvgPurchasePrice: '0',
    currentPrice: '0',
    dailyChange: '0',
    dailyChangePct: '0',
    totalProfitLoss: opts.profitLoss ?? '0',
    totalProfitLossPct: '0',
    totalValuation,
    memo: null,
    status: opts.status ?? null,
    bucket: opts.bucket ?? null,
    themeName: null,
    estimatedAnnualDividend: opts.dividend ?? null,
    dividendMonths: null,
    accounts: [{ account: 'tokutei', quantity: '100', valuation: '0' }],
  }
}

describe('formatBucket', () => {
  it('未分類は null', () => {
    expect(formatBucket(null, null)).toBeNull()
  })

  it('テーマ枠はテーマ名を括弧で付ける', () => {
    expect(formatBucket('theme', '半導体')).toBe('テーマ（半導体）')
    expect(formatBucket('theme', null)).toBe('テーマ')
  })

  it('テーマ以外の枠はテーマ名を無視する', () => {
    expect(formatBucket('value', '半導体')).toBe('バリュー')
    expect(formatBucket('yutai', null)).toBe('優待・応援')
  })
})

describe('summarizeBuckets', () => {
  it('枠ごとの評価額・割合・銘柄数を集計する（分母は保有評価額）', () => {
    const s = summarizeBuckets([
      holding('1111', '600000', { bucket: 'value' }),
      holding('2222', '200000', { bucket: 'value' }),
      holding('3333', '150000', { bucket: 'theme' }),
      holding('4444', '50000', { bucket: 'yutai' }),
    ])
    expect(s.totalValuation).toBe(1000000)
    expect(s.rows.map((r) => [r.bucket, r.valuation, r.pct, r.count])).toEqual([
      ['value', 800000, 80, 2],
      ['theme', 150000, 15, 1],
      ['yutai', 50000, 5, 1],
    ])
  })

  it('該当のない枠も 0 で並べ、未分類は該当があるときだけ末尾に出す', () => {
    const none = summarizeBuckets([holding('1111', '100', { bucket: 'value' })])
    expect(none.rows.map((r) => r.label)).toEqual(['バリュー', 'テーマ', '優待・応援'])
    expect(none.rows[1]).toMatchObject({ valuation: 0, pct: 0, count: 0 })

    const withUnclassified = summarizeBuckets([holding('1111', '300'), holding('2222', '100', { bucket: 'theme' })])
    const last = withUnclassified.rows[withUnclassified.rows.length - 1]
    expect(last).toMatchObject({ bucket: null, label: '未分類', valuation: 300, pct: 75 })
  })

  it('整理対象を枠ごと・全体で集計する（含み損益・失う年間配当を含む）', () => {
    const s = summarizeBuckets([
      holding('1111', '400000', { bucket: 'value', status: 'cleanup', profitLoss: '-30000', dividend: '12000' }),
      holding('2222', '400000', { bucket: 'value' }),
      holding('3333', '200000', { status: 'cleanup', profitLoss: '10000', dividend: null }),
    ])
    const value = s.rows.find((r) => r.bucket === 'value')!
    expect(value).toMatchObject({ cleanupValuation: 400000, cleanupCount: 1 })
    const unclassified = s.rows.find((r) => r.bucket === null)!
    expect(unclassified).toMatchObject({ cleanupValuation: 200000, cleanupCount: 1 })
    expect(s.cleanup).toEqual({ valuation: 600000, pct: 60, count: 2, profitLoss: -20000, annualDividend: 12000 })
  })

  it('保有がなければ割合は 0（0 除算しない）', () => {
    const s = summarizeBuckets([])
    expect(s.totalValuation).toBe(0)
    expect(s.rows.every((r) => r.pct === 0)).toBe(true)
    expect(s.cleanup.pct).toBe(0)
  })
})
