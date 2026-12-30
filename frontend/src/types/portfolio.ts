// portfolio-latest / snapshot-* Edge Functions のレスポンス型

export interface SnapshotSummary {
  snapshotDate: string
  totalValuation: string
  cashBalance: string
  totalProfitLoss: string
  totalProfitLossPct: string
  holdingCount: number
}

export interface EnrichedHolding {
  tickerCode: string
  companyName: string | null
  sectorName: string
  totalQuantity: string
  weightedAvgPurchasePrice: string
  currentPrice: string
  dailyChange: string
  dailyChangePct: string
  totalProfitLoss: string
  totalProfitLossPct: string
  totalValuation: string
  memo: string | null
  /** 方針。'cleanup' = 整理対象 */
  status: StockStatus | null
  /** 投資枠。null = 未分類 */
  bucket: InvestmentBucket | null
  /** テーマ名（bucket = 'theme' のときのみ） */
  themeName: string | null
  estimatedAnnualDividend: string | null
  dividendMonths: string | null
  /** 口座ごとの内訳（1口座なら1件） */
  accounts: AccountPart[]
}

// holdings.account 列の値（定義・表示名は lib/account.ts）
export type Account = 'tokutei' | 'ippan' | 'nisa_growth' | 'nisa_tsumitate'

export interface AccountPart {
  /** null = 口座不明（口座区分を保存する前に取り込んだスナップショット） */
  account: Account | null
  quantity: string
  valuation: string
}

// stock_notes テーブルの status / bucket 列の値（定義・表示名は lib/stockNotes.ts）
export type StockStatus = 'cleanup'
export type InvestmentBucket = 'value' | 'theme' | 'yutai'

/** 銘柄ノートの部分更新。指定したキーだけを更新する（null = 解除） */
export interface StockNotePatch {
  memo?: string | null
  status?: StockStatus | null
  bucket?: InvestmentBucket | null
  themeName?: string | null
}

export interface SectorAllocation {
  sector33Name: string
  totalValuation: string
  allocationPct: string
  holdingCount: number
  totalProfitLoss: string
  totalProfitLossPct: string
}

export interface TickerSummary {
  tickerCode: string
  companyName: string | null
  totalQuantity: string
}

export interface ChangedTickerSummary {
  tickerCode: string
  companyName: string | null
  fromQuantity: string
  toQuantity: string
  quantityDiff: number
}

export interface SnapshotDiff {
  addedTickers: TickerSummary[]
  removedTickers: TickerSummary[]
  changedTickers: ChangedTickerSummary[]
}

export interface SnapshotListItem {
  snapshotDate: string
  totalValuation: string
  cashBalance: string
  totalProfitLoss: string
  totalProfitLossPct: string
  holdingCount: number
}

export interface PortfolioResponse {
  snapshot: SnapshotSummary
  holdings: EnrichedHolding[]
  sectors: SectorAllocation[]
}
