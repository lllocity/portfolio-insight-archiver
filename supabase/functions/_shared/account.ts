// 口座区分。holdings.account 列に対応（010 参照）。
// ※ 値と表示名は frontend/src/lib/account.ts と同一定義。
// 　値を増やすときは両方を揃え、holdings の CHECK 制約も新規マイグレーションで作り直すこと。
export type Account = 'tokutei' | 'ippan' | 'nisa_growth' | 'nisa_tsumitate'

/** 表示順 */
export const ACCOUNTS: readonly Account[] = ['tokutei', 'ippan', 'nisa_growth', 'nisa_tsumitate']

export const ACCOUNT_LABELS: Record<Account, string> = {
  tokutei: '特定',
  ippan: '一般',
  nisa_growth: 'NISA成長',
  nisa_tsumitate: 'NISAつみたて',
}

export const UNKNOWN_ACCOUNT_LABEL = '口座不明'

export function isNisa(account: Account | null): boolean {
  return account === 'nisa_growth' || account === 'nisa_tsumitate'
}

/**
 * SBI 保有証券 CSV のセクション見出しから口座を判定する。
 *   例: 「株式（現物/特定預り）」「株式（現物/NISA預り（成長投資枠））」
 *       「投資信託（金額/特定預り）」「投資信託（金額/NISA預り（つみたて投資枠））」
 * 判定できない見出しは null（呼び出し側で取り込みエラーにする。黙って特定扱いにしない）。
 */
export function accountFromSectionTitle(title: string): Account | null {
  if (title.includes('NISA')) {
    if (title.includes('成長投資枠')) return 'nisa_growth'
    if (title.includes('つみたて投資枠')) return 'nisa_tsumitate'
    return null
  }
  if (title.includes('特定')) return 'tokutei'
  if (title.includes('一般')) return 'ippan'
  return null
}

/** 口座ごとの内訳（holdings-aggregate.ts の AccountPart と同じ形） */
export interface AccountPartLike {
  account: Account | null
  quantity: number
  profitLoss: number
}

const JPY = new Intl.NumberFormat('ja-JP')

function label(account: Account | null): string {
  return account ? ACCOUNT_LABELS[account] : UNKNOWN_ACCOUNT_LABEL
}

/**
 * AIプロンプト用の口座表記。
 *   1口座: 「特定」
 *   複数口座: 「特定 2,724,219 / NISAつみたて 224,089」（口座ごとの数量。表示順は ACCOUNTS）
 *   withProfitLoss: 複数口座のとき口座ごとの損益も付ける（課税口座か否かで損益通算の可否が変わるため）
 */
export function formatAccounts(parts: readonly AccountPartLike[], opts: { withProfitLoss?: boolean } = {}): string {
  if (parts.length === 0) return '-'
  if (parts.length === 1) return label(parts[0].account)
  const order = (a: Account | null) => (a ? ACCOUNTS.indexOf(a) : ACCOUNTS.length)
  return [...parts]
    .sort((x, y) => order(x.account) - order(y.account))
    .map((p) => {
      const pl = opts.withProfitLoss
        ? `（損益 ${p.profitLoss >= 0 ? '+' : '-'}¥${JPY.format(Math.round(Math.abs(p.profitLoss)))}）`
        : ''
      return `${label(p.account)} ${JPY.format(p.quantity)}${pl}`
    })
    .join(' / ')
}
