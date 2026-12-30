// deno-lint-ignore-file no-explicit-any
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { handleCors, jsonResponse } from '../_shared/cors.ts'
import { parseCsv } from '../_shared/csv-parser.ts'
import { toHoldingRow } from '../_shared/holdings-row.ts'
import { fetchAndCacheJQuantsMetadata } from '../_shared/jquants.ts'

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
    const formData = await req.formData()
    const files = formData.getAll('file') as File[]
    const snapshotDateStr = formData.get('snapshotDate') as string | null

    if (files.length === 0) return jsonResponse({ error: 'No file provided' }, 400)

    const textParts = await Promise.all(
      files.map(async (f) => {
        const buf = await f.arrayBuffer()
        return new TextDecoder('shift-jis').decode(buf)
      }),
    )
    const records = parseCsv(textParts.join('\n'))

    const cashBalanceStr = formData.get('cashBalance') as string | null
    const cashBalance = cashBalanceStr ? Math.round(parseFloat(cashBalanceStr)) : 0

    const snapshotDate = snapshotDateStr ??
      new Date().toLocaleString('sv', { timeZone: 'Asia/Tokyo' }).slice(0, 10)

    // records は「銘柄×口座」。銘柄数は口座をまたいで1銘柄と数える
    const tickerCodes = [...new Set(records.map((r) => r.tickerCode))]

    const totalValuation = records.reduce((s, r) => s + r.totalValuation, 0)
    const totalProfitLoss = records.reduce((s, r) => s + r.totalProfitLoss, 0)
    const totalCost = totalValuation - totalProfitLoss
    const totalProfitLossPct = totalCost !== 0
      ? parseFloat((totalProfitLoss / totalCost * 100).toFixed(4))
      : 0

    const { data: snapshot, error: snapError } = await supabase
      .from('snapshots')
      .upsert(
        {
          user_id: user.id,
          snapshot_date: snapshotDate,
          total_valuation: Math.round(totalValuation),
          total_profit_loss: Math.round(totalProfitLoss),
          total_profit_loss_pct: totalProfitLossPct,
          holding_count: tickerCodes.length,
          cash_balance: cashBalance,
        },
        { onConflict: 'user_id,snapshot_date' },
      )
      .select()
      .single()

    if (snapError) throw snapError

    await supabase.from('holdings').delete().eq('snapshot_id', (snapshot as any).id)

    const { error: holdingsError } = await supabase.from('holdings').insert(
      records.map((r) => toHoldingRow(r, user.id, (snapshot as any).id)),
    )
    if (holdingsError) throw holdingsError

    await supabase.from('settings').upsert(
      { user_id: user.id, key: 'cash_balance', value: String(cashBalance) },
      { onConflict: 'user_id,key' },
    )

    await fetchAndCacheJQuantsMetadata(tickerCodes, supabase).catch((e) =>
      console.warn('J-Quants fetch failed:', e)
    )

    return jsonResponse({
      success: true,
      snapshotDate,
      importedCount: tickerCodes.length,
      warnings: null,
    })
  } catch (e) {
    console.error('csv-import error:', e)
    return jsonResponse({ error: String(e) }, 500)
  }
})
