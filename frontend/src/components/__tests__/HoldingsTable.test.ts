import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import HoldingsTable from '../HoldingsTable.vue'
import type { EnrichedHolding, SectorAllocation, StockNotePatch } from '@/types/portfolio'

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getUser: vi.fn() },
    from: vi.fn(),
  },
}))

function holding(ticker: string, valuation: string, profitLoss: string, overrides: Partial<EnrichedHolding> = {}): EnrichedHolding {
  return {
    tickerCode: ticker,
    companyName: `${ticker}テスト`,
    sectorName: '電気機器',
    totalQuantity: '100',
    weightedAvgPurchasePrice: '2500',
    currentPrice: '2800',
    dailyChange: '50',
    dailyChangePct: '1.82',
    totalProfitLoss: profitLoss,
    totalProfitLossPct: '10.00',
    totalValuation: valuation,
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

function emitted(wrapper: ReturnType<typeof mount>): [string, StockNotePatch][] {
  return (wrapper.emitted('update-note') ?? []) as [string, StockNotePatch][]
}

const sectors: SectorAllocation[] = []

describe('HoldingsTable', () => {
  it('全銘柄行を表示する', () => {
    const holdings = [
      holding('7203', '280000', '30000'),
      holding('6758', '2700000', '300000')
    ]
    const wrapper = mount(HoldingsTable, { props: { holdings, sectors } })
    expect(wrapper.findAll('[data-testid="holdings-row"]')).toHaveLength(2)
  })

  it('デフォルトは評価額降順でソートされる', () => {
    const holdings = [
      holding('7203', '280000', '30000'),
      holding('6758', '2700000', '300000')
    ]
    const wrapper = mount(HoldingsTable, { props: { holdings, sectors } })
    const rows = wrapper.findAll('[data-testid="holdings-row"]')
    expect(rows[0].text()).toContain('6758')
    expect(rows[1].text()).toContain('7203')
  })

  it('estimatedAnnualDividendがnullの場合は「-」を表示する', () => {
    const wrapper = mount(HoldingsTable, {
      props: { holdings: [holding('7203', '280000', '30000')], sectors }
    })
    expect(wrapper.find('[data-testid="holdings-row"]').text()).toContain('-')
  })

  describe('整理対象・投資枠・メモ', () => {
    it('整理対象のチェックで status を切り替える', async () => {
      const wrapper = mount(HoldingsTable, {
        props: { holdings: [holding('7203', '280000', '0')], sectors },
      })
      const checkbox = wrapper.find('[data-testid="cleanup-checkbox"]')
      await checkbox.setValue(true)
      expect(emitted(wrapper)[0]).toEqual(['7203', { status: 'cleanup' }])
    })

    it('整理対象の銘柄はチェック済みで行を強調する。外すと status: null', async () => {
      const wrapper = mount(HoldingsTable, {
        props: { holdings: [holding('7203', '280000', '0', { status: 'cleanup' })], sectors },
      })
      const checkbox = wrapper.find<HTMLInputElement>('[data-testid="cleanup-checkbox"]')
      expect(checkbox.element.checked).toBe(true)
      expect(wrapper.find('[data-testid="holdings-row"]').classes()).toContain('bg-amber-50')
      await checkbox.setValue(false)
      expect(emitted(wrapper)[0]).toEqual(['7203', { status: null }])
    })

    it('投資枠を選ぶと bucket を送る。未分類は null', async () => {
      const wrapper = mount(HoldingsTable, {
        props: { holdings: [holding('7203', '280000', '0', { bucket: 'value' })], sectors },
      })
      const select = wrapper.find('[data-testid="bucket-select"]')
      await select.setValue('theme')
      await select.setValue('')
      expect(emitted(wrapper)).toEqual([['7203', { bucket: 'theme' }], ['7203', { bucket: null }]])
    })

    it('投資枠バッジは枠ごとに色分けし、未分類は点線枠', () => {
      const wrapper = mount(HoldingsTable, {
        props: {
          holdings: [
            holding('7203', '300000', '0', { bucket: 'value' }),
            holding('6758', '200000', '0', { bucket: 'yutai' }),
            holding('9984', '100000', '0'),
          ],
          sectors,
        },
      })
      const selects = wrapper.findAll('[data-testid="bucket-select"]')
      expect(selects[0].classes()).toContain('bg-blue-50')
      expect(selects[1].classes()).toContain('bg-rose-50')
      expect(selects[2].classes()).toContain('border-dashed')
    })

    it('テーマ名はテーマ枠のときだけ表示・編集できる', async () => {
      const wrapper = mount(HoldingsTable, {
        props: {
          holdings: [
            holding('7203', '280000', '0', { bucket: 'theme', themeName: '半導体' }),
            holding('6758', '100000', '0', { bucket: 'value' }),
          ],
          sectors,
        },
      })
      const names = wrapper.findAll('[data-testid="theme-name"]')
      expect(names).toHaveLength(1)
      await names[0].trigger('click')
      const input = wrapper.find('[data-testid="theme-name-input"]')
      await input.setValue('フィジカルAI')
      await input.trigger('keydown.enter')
      expect(emitted(wrapper)[0]).toEqual(['7203', { themeName: 'フィジカルAI' }])
    })

    it('メモを編集すると memo を送る。変更がなければ送らない', async () => {
      const wrapper = mount(HoldingsTable, {
        props: { holdings: [holding('7203', '280000', '0', { memo: '目標¥6,200' })], sectors },
      })
      await wrapper.find('[data-testid="memo"]').trigger('click')
      await wrapper.find('[data-testid="memo-input"]').trigger('blur')
      expect(emitted(wrapper)).toHaveLength(0)

      await wrapper.find('[data-testid="memo"]').trigger('click')
      const input = wrapper.find('[data-testid="memo-input"]')
      await input.setValue('')
      await input.trigger('blur')
      expect(emitted(wrapper)[0]).toEqual(['7203', { memo: null }])
    })

    it('枠で並べ替えると定義順（バリュー→テーマ→優待・応援→未分類）', async () => {
      const wrapper = mount(HoldingsTable, {
        props: {
          holdings: [
            holding('1111', '900000', '0'),
            holding('2222', '100000', '0', { bucket: 'yutai' }),
            holding('3333', '200000', '0', { bucket: 'value' }),
            holding('4444', '300000', '0', { bucket: 'theme' }),
          ],
          sectors,
        },
      })
      const header = wrapper.findAll('th').find((th) => th.text().startsWith('枠'))!
      await header.trigger('click')
      const codes = wrapper.findAll('[data-testid="holdings-row"]').map((r) => r.find('td').text())
      expect(codes).toEqual(['3333', '4444', '2222', '1111'])
    })
  })

  describe('NISA バッジ', () => {
    it('すべて NISA なら「NISA」、一部なら「一部NISA」、なしならバッジなし（内訳は title に出す）', () => {
      const wrapper = mount(HoldingsTable, {
        props: {
          holdings: [
            holding('1111', '300000', '0', { accounts: [{ account: 'nisa_growth', quantity: '100', valuation: '300000' }] }),
            holding('2222', '200000', '0', {
              accounts: [
                { account: 'tokutei', quantity: '2724219', valuation: '150000' },
                { account: 'nisa_tsumitate', quantity: '224089', valuation: '50000' },
              ],
            }),
            holding('3333', '100000', '0'),
          ],
          sectors,
        },
      })
      const rows = wrapper.findAll('[data-testid="holdings-row"]')
      expect(rows[0].find('[data-testid="nisa-badge"]').text()).toBe('NISA')
      const partial = rows[1].find('[data-testid="nisa-badge"]')
      expect(partial.text()).toBe('一部NISA')
      expect(partial.attributes('title')).toBe('特定 2,724,219 / NISAつみたて 224,089')
      expect(rows[2].find('[data-testid="nisa-badge"]').exists()).toBe(false)
    })
  })
})

