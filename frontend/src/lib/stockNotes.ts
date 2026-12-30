// 銘柄ごとの方針（整理対象）・投資枠の定義と集計（純関数・テスト可能）
// ※ 値と表示名は supabase/functions/_shared/stock-notes.ts と同一定義。
// 　値を増やすときは両方を揃え、stock_notes の CHECK 制約も新規マイグレーションで作り直すこと（009 参照）。
import type { EnrichedHolding, InvestmentBucket } from '@/types/portfolio'

export const BUCKETS: readonly InvestmentBucket[] = ['value', 'theme', 'yutai']

export const BUCKET_LABELS: Record<InvestmentBucket, string> = {
  value: 'バリュー',
  theme: 'テーマ',
  yutai: '優待・応援',
}

export const UNCLASSIFIED_LABEL = '未分類'

export const MEMO_MAX_LENGTH = 100
export const THEME_NAME_MAX_LENGTH = 30

/** 「テーマ（半導体）」のような表示用ラベル。未分類は null */
export function formatBucket(bucket: InvestmentBucket | null, themeName: string | null): string | null {
  if (!bucket) return null
  const label = BUCKET_LABELS[bucket]
  return bucket === 'theme' && themeName ? `${label}（${themeName}）` : label
}

export interface BucketRow {
  /** null = 未分類 */
  bucket: InvestmentBucket | null
  label: string
  valuation: number
  /** 保有評価額合計に対する割合（%）。分母0なら0 */
  pct: number
  count: number
  /** うち整理対象の評価額 */
  cleanupValuation: number
  cleanupCount: number
}

export interface CleanupSummary {
  valuation: number
  pct: number
  count: number
  profitLoss: number
  /** 整理対象を売却すると失う年間配当（予想） */
  annualDividend: number
}

export interface BucketSummary {
  /** 分母：保有評価額の合計（現金除く） */
  totalValuation: number
  /** 投資枠の定義順＋未分類（未分類は該当がある場合のみ） */
  rows: BucketRow[]
  cleanup: CleanupSummary
}

function pctOf(part: number, total: number): number {
  return total > 0 ? (part / total) * 100 : 0
}

function num(v: string | null): number {
  if (v == null) return 0
  const n = parseFloat(v)
  return Number.isFinite(n) ? n : 0
}

export function summarizeBuckets(holdings: readonly EnrichedHolding[]): BucketSummary {
  const totalValuation = holdings.reduce((s, h) => s + num(h.totalValuation), 0)

  const acc = new Map<InvestmentBucket | null, Omit<BucketRow, 'bucket' | 'label' | 'pct'>>()
  const cleanup = { valuation: 0, count: 0, profitLoss: 0, annualDividend: 0 }

  for (const h of holdings) {
    const val = num(h.totalValuation)
    const isCleanup = h.status === 'cleanup'
    const row = acc.get(h.bucket) ?? { valuation: 0, count: 0, cleanupValuation: 0, cleanupCount: 0 }
    row.valuation += val
    row.count += 1
    if (isCleanup) {
      row.cleanupValuation += val
      row.cleanupCount += 1
      cleanup.valuation += val
      cleanup.count += 1
      cleanup.profitLoss += num(h.totalProfitLoss)
      cleanup.annualDividend += num(h.estimatedAnnualDividend)
    }
    acc.set(h.bucket, row)
  }

  const toRow = (bucket: InvestmentBucket | null): BucketRow => {
    const r = acc.get(bucket) ?? { valuation: 0, count: 0, cleanupValuation: 0, cleanupCount: 0 }
    return {
      bucket,
      label: bucket ? BUCKET_LABELS[bucket] : UNCLASSIFIED_LABEL,
      pct: pctOf(r.valuation, totalValuation),
      ...r,
    }
  }

  const rows = BUCKETS.map(toRow)
  if (acc.has(null)) rows.push(toRow(null))

  return {
    totalValuation,
    rows,
    cleanup: { ...cleanup, pct: pctOf(cleanup.valuation, totalValuation) },
  }
}
