import { describe, it, expect } from 'vitest'
import { nisaStatus, describeAccounts, summarizeAccounts } from '../account'
import type { AccountPart, EnrichedHolding } from '@/types/portfolio'

const part = (account: AccountPart['account'], valuation: string, quantity = '100'): AccountPart => ({ account, quantity, valuation })

function holding(tickerCode: string, accounts: AccountPart[]): EnrichedHolding {
  return {
    tickerCode, companyName: null, sectorName: '電気機器', totalQuantity: '0', weightedAvgPurchasePrice: '0',
    currentPrice: '0', dailyChange: '0', dailyChangePct: '0', totalProfitLoss: '0', totalProfitLossPct: '0',
    totalValuation: String(accounts.reduce((s, a) => s + parseFloat(a.valuation), 0)),
    memo: null, status: null, bucket: null, themeName: null, estimatedAnnualDividend: null, dividendMonths: null,
    accounts,
  }
}

describe('nisaStatus', () => {
  it('すべて NISA → all、一部 → partial、なし → null', () => {
    expect(nisaStatus([part('nisa_growth', '1')])).toBe('all')
    expect(nisaStatus([part('nisa_growth', '1'), part('nisa_tsumitate', '1')])).toBe('all')
    expect(nisaStatus([part('tokutei', '1'), part('nisa_tsumitate', '1')])).toBe('partial')
    expect(nisaStatus([part('tokutei', '1')])).toBeNull()
    expect(nisaStatus([part(null, '1')])).toBeNull()
  })
})

describe('describeAccounts', () => {
  it('表示順に口座ごとの数量を並べる', () => {
    expect(describeAccounts([part('nisa_tsumitate', '1', '224089'), part('tokutei', '1', '2724219')]))
      .toBe('特定 2,724,219 / NISAつみたて 224,089')
  })
})

describe('summarizeAccounts', () => {
  it('口座ごとの評価額・割合・銘柄数と NISA 合計割合を集計する（複数口座の銘柄は口座ごとに計上）', () => {
    const s = summarizeAccounts([
      holding('1111', [part('tokutei', '500')]),
      holding('2222', [part('nisa_growth', '200')]),
      holding('F', [part('tokutei', '200'), part('nisa_tsumitate', '100')]),
    ])
    expect(s.totalValuation).toBe(1000)
    expect(s.rows.map((r) => [r.account, r.valuation, r.pct, r.count])).toEqual([
      ['tokutei', 700, 70, 2],
      ['nisa_growth', 200, 20, 1],
      ['nisa_tsumitate', 100, 10, 1],
    ])
    expect(s.nisaPct).toBe(30)
  })

  it('該当のない口座は出さず、口座不明は末尾に出す', () => {
    const s = summarizeAccounts([holding('1111', [part(null, '100')]), holding('2222', [part('tokutei', '300')])])
    expect(s.rows.map((r) => r.label)).toEqual(['特定', '口座不明'])
    expect(s.nisaPct).toBe(0)
  })

  it('保有がなければ 0（0 除算しない）', () => {
    expect(summarizeAccounts([])).toEqual({ totalValuation: 0, rows: [], nisaPct: 0 })
  })
})
