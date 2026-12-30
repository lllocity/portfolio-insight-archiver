import { describe, it, expect } from 'vitest'
import { parseCsv } from '../../../supabase/functions/_shared/csv-parser.ts'
import { accountFromSectionTitle, formatAccounts } from '../../../supabase/functions/_shared/account.ts'

// SBI 保有証券 CSV と同じ構造（架空データ）。
// 口座ごとのセクション、各セクション末尾の合計ブロック、同じ投信を特定とつみたて投資枠の両方で保有、
// 同じ口座内に同じ銘柄が2行（買付日別）を含む。
const STOCK_HEADER = '"銘柄（コード）","買付日","数量","取得単価","現在値","前日比","前日比（％）","損益","損益（％）","評価額",'
const FUND_HEADER = '"ファンド名","買付日","数量","取得単価","現在値","前日比","前日比（％）","損益","損益（％）","評価額",'
const CSV = [
  '"ポートフォリオ一覧"',
  '"総件数：5件"',
  '',
  '"株式（現物/特定預り）"',
  STOCK_HEADER,
  '"1111 テスト電機","----/--/--","100","1,000","1,200","+10","+0.84","+20,000","+20.00","120,000",',
  '"2222 テスト銀行","2026/01/05","100","500","400","-5","-1.23","-10,000","-20.00","40,000",',
  '"2222 テスト銀行","2026/02/05","100","300","400","-5","-1.23","+10,000","+33.33","40,000",',
  '"株式(現物/特定預り)合計",""',
  '"評価額","含み損益","",',
  '"200,000","+20,000","",',
  '"株式（現物/NISA預り（成長投資枠））"',
  STOCK_HEADER,
  '"3333 テスト商事","----/--/--","200","2,000","2,500","+20","+0.81","+100,000","+25.00","500,000",',
  '"株式(現物/NISA預り(成長投資枠))合計",""',
  '"評価額","含み損益","",',
  '"500,000","+100,000","",',
  '"投資信託（金額/特定預り）"',
  FUND_HEADER,
  '"テスト全世界株式","----/--/--","1,000,000","10,000","11,000","+50","+0.46","+100,000","+10.00","1,100,000",',
  '"投資信託(金額/特定預り)合計",""',
  '"評価額","含み損益","",',
  '"1,100,000","+100,000","",',
  '"投資信託（金額/NISA預り（つみたて投資枠））"',
  FUND_HEADER,
  '"テスト全世界株式","----/--/--","100,000","9,000","11,000","+50","+0.46","+20,000","+22.22","110,000",',
  '"投資信託(金額/NISA預り(つみたて投資枠))合計",""',
  '"評価額","含み損益","",',
  '"110,000","+20,000","",',
  '"総合計",""',
  '"評価額","含み損益","",',
  '"1,910,000","+240,000",',
].join('\n')

describe('parseCsv（口座別）', () => {
  const records = parseCsv(CSV)
  const find = (code: string, account: string) => records.find((r) => r.tickerCode === code && r.account === account)

  it('セクション見出しから口座を判定し、銘柄×口座ごとに1レコードにする', () => {
    expect(records.map((r) => [r.tickerCode, r.account])).toEqual([
      ['1111', 'tokutei'],
      ['2222', 'tokutei'],
      ['3333', 'nisa_growth'],
      ['テスト全世界株式', 'tokutei'],
      ['テスト全世界株式', 'nisa_tsumitate'],
    ])
  })

  it('複数口座で保有する銘柄は口座ごとに別レコード（合算しない）', () => {
    expect(find('テスト全世界株式', 'tokutei')).toMatchObject({ totalQuantity: 1000000, totalValuation: 1100000 })
    expect(find('テスト全世界株式', 'nisa_tsumitate')).toMatchObject({ totalQuantity: 100000, totalValuation: 110000 })
  })

  it('同じ口座内の同じ銘柄の複数行は合算する（平均取得単価は数量加重）', () => {
    expect(find('2222', 'tokutei')).toMatchObject({
      totalQuantity: 200, weightedAvgPurchasePrice: 400, totalValuation: 80000, totalProfitLoss: 0,
    })
  })

  it('合計ブロック・総合計は保有データとして読まない（評価額の合計が CSV の総合計と一致）', () => {
    expect(records.reduce((s, r) => s + r.totalValuation, 0)).toBe(1910000)
  })

  it('未対応の口座区分の見出しは取り込みエラーにする', () => {
    const csv = ['"株式（現物/謎預り）"', STOCK_HEADER, '"1111 テスト","----/--/--","1","1","1","0","0","0","0","1",'].join('\n')
    expect(() => parseCsv(csv)).toThrow('未対応の口座区分です: 株式（現物/謎預り）')
  })

  it('口座セクションの見出しがない保有データは取り込みエラーにする', () => {
    const csv = [STOCK_HEADER, '"1111 テスト","----/--/--","1","1","1","0","0","0","0","1",'].join('\n')
    expect(() => parseCsv(csv)).toThrow('口座セクションの見出しより前に保有データがあります（1111）')
  })
})

describe('accountFromSectionTitle', () => {
  it('SBI のセクション見出しを口座に変換する（全角・半角括弧の両方）', () => {
    expect(accountFromSectionTitle('株式（現物/特定預り）')).toBe('tokutei')
    expect(accountFromSectionTitle('株式（現物/一般預り）')).toBe('ippan')
    expect(accountFromSectionTitle('株式（現物/NISA預り（成長投資枠））')).toBe('nisa_growth')
    expect(accountFromSectionTitle('投資信託（金額/NISA預り（つみたて投資枠））')).toBe('nisa_tsumitate')
    expect(accountFromSectionTitle('投資信託(金額/NISA預り(つみたて投資枠))')).toBe('nisa_tsumitate')
  })

  it('枠が判別できない NISA や未知の区分は null', () => {
    expect(accountFromSectionTitle('株式（現物/NISA預り）')).toBeNull()
    expect(accountFromSectionTitle('株式（信用）')).toBeNull()
  })
})

describe('formatAccounts（AIプロンプト用）', () => {
  it('1口座は口座名のみ', () => {
    expect(formatAccounts([{ account: 'nisa_growth', quantity: 100, profitLoss: 0 }])).toBe('NISA成長')
    expect(formatAccounts([{ account: null, quantity: 100, profitLoss: 0 }])).toBe('口座不明')
  })

  it('複数口座は表示順に口座ごとの数量を併記し、指定時は損益も付ける', () => {
    const parts = [
      { account: 'nisa_tsumitate' as const, quantity: 224089, profitLoss: 50000 },
      { account: 'tokutei' as const, quantity: 2724219, profitLoss: -1234.5 },
    ]
    expect(formatAccounts(parts)).toBe('特定 2,724,219 / NISAつみたて 224,089')
    expect(formatAccounts(parts, { withProfitLoss: true }))
      .toBe('特定 2,724,219（損益 -¥1,235） / NISAつみたて 224,089（損益 +¥50,000）')
  })
})
