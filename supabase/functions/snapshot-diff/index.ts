// deno-lint-ignore-file no-explicit-any
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { handleCors, jsonResponse } from '../_shared/cors.ts'
import { aggregateHoldings } from '../_shared/holdings-aggregate.ts'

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
    const { from, to } = await req.json()
    if (!from || !to) return jsonResponse({ error: 'from and to parameters required' }, 400)

    const [{ data: fromSnap }, { data: toSnap }] = await Promise.all([
      supabase.from('snapshots').select('id').eq('user_id', user.id).eq('snapshot_date', from).maybeSingle(),
      supabase.from('snapshots').select('id').eq('user_id', user.id).eq('snapshot_date', to).maybeSingle(),
    ])

    if (!fromSnap || !toSnap) return jsonResponse({ error: 'Snapshot not found' }, 404)

    const [{ data: fromHoldings, error: fromError }, { data: toHoldings, error: toError }] = await Promise.all([
      supabase.from('holdings').select('ticker_code, account, total_quantity').eq('snapshot_id', (fromSnap as any).id),
      supabase.from('holdings').select('ticker_code, account, total_quantity').eq('snapshot_id', (toSnap as any).id),
    ])
    if (fromError) throw fromError
    if (toError) throw toError

    // 銘柄×口座の行を銘柄ごとに合算してから比較する（010）。
    // 口座不明の過去データと口座別の新データの比較でも、銘柄の合計数量で比べるため差分は正しい
    const toQuantityMap = (rows: any[] | null) =>
      Object.fromEntries(aggregateHoldings(rows ?? []).map((h) => [h.ticker_code, h.total_quantity]))
    const fromMap = toQuantityMap(fromHoldings as any[])
    const toMap = toQuantityMap(toHoldings as any[])

    const added = Object.keys(toMap).filter((c) => !fromMap[c])
    const removed = Object.keys(fromMap).filter((c) => !toMap[c])
    const changed = Object.keys(toMap).filter(
      (c) => fromMap[c] !== undefined && Number(toMap[c]) !== Number(fromMap[c])
    )
    const allTickers = [...new Set([...added, ...removed, ...changed])]

    const { data: metaList } = await supabase
      .from('stock_meta_cache')
      .select('ticker_code, company_name')
      .in('ticker_code', allTickers)

    const metaMap = Object.fromEntries(((metaList as any[]) ?? []).map((m) => [m.ticker_code, m.company_name]))

    return jsonResponse({
      addedTickers: added.map((c) => ({
        tickerCode: c,
        companyName: metaMap[c] ?? null,
        totalQuantity: String(toMap[c]),
      })),
      removedTickers: removed.map((c) => ({
        tickerCode: c,
        companyName: metaMap[c] ?? null,
        totalQuantity: String(fromMap[c]),
      })),
      changedTickers: changed.map((c) => ({
        tickerCode: c,
        companyName: metaMap[c] ?? null,
        fromQuantity: String(fromMap[c]),
        toQuantity: String(toMap[c]),
        quantityDiff: Number(toMap[c]) - Number(fromMap[c]),
      })),
    })
  } catch (e) {
    console.error('snapshot-diff error:', e)
    return jsonResponse({ error: String(e) }, 500)
  }
})
