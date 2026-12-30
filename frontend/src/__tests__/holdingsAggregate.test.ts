import { describe, it, expect } from 'vitest'
import { aggregateHoldings, type HoldingDbRow } from '../../../supabase/functions/_shared/holdings-aggregate.ts'

const row = (o: Partial<HoldingDbRow> & { ticker_code: string }): HoldingDbRow => ({
  account: 'tokutei',
  total_quantity: 100,
  weighted_avg_purchase_price: 1000,
  current_price: 1200,
  daily_change: 10,
  daily_change_pct: 0.84,
  total_profit_loss: 20000,
  total_profit_loss_pct: 20,
  total_valuation: 120000,
  ...o,
})

describe('aggregateHoldings', () => {
  it('1口座の銘柄は保存値をそのまま使い、口座の内訳を1件持つ', () => {
    const [h] = aggregateHoldings([row({ ticker_code: '1111', total_profit_loss_pct: '19.99' })])
    expect(h).toMatchObject({ ticker_code: '1111', total_quantity: 100, total_profit_loss_pct: 19.99, total_valuation: 120000 })
    expect(h.accounts).toEqual([{ account: 'tokutei', quantity: 100, valuation: 120000, profitLoss: 20000 }])
  })

  it('複数口座の銘柄は合算する（数量・評価額・損益は合計、平均取得単価は数量加重、損益率は損益÷取得額）', () => {
    const [h] = aggregateHoldings([
      row({ ticker_code: 'F', account: 'tokutei', total_quantity: 1000000, weighted_avg_purchase_price: 10000, total_valuation: 1100000, total_profit_loss: 100000 }),
      row({ ticker_code: 'F', account: 'nisa_tsumitate', total_quantity: 100000, weighted_avg_purchase_price: 9000, total_valuation: 110000, total_profit_loss: 20000 }),
    ])
    expect(h.total_quantity).toBe(1100000)
    expect(h.total_valuation).toBe(1210000)
    expect(h.total_profit_loss).toBe(120000)
    expect(h.weighted_avg_purchase_price).toBe(9909.0909)
    expect(h.total_profit_loss_pct).toBe(11.01) // 120000 / (1210000 - 120000)
    expect(h.accounts.map((a) => a.account)).toEqual(['tokutei', 'nisa_tsumitate'])
  })

  it('PostgREST が文字列で返す NUMERIC も数値として扱う', () => {
    const [h] = aggregateHoldings([
      row({ ticker_code: 'X', total_quantity: '100.5', total_valuation: '1000' }),
      row({ ticker_code: 'X', account: 'nisa_growth', total_quantity: '0.5', total_valuation: '10' }),
    ])
    expect(h.total_quantity).toBe(101)
    expect(h.total_valuation).toBe(1010)
  })

  it('口座不明（過去データ）の行も1銘柄として扱う', () => {
    const [h] = aggregateHoldings([row({ ticker_code: '1111', account: null })])
    expect(h.accounts[0].account).toBeNull()
  })

  it('銘柄の順序は最初に現れた順', () => {
    const hs = aggregateHoldings([
      row({ ticker_code: 'B' }), row({ ticker_code: 'A' }), row({ ticker_code: 'B', account: 'nisa_growth' }),
    ])
    expect(hs.map((h) => h.ticker_code)).toEqual(['B', 'A'])
  })
})
