// holdings（銘柄×口座の行）→ 銘柄ごとの合算（純関数・テスト可能）
// holdings は CSV と同じ「銘柄×口座」の粒度で保存しており（010 参照）、銘柄単位で扱う処理は
// 必ずこの関数を通してから使う（行のまま銘柄コードで Map 化すると口座分が上書き・二重計上される）。
// 計算方法は取り込み時の合算（csv-parser.ts の aggregateTicker）と同じ。
import type { Account } from './account.ts'

/** holdings の行（PostgREST は NUMERIC を文字列で返すことがあるため number | string で受ける） */
export interface HoldingDbRow {
  ticker_code: string
  account?: Account | null
  total_quantity?: number | string
  weighted_avg_purchase_price?: number | string
  current_price?: number | string
  daily_change?: number | string
  daily_change_pct?: number | string
  total_profit_loss?: number | string
  total_profit_loss_pct?: number | string
  total_valuation?: number | string
}

export interface AccountPart {
  /** null = 口座不明（010 より前のスナップショット） */
  account: Account | null
  quantity: number
  valuation: number
  profitLoss: number
}

export interface AggregatedHolding {
  ticker_code: string
  total_quantity: number
  weighted_avg_purchase_price: number
  current_price: number
  daily_change: number
  daily_change_pct: number
  total_profit_loss: number
  total_profit_loss_pct: number
  total_valuation: number
  /** 口座ごとの内訳（行の出現順） */
  accounts: AccountPart[]
}

function n(v: number | string | undefined): number {
  if (v == null) return 0
  const x = typeof v === 'number' ? v : parseFloat(v)
  return Number.isFinite(x) ? x : 0
}

/** 銘柄ごとに合算する。返り値の順序は各銘柄が最初に現れた順 */
export function aggregateHoldings(rows: readonly HoldingDbRow[]): AggregatedHolding[] {
  const groups = new Map<string, HoldingDbRow[]>()
  for (const r of rows) {
    const g = groups.get(r.ticker_code) ?? []
    g.push(r)
    groups.set(r.ticker_code, g)
  }

  return Array.from(groups.entries()).map(([tickerCode, g]) => {
    const first = g[0]
    const accounts: AccountPart[] = g.map((r) => ({
      account: r.account ?? null,
      quantity: n(r.total_quantity),
      valuation: n(r.total_valuation),
      profitLoss: n(r.total_profit_loss),
    }))

    // 1口座のみ（口座不明の過去データを含む）は保存値をそのまま使う（再計算による丸め差を出さない）
    if (g.length === 1) {
      return {
        ticker_code: tickerCode,
        total_quantity: n(first.total_quantity),
        weighted_avg_purchase_price: n(first.weighted_avg_purchase_price),
        current_price: n(first.current_price),
        daily_change: n(first.daily_change),
        daily_change_pct: n(first.daily_change_pct),
        total_profit_loss: n(first.total_profit_loss),
        total_profit_loss_pct: n(first.total_profit_loss_pct),
        total_valuation: n(first.total_valuation),
        accounts,
      }
    }

    let quantity = 0
    let cost = 0
    let valuation = 0
    let profitLoss = 0
    for (const r of g) {
      const q = n(r.total_quantity)
      quantity += q
      cost += q * n(r.weighted_avg_purchase_price)
      valuation += n(r.total_valuation)
      profitLoss += n(r.total_profit_loss)
    }
    const costBasis = valuation - profitLoss
    return {
      ticker_code: tickerCode,
      total_quantity: parseFloat(quantity.toFixed(4)),
      weighted_avg_purchase_price: quantity === 0 ? 0 : parseFloat((cost / quantity).toFixed(4)),
      // 現在値・前日比は銘柄で共通（口座によらない）
      current_price: n(first.current_price),
      daily_change: n(first.daily_change),
      daily_change_pct: n(first.daily_change_pct),
      total_profit_loss: profitLoss,
      total_profit_loss_pct: costBasis === 0 ? 0 : parseFloat((profitLoss / costBasis * 100).toFixed(2)),
      total_valuation: valuation,
      accounts,
    }
  })
}
