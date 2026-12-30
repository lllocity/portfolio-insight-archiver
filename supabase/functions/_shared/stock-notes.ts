// 銘柄ごとの方針（整理対象）・投資枠の定義。stock_notes テーブルの status / bucket / theme_name 列に対応。
// ※ 値と表示名は frontend/src/lib/stockNotes.ts と同一定義。
// 　値を増やすときは両方を揃え、stock_notes の CHECK 制約も新規マイグレーションで作り直すこと（009 参照）。
export type StockStatus = 'cleanup'
export type InvestmentBucket = 'value' | 'theme' | 'yutai'

export const BUCKETS: readonly InvestmentBucket[] = ['value', 'theme', 'yutai']

export const BUCKET_LABELS: Record<InvestmentBucket, string> = {
  value: 'バリュー',
  theme: 'テーマ',
  yutai: '優待・応援',
}

export const UNCLASSIFIED_LABEL = '未分類'

/** 「テーマ（半導体）」のような表示用ラベル。未分類は null */
export function formatBucket(bucket: InvestmentBucket | null, themeName: string | null): string | null {
  if (!bucket) return null
  const label = BUCKET_LABELS[bucket]
  return bucket === 'theme' && themeName ? `${label}（${themeName}）` : label
}

export interface StockNoteRow {
  ticker_code: string
  content: string | null
  status: StockStatus | null
  status_set_at: string | null
  bucket: InvestmentBucket | null
  theme_name: string | null
}

export const STOCK_NOTE_COLUMNS = 'ticker_code, content, status, status_set_at, bucket, theme_name'
