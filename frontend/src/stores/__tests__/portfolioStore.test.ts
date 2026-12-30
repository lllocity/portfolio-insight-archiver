import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import type { EnrichedHolding, PortfolioResponse } from '@/types/portfolio'

const mockUpdateStockNote = vi.fn()
vi.mock('@/api/stockNotesApi', () => ({
  updateStockNote: (...args: unknown[]) => mockUpdateStockNote(...args),
}))
vi.mock('@/api/portfolioApi', () => ({ fetchLatestPortfolio: vi.fn() }))

import { usePortfolioStore } from '../portfolioStore'

function holding(overrides: Partial<EnrichedHolding> = {}): EnrichedHolding {
  return {
    tickerCode: '7203',
    companyName: null,
    sectorName: '輸送用機器',
    totalQuantity: '100',
    weightedAvgPurchasePrice: '0',
    currentPrice: '0',
    dailyChange: '0',
    dailyChangePct: '0',
    totalProfitLoss: '0',
    totalProfitLossPct: '0',
    totalValuation: '100000',
    memo: null,
    status: null,
    bucket: null,
    themeName: null,
    estimatedAnnualDividend: null,
    dividendMonths: null,
    accounts: [{ account: 'tokutei', quantity: '100', valuation: '0' }],
    ...overrides,
  }
}

function setup(h: EnrichedHolding) {
  const store = usePortfolioStore()
  store.data = {
    snapshot: {
      snapshotDate: '2026-12-30', totalValuation: '0', cashBalance: '0',
      totalProfitLoss: '0', totalProfitLossPct: '0', holdingCount: 1,
    },
    holdings: [h],
    sectors: [],
  } satisfies PortfolioResponse
  return store
}

describe('portfolioStore.updateNote', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    mockUpdateStockNote.mockReset()
  })

  it('保存の前に画面の値を更新し、API に patch を渡す', async () => {
    const store = setup(holding())
    let statusDuringSave: unknown
    mockUpdateStockNote.mockImplementation(async () => {
      statusDuringSave = store.data!.holdings[0].status
    })
    await store.updateNote('7203', { status: 'cleanup' })
    expect(statusDuringSave).toBe('cleanup')
    expect(mockUpdateStockNote).toHaveBeenCalledWith('7203', { status: 'cleanup' })
    expect(store.data!.holdings[0].status).toBe('cleanup')
    expect(store.noteError).toBeNull()
  })

  it('保存に失敗したら元の値に戻し、noteError を設定する（error は汚さない）', async () => {
    const store = setup(holding({ bucket: 'theme', themeName: '半導体' }))
    mockUpdateStockNote.mockRejectedValue(new Error('保存に失敗しました'))
    await store.updateNote('7203', { bucket: 'value' })
    expect(store.data!.holdings[0]).toMatchObject({ bucket: 'theme', themeName: '半導体' })
    expect(store.noteError).toBe('7203: 保存に失敗しました')
    expect(store.error).toBeNull()
  })

  it('テーマ以外の枠に変えるとテーマ名も消える', async () => {
    const store = setup(holding({ bucket: 'theme', themeName: '半導体' }))
    await store.updateNote('7203', { bucket: 'yutai' })
    expect(store.data!.holdings[0]).toMatchObject({ bucket: 'yutai', themeName: null })
  })

  it('メモは前後の空白を除き、空なら null', async () => {
    const store = setup(holding({ memo: '旧メモ' }))
    await store.updateNote('7203', { memo: '  ' })
    expect(store.data!.holdings[0].memo).toBeNull()
  })

  it('保有にない銘柄は何もしない', async () => {
    const store = setup(holding())
    await store.updateNote('9999', { status: 'cleanup' })
    expect(mockUpdateStockNote).not.toHaveBeenCalled()
  })
})
