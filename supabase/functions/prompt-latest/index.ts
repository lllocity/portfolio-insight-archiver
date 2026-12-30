// deno-lint-ignore-file no-explicit-any
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { handleCors, jsonResponse } from '../_shared/cors.ts'
import { aggregateHoldings } from '../_shared/holdings-aggregate.ts'
import { formatAccounts } from '../_shared/account.ts'
import { isStockCode } from '../_shared/asset-type.ts'
import {
  BUCKETS,
  BUCKET_LABELS,
  UNCLASSIFIED_LABEL,
  STOCK_NOTE_COLUMNS,
  formatBucket,
  type InvestmentBucket,
  type StockNoteRow,
} from '../_shared/stock-notes.ts'

const JPY = new Intl.NumberFormat('ja-JP')

function fmtPl(val: number): string {
  return (val >= 0 ? '+¥' : '-¥') + JPY.format(Math.abs(val))
}
function fmtPct(val: number): string {
  return (val >= 0 ? '+' : '') + val.toFixed(2) + '%'
}

Deno.serve(async (req) => {
  const corsRes = handleCors(req)
  if (corsRes) return corsRes

  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return jsonResponse({ error: 'Unauthorized' }, 401)

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authHeader } } },
  )

  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return jsonResponse({ error: 'Unauthorized' }, 401)

  try {
    // Latest + previous snapshots
    const { data: snapshots } = await supabase
      .from('snapshots')
      .select('*')
      .eq('user_id', user.id)
      .order('snapshot_date', { ascending: false })
      .limit(2)

    if (!snapshots || snapshots.length === 0) {
      return new Response(null, { status: 204, headers: { 'Access-Control-Allow-Origin': '*' } })
    }

    const latest = (snapshots as any[])[0]
    const previous = (snapshots as any[])[1] ?? null

    const { data: holdingRows, error: holdingsError } = await supabase
      .from('holdings')
      .select('*')
      .eq('snapshot_id', latest.id)
    if (holdingsError) throw holdingsError
    // 銘柄×口座の行を銘柄ごとに合算（010）
    const holdings = aggregateHoldings((holdingRows as any[]) ?? [])

    const tickerCodes = holdings.map((h) => h.ticker_code)

    const [{ data: metaList }, { data: noteList, error: noteError }, { data: prevHoldings }] = await Promise.all([
      supabase.from('stock_meta_cache').select('*').in('ticker_code', tickerCodes),
      supabase.from('stock_notes').select(STOCK_NOTE_COLUMNS).eq('user_id', user.id).in('ticker_code', tickerCodes),
      previous
        ? supabase.from('holdings').select('*').eq('snapshot_id', previous.id)
        : Promise.resolve({ data: [] }),
    ])

    const metaMap = Object.fromEntries(((metaList as any[]) ?? []).map((m) => [m.ticker_code, m]))
    // 整理対象・投資枠を欠いたまま「なし」としてプロンプトを作ると誤った分析依頼になるため、エラーにする
    if (noteError) throw new Error(`stock_notes: ${noteError.message}`)
    const noteMap = new Map(((noteList as StockNoteRow[] | null) ?? []).map((n) => [n.ticker_code, n]))
    const prevMap = Object.fromEntries(aggregateHoldings((prevHoldings as any[]) ?? []).map((h) => [h.ticker_code, h]))

    const cashBalance = latest.cash_balance ?? 0

    // Sector aggregation
    const sectorMap = new Map<string, number>()
    let totalValuation = 0
    let totalDividend = 0
    let fundValuation = 0

    const enriched = holdings.map((h) => {
      const meta = metaMap[h.ticker_code]
      const isStock = isStockCode(h.ticker_code)
      const sectorName = meta?.sector33_name ?? (isStock ? '不明' : '投資信託')
      const val = h.total_valuation
      sectorMap.set(sectorName, (sectorMap.get(sectorName) ?? 0) + val)
      totalValuation += val
      if (!isStock) fundValuation += val
      const annualDiv = meta?.annual_dividend_per_share != null
        ? parseFloat(meta.annual_dividend_per_share) * h.total_quantity
        : 0
      if (annualDiv > 0) totalDividend += annualDiv
      const note = noteMap.get(h.ticker_code) ?? null
      return { h, meta, sectorName, annualDiv, val, note }
    })

    const totalAssets = totalValuation + cashBalance

    const cleanupEntries = enriched.filter(({ note }) => note?.status === 'cleanup')
    const hasBucket = enriched.some(({ note }) => note?.bucket != null)

    // Build prompt（見出し番号は出力するセクションだけで連番にする）
    let sectionNo = 0
    const heading = (title: string) => `## ${++sectionNo}. ${title}\n\n`
    let sb = '# ポートフォリオ分析依頼\n\n'

    // 概要
    sb += heading('ポートフォリオ概要')
    sb += '| 項目 | 値 |\n|---|---|\n'
    sb += `| スナップショット日 | ${latest.snapshot_date} |\n`
    sb += `| 株式評価額 | ¥${JPY.format(latest.total_valuation)} |\n`
    if (cashBalance > 0) {
      sb += `| 待機資金（現金） | ¥${JPY.format(cashBalance)} |\n`
      sb += `| 総資産 | ¥${JPY.format(latest.total_valuation + cashBalance)} |\n`
    }
    sb += `| 総損益 | ${fmtPl(latest.total_profit_loss)}（${fmtPct(parseFloat(latest.total_profit_loss_pct))}） |\n`
    if (previous) {
      sb += `| 前回スナップショット | ${previous.snapshot_date}（総損益 ${fmtPl(previous.total_profit_loss)}／${fmtPct(parseFloat(previous.total_profit_loss_pct))}） |\n`
    }
    sb += `| 保有銘柄数 | ${latest.holding_count}銘柄 |\n`
    sb += `| セクター数 | ${sectorMap.size}業種 |\n`
    // 分母 = 総資産 − 投資信託評価額（投信は配当データを持たず分子に入らないため分母からも除く）
    const yieldBase = totalAssets - fundValuation
    if (totalDividend > 0) {
      sb += `| 年間配当合計（予想） | ¥${JPY.format(Math.round(totalDividend))} |\n`
      if (yieldBase > 0) {
        sb += `| 配当利回り（予想・投信除く） | ${(totalDividend / yieldBase * 100).toFixed(2)}% |\n`
      }
    }
    sb += '\n'

    // 保有銘柄
    sb += heading('保有銘柄・指標データ')
    sb += '口座: 特定・一般は課税口座（売却損益は損益通算の対象）、NISA は非課税。複数口座で保有する銘柄は口座ごとの数量を併記。\n\n'
    sb += '| 銘柄コード | 企業名 | セクター | 投資枠 | 整理対象 | 口座 | 数量 | 評価額(円) | 損益率(%) | 前回損益率(%) | 年間配当額(円) | 支払い月 |\n'
    sb += '|---|---|---|---|---|---|---|---|---|---|---|---|\n'
    for (const { h, meta, sectorName, annualDiv, note } of enriched) {
      sb += `| ${h.ticker_code} | ${meta?.company_name ?? '-'} | ${sectorName} | `
      sb += `${formatBucket(note?.bucket ?? null, note?.theme_name ?? null) ?? UNCLASSIFIED_LABEL} | `
      sb += `${note?.status === 'cleanup' ? '○' : '-'} | `
      sb += `${formatAccounts(h.accounts)} | `
      sb += `${h.total_quantity} | ${JPY.format(h.total_valuation)} | `
      sb += `${h.total_profit_loss_pct} | `
      sb += `${prevMap[h.ticker_code]?.total_profit_loss_pct ?? '新規'} | `
      sb += `${annualDiv > 0 ? JPY.format(Math.round(annualDiv)) : '-'} | `
      sb += `${meta?.dividend_months ?? '-'} |\n`
    }
    sb += '\n'

    // セクター
    sb += heading('セクター別構成比')
    sb += '| セクター | 構成比(%) | 評価額(円) |\n|---|---|---|\n'
    const sortedSectors = Array.from(sectorMap.entries()).sort((a, b) => b[1] - a[1])
    for (const [name, val] of sortedSectors) {
      const pct = totalAssets > 0 ? (val / totalAssets * 100).toFixed(2) : '0'
      sb += `| ${name} | ${pct} | ${JPY.format(Math.round(val))} |\n`
    }
    if (cashBalance > 0) {
      const cashPct = totalAssets > 0 ? (cashBalance / totalAssets * 100).toFixed(2) : '0'
      sb += `| 現金 | ${cashPct} | ${JPY.format(cashBalance)} |\n`
    }
    sb += '\n'

    // 投資枠別構成比（分母は保有評価額。現金はどの枠にも属さないため除く）
    if (hasBucket) {
      const cleanupTotal = cleanupEntries.reduce((s, e) => s + e.val, 0)
      const afterTotal = totalValuation - cleanupTotal
      const byBucket = new Map<InvestmentBucket | null, { val: number; count: number; cleanup: number }>()
      for (const { note, val } of enriched) {
        const key = note?.bucket ?? null
        const r = byBucket.get(key) ?? { val: 0, count: 0, cleanup: 0 }
        r.val += val
        r.count += 1
        if (note?.status === 'cleanup') r.cleanup += val
        byBucket.set(key, r)
      }
      const keys: (InvestmentBucket | null)[] = [...BUCKETS, ...(byBucket.has(null) ? [null] : [])]
      sb += heading('投資枠別構成比')
      sb += '構成比は保有評価額（現金除く）に対する比率。整理後構成比は整理対象をすべて売却した場合の比率（売却資金は除く）。\n\n'
      sb += '| 投資枠 | 構成比(%) | 評価額(円) | 銘柄数 | うち整理対象(円) | 整理後構成比(%) |\n|---|---|---|---|---|---|\n'
      for (const key of keys) {
        const r = byBucket.get(key) ?? { val: 0, count: 0, cleanup: 0 }
        const pct = totalValuation > 0 ? (r.val / totalValuation * 100).toFixed(2) : '0'
        const afterPct = afterTotal > 0 ? ((r.val - r.cleanup) / afterTotal * 100).toFixed(2) : '0'
        sb += `| ${key ? BUCKET_LABELS[key] : UNCLASSIFIED_LABEL} | ${pct} | ${JPY.format(Math.round(r.val))} | ${r.count} | `
        sb += `${r.cleanup > 0 ? JPY.format(Math.round(r.cleanup)) : '-'} | ${afterPct} |\n`
      }
      sb += '\n'
    }

    // 整理対象
    if (cleanupEntries.length > 0) {
      let plSum = 0
      let valSum = 0
      let divSum = 0
      sb += heading('整理対象銘柄（整理する方針を決定済み）')
      sb += '| 銘柄コード | 企業名 | 投資枠 | 口座 | 評価額(円) | 損益(円) | 損益率(%) | 年間配当額(円) | 整理対象にした日 |\n'
      sb += '|---|---|---|---|---|---|---|---|---|\n'
      for (const { h, meta, annualDiv, val, note } of cleanupEntries) {
        const pl = h.total_profit_loss
        plSum += pl
        valSum += val
        divSum += annualDiv
        sb += `| ${h.ticker_code} | ${meta?.company_name ?? '-'} | `
        sb += `${formatBucket(note?.bucket ?? null, note?.theme_name ?? null) ?? UNCLASSIFIED_LABEL} | `
        sb += `${formatAccounts(h.accounts, { withProfitLoss: true })} | `
        sb += `${JPY.format(Math.round(val))} | ${fmtPl(Math.round(pl))} | ${h.total_profit_loss_pct} | `
        sb += `${annualDiv > 0 ? JPY.format(Math.round(annualDiv)) : '-'} | ${note?.status_set_at?.slice(0, 10) ?? '-'} |\n`
      }
      const valPct = totalValuation > 0 ? (valSum / totalValuation * 100).toFixed(2) : '0'
      sb += `\n合計: ${cleanupEntries.length}銘柄・評価額 ¥${JPY.format(Math.round(valSum))}（保有評価額の${valPct}%）・`
      sb += `含み損益 ${fmtPl(Math.round(plSum))}・整理で失う年間配当（予想） ¥${JPY.format(Math.round(divSum))}\n\n`
    }

    // 前回からの変化
    sb += heading('前回からの変化')
    if (!previous) {
      sb += '（初回スナップショットのため差分なし）\n\n'
    } else {
      const currentCodes = new Set(holdings.map((h) => h.ticker_code))
      const prevCodes = new Set(Object.keys(prevMap))
      const added = [...currentCodes].filter((c) => !prevCodes.has(c))
      const removed = [...prevCodes].filter((c) => !currentCodes.has(c))
      sb += '| 変化の種類 | 銘柄コード | 企業名 | 変化内容 |\n|---|---|---|---|\n'
      for (const c of added) {
        sb += `| 追加 | ${c} | ${metaMap[c]?.company_name ?? '-'} | 新規購入 |\n`
      }
      for (const c of removed) {
        sb += `| 除去 | ${c} | ${metaMap[c]?.company_name ?? '-'} | 売却・整理 |\n`
      }
      if (added.length === 0 && removed.length === 0) sb += '（銘柄の追加・除去なし）\n'
      sb += '\n'
    }

    // メモ（自由記述のみ。整理対象・投資枠は上の表に構造化済み）
    const memoEntries = enriched.filter(({ note }) => note?.content)
    if (memoEntries.length > 0) {
      sb += heading('銘柄別メモ（保有方針・アドバイス履歴）')
      sb += '| 銘柄コード | 企業名 | メモ |\n|---|---|---|\n'
      for (const { h, meta, note } of memoEntries) {
        sb += `| ${h.ticker_code} | ${meta?.company_name ?? '-'} | ${note!.content} |\n`
      }
      sb += '\n'
    }

    // 投資方針
    sb += heading('投資方針（変更がある場合のみ記入）')
    sb += '（変更なし）\n\n'

    // 分析依頼
    sb += heading('分析依頼') + '以下の観点から分析・アドバイスをお願いします:\n\n'
    sb += '- [ ] 現在のポートフォリオの総合評価\n'
    sb += '- [ ] 買い増しを検討すべき銘柄とその理由\n'
    if (cleanupEntries.length > 0) {
      sb += '- [ ] 整理対象銘柄の売却順序・タイミング（損益通算・配当権利日を考慮）と、売却資金の振り向け先\n'
      sb += '- [ ] 整理対象以外で、新たに整理・売却を検討すべき銘柄とその理由\n'
    } else {
      sb += '- [ ] 整理・売却を検討すべき銘柄とその理由\n'
    }
    if (hasBucket) {
      sb += '- [ ] 投資枠（バリュー／テーマ／優待・応援）の配分バランスと、整理後の配分の評価\n'
    }
    sb += '- [ ] セクター偏りへの指摘と改善提案\n'
    sb += '- [ ] 投資方針に合致しているかの評価\n'
    sb += '- [ ] 配当収入の評価（配当利回り水準・全体目標3.0%への到達度）\n'
    sb += '- [ ] 配当の観点から買い増し・整理を検討すべき銘柄\n'
    sb += '- [ ] 押し目買いトリガーの到達・トレーリング整理サインの点灯・テーマ仮説の変化など、次の売買判断に直結する観点\n'
    sb += '- [ ] その他：（自由記入）\n\n'

    // 自由記入
    sb += heading('今回の気になること・質問（任意）') + '（自由記入）\n'

    return jsonResponse({ prompt: sb })
  } catch (e) {
    console.error('prompt-latest error:', e)
    return jsonResponse({ error: String(e) }, 500)
  }
})
