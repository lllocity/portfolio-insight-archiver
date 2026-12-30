import { supabase } from '@/lib/supabase'
import type { StockNotePatch } from '@/types/portfolio'

// stock_notes: ユーザー×銘柄ごとのメモ・方針（整理対象）・投資枠を1行で持つ。
// メモ・status・bucket のいずれもない行は持たない（DB の CHECK 制約 stock_notes_not_empty）。
//
// 更新の流れ:
//   - 値を1つでも設定する更新 → upsert（行がなければ作る。送った列だけが更新される）
//   - 解除だけの更新 → この解除で空になる行を先に削除し、残った行を update（行は作らない）

// いずれかに値があれば行を持つ列（CHECK 制約 stock_notes_not_empty）
const NOT_EMPTY_COLUMNS = ['content', 'status', 'bucket'] as const

type Row = {
  content?: string | null
  status?: string | null
  status_set_at?: string | null
  bucket?: string | null
  theme_name?: string | null
}

/** 空白のみの文字列は「なし（null）」として扱う */
function normalizeText(v: string | null | undefined): string | null | undefined {
  if (v === undefined) return undefined
  const t = v?.trim() ?? ''
  return t === '' ? null : t
}

export function toRow(patch: StockNotePatch, now: string): Row {
  const row: Row = {}
  const memo = normalizeText(patch.memo)
  if (memo !== undefined) row.content = memo
  if (patch.status !== undefined) {
    row.status = patch.status
    row.status_set_at = patch.status ? now : null
  }
  if (patch.bucket !== undefined) {
    row.bucket = patch.bucket
    // テーマ名はテーマ枠のときだけ持てる（CHECK 制約）。他の枠に変えたら消す
    if (patch.bucket !== 'theme') row.theme_name = null
  }
  const themeName = normalizeText(patch.themeName)
  if (themeName !== undefined && row.theme_name === undefined) {
    row.theme_name = themeName
    // テーマ名を設定するときは bucket = 'theme' も必ず送る。
    // upsert（INSERT ... ON CONFLICT DO UPDATE）は既存行を更新する場合でも、挿入候補の行に対して
    // CHECK 制約を先に評価する。テーマ名だけの挿入候補は bucket が NULL になり
    // stock_notes_theme_name_check に違反するため、既存行の更新でも失敗する。
    if (themeName !== null) row.bucket = 'theme'
  }
  return row
}

export async function updateStockNote(tickerCode: string, patch: StockNotePatch): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')

  const now = new Date().toISOString()
  const row = toRow(patch, now)
  if (Object.keys(row).length === 0) return

  const setsAnyValue = [row.content, row.status, row.bucket, row.theme_name].some((v) => v != null)

  if (setsAnyValue) {
    const { error } = await supabase.from('stock_notes').upsert(
      { user_id: user.id, ticker_code: tickerCode, ...row, updated_at: now },
      { onConflict: 'user_id,ticker_code' },
    )
    if (error) throw new Error('保存に失敗しました')
    return
  }

  // 解除だけの更新。この解除で空になる行は UPDATE すると stock_notes_not_empty に違反するため、
  // 先に「解除する列以外がすべて NULL の行」を削除し、残った行（他に値がある行）だけを UPDATE する。
  // どちらも条件付きの1文なので、画面側で現在値を読んで判断する必要はない。
  let deleteQuery = supabase
    .from('stock_notes')
    .delete()
    .eq('user_id', user.id)
    .eq('ticker_code', tickerCode)
  for (const col of NOT_EMPTY_COLUMNS) {
    if (!(col in row)) deleteQuery = deleteQuery.is(col, null)
  }
  const { error: deleteError } = await deleteQuery
  if (deleteError) throw new Error('保存に失敗しました')

  const { error: updateError } = await supabase
    .from('stock_notes')
    .update({ ...row, updated_at: now })
    .eq('user_id', user.id)
    .eq('ticker_code', tickerCode)
  if (updateError) throw new Error('保存に失敗しました')
}
