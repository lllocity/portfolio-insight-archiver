// 投資枠の表示色（Tailwind クラス）。保有銘柄一覧のバッジと集計カードの棒グラフで共用する。
// ※ Tailwind はソース中の完全なクラス名だけを生成するため、クラス名は文字列を組み立てずに書く。
import type { InvestmentBucket } from '@/types/portfolio'

/** 集計カードの棒グラフ */
export function bucketBarClass(bucket: InvestmentBucket | null): string {
  switch (bucket) {
    case 'value': return 'bg-blue-500'
    case 'theme': return 'bg-violet-500'
    case 'yutai': return 'bg-rose-400'
    default: return 'bg-gray-300'
  }
}

/** 枠バッジの文字色（バッジの▼アイコンにも使う） */
export function bucketTextClass(bucket: InvestmentBucket | null): string {
  switch (bucket) {
    case 'value': return 'text-blue-700'
    case 'theme': return 'text-violet-700'
    case 'yutai': return 'text-rose-700'
    default: return 'text-gray-400'
  }
}

/** 保有銘柄一覧の枠バッジ（未分類は未設定とわかるよう点線枠で控えめに） */
export function bucketBadgeClass(bucket: InvestmentBucket | null): string {
  const text = bucketTextClass(bucket)
  switch (bucket) {
    case 'value': return `border-blue-200 bg-blue-50 ${text}`
    case 'theme': return `border-violet-200 bg-violet-50 ${text}`
    case 'yutai': return `border-rose-200 bg-rose-50 ${text}`
    default: return `border-dashed border-gray-300 bg-white ${text}`
  }
}
