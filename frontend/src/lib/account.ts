// 口座区分の定義と集計（純関数・テスト可能）
// ※ 値と表示名は supabase/functions/_shared/account.ts と同一定義。
// 　値を増やすときは両方を揃え、holdings の CHECK 制約も新規マイグレーションで作り直すこと（010 参照）。
import type { Account, AccountPart, EnrichedHolding } from '@/types/portfolio'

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

export function accountLabel(account: Account | null): string {
  return account ? ACCOUNT_LABELS[account] : UNKNOWN_ACCOUNT_LABEL
}

/** 保有一覧のバッジ。全量 NISA → 'all'、一部 NISA → 'partial'、NISA なし → null */
export function nisaStatus(accounts: readonly AccountPart[]): 'all' | 'partial' | null {
  const nisa = accounts.filter((a) => isNisa(a.account)).length
  if (nisa === 0) return null
  return nisa === accounts.length ? 'all' : 'partial'
}

/** 「特定 2,724,219 / NISAつみたて 224,089」のような内訳表記（表示順は ACCOUNTS） */
export function describeAccounts(accounts: readonly AccountPart[]): string {
  const nf = new Intl.NumberFormat('ja-JP')
  const order = (a: Account | null) => (a ? ACCOUNTS.indexOf(a) : ACCOUNTS.length)
  return [...accounts]
    .sort((x, y) => order(x.account) - order(y.account))
    .map((a) => `${accountLabel(a.account)} ${nf.format(parseFloat(a.quantity) || 0)}`)
    .join(' / ')
}

export interface AccountRow {
  /** null = 口座不明 */
  account: Account | null
  label: string
  valuation: number
  /** 保有評価額合計に対する割合（%）。分母0なら0 */
  pct: number
  /** その口座で保有している銘柄数（複数口座で持つ銘柄はそれぞれに数える） */
  count: number
}

export interface AccountSummary {
  totalValuation: number
  /** 該当のある口座のみ（表示順。口座不明は末尾） */
  rows: AccountRow[]
  /** NISA（成長＋つみたて）の合計割合 */
  nisaPct: number
}

export function summarizeAccounts(holdings: readonly EnrichedHolding[]): AccountSummary {
  const acc = new Map<Account | null, { valuation: number; count: number }>()
  let total = 0
  for (const h of holdings) {
    for (const a of h.accounts) {
      const v = parseFloat(a.valuation) || 0
      const r = acc.get(a.account) ?? { valuation: 0, count: 0 }
      r.valuation += v
      r.count += 1
      acc.set(a.account, r)
      total += v
    }
  }
  const pctOf = (v: number) => (total > 0 ? (v / total) * 100 : 0)
  const keys: (Account | null)[] = [...ACCOUNTS.filter((a) => acc.has(a)), ...(acc.has(null) ? [null] : [])]
  const rows = keys.map((account) => {
    const r = acc.get(account)!
    return { account, label: accountLabel(account), valuation: r.valuation, pct: pctOf(r.valuation), count: r.count }
  })
  const nisa = rows.filter((r) => isNisa(r.account)).reduce((s, r) => s + r.valuation, 0)
  return { totalValuation: total, rows, nisaPct: pctOf(nisa) }
}
