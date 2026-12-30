import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import BucketSummary from '../BucketSummary.vue'
import type { EnrichedHolding, InvestmentBucket, StockStatus } from '@/types/portfolio'

function holding(tickerCode: string, totalValuation: string, bucket: InvestmentBucket | null, status: StockStatus | null = null): EnrichedHolding {
  return {
    tickerCode, companyName: null, sectorName: '電気機器', totalQuantity: '100',
    weightedAvgPurchasePrice: '0', currentPrice: '0', dailyChange: '0', dailyChangePct: '0',
    totalProfitLoss: '-5000', totalProfitLossPct: '0', totalValuation,
    memo: null, status, bucket, themeName: null, estimatedAnnualDividend: '1000', dividendMonths: null,
    accounts: [{ account: 'tokutei', quantity: '100', valuation: totalValuation }],
  }
}

describe('BucketSummary', () => {
  it('枠ごとの割合と整理対象の割合を表示する', () => {
    const wrapper = mount(BucketSummary, {
      props: {
        holdings: [
          holding('1111', '750000', 'value', 'cleanup'),
          holding('2222', '250000', 'theme'),
        ],
      },
    })
    const rows = wrapper.findAll('[data-testid="bucket-row"]')
    expect(rows.map((r) => r.find('[data-testid="bucket-pct"]').text())).toEqual(['75.0%', '25.0%', '0.0%'])
    expect(rows[0].text()).toContain('1銘柄')
    expect(wrapper.find('[data-testid="cleanup-pct"]').text()).toBe('75.0%')
    expect(wrapper.find('[data-testid="cleanup-summary"]').text()).toContain('-¥5,000')
  })

  it('未分類の銘柄があれば未分類の行を出す', () => {
    const wrapper = mount(BucketSummary, { props: { holdings: [holding('1111', '100', null)] } })
    const rows = wrapper.findAll('[data-testid="bucket-row"]')
    expect(rows[rows.length - 1].text()).toContain('未分類')
  })

  it('口座別の割合と NISA 合計を表示する', () => {
    const h1 = holding('1111', '600000', 'value')
    const h2 = { ...holding('2222', '400000', 'theme'), accounts: [{ account: 'nisa_growth' as const, quantity: '100', valuation: '400000' }] }
    const wrapper = mount(BucketSummary, { props: { holdings: [h1, h2] } })
    const rows = wrapper.findAll('[data-testid="account-row"]')
    expect(rows.map((r) => r.find('td').text())).toEqual(['特定', 'NISA成長'])
    expect(rows.map((r) => r.find('[data-testid="account-pct"]').text())).toEqual(['60.0%', '40.0%'])
    expect(wrapper.find('[data-testid="nisa-pct"]').text()).toBe('40.0%')
  })
})

