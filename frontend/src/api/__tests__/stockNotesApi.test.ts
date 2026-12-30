import { describe, it, expect, vi, beforeEach } from 'vitest'

// supabase のクエリビルダを模したモック。呼ばれたメソッドと引数を順に記録する。
const mock = vi.hoisted(() => {
  const state = {
    calls: [] as { method: string; args: unknown[] }[],
    error: null as { message: string } | null,
    user: { id: 'u1' } as { id: string } | null,
  }
  const builder: Record<string, unknown> = {}
  for (const m of ['upsert', 'update', 'delete', 'eq', 'is']) {
    builder[m] = (...args: unknown[]) => {
      state.calls.push({ method: m, args })
      return builder
    }
  }
  // await されたときに結果を返す（PostgREST のビルダは thenable）
  builder.then = (resolve: (v: unknown) => void) => resolve({ error: state.error })
  const supabase = {
    auth: { getUser: async () => ({ data: { user: state.user } }) },
    from: (table: string) => {
      state.calls.push({ method: 'from', args: [table] })
      return builder
    },
  }
  return { state, supabase }
})

vi.mock('@/lib/supabase', () => ({ supabase: mock.supabase }))

import { toRow, updateStockNote } from '../stockNotesApi'

const NOW = '2026-12-30T00:00:00.000Z'
const methods = () => mock.state.calls.map((c) => c.method)
const argsOf = (method: string) => mock.state.calls.filter((c) => c.method === method).map((c) => c.args)

beforeEach(() => {
  mock.state.calls = []
  mock.state.error = null
  mock.state.user = { id: 'u1' }
})

describe('toRow', () => {
  it('指定したキーだけを列にする', () => {
    expect(toRow({ memo: 'メモ' }, NOW)).toEqual({ content: 'メモ' })
  })

  it('メモ・テーマ名は前後の空白を除き、空なら null にする', () => {
    expect(toRow({ memo: '  目標¥6,200 ' }, NOW)).toEqual({ content: '目標¥6,200' })
    expect(toRow({ memo: '   ' }, NOW)).toEqual({ content: null })
    expect(toRow({ bucket: 'theme', themeName: ' ' }, NOW)).toEqual({ bucket: 'theme', theme_name: null })
  })

  it('整理対象の設定・解除で設定日時も対で変わる', () => {
    expect(toRow({ status: 'cleanup' }, NOW)).toEqual({ status: 'cleanup', status_set_at: NOW })
    expect(toRow({ status: null }, NOW)).toEqual({ status: null, status_set_at: null })
  })

  it('テーマ以外の枠に変えるとテーマ名を消す（テーマ名を同時に渡しても消す）', () => {
    expect(toRow({ bucket: 'value' }, NOW)).toEqual({ bucket: 'value', theme_name: null })
    expect(toRow({ bucket: null, themeName: '半導体' }, NOW)).toEqual({ bucket: null, theme_name: null })
  })

  it('テーマ名だけの更新でも bucket = theme を一緒に送る（upsert の挿入候補が CHECK 制約を満たすため）', () => {
    expect(toRow({ themeName: '脱炭素・物流DX' }, NOW)).toEqual({ theme_name: '脱炭素・物流DX', bucket: 'theme' })
  })

  it('テーマ名を消すだけなら bucket は送らない', () => {
    expect(toRow({ themeName: '' }, NOW)).toEqual({ theme_name: null })
  })

  it('テーマ枠とテーマ名を同時に設定できる', () => {
    expect(toRow({ bucket: 'theme', themeName: '半導体' }, NOW)).toEqual({ bucket: 'theme', theme_name: '半導体' })
  })
})

describe('updateStockNote', () => {
  it('値を設定する更新は upsert（自ユーザー・銘柄で一意）', async () => {
    await updateStockNote('7203', { status: 'cleanup' })
    expect(methods()).toEqual(['from', 'upsert'])
    const [row, opts] = argsOf('upsert')[0] as [Record<string, unknown>, unknown]
    expect(row).toMatchObject({ user_id: 'u1', ticker_code: '7203', status: 'cleanup' })
    expect(row.status_set_at).toBe(row.updated_at)
    expect(opts).toEqual({ onConflict: 'user_id,ticker_code' })
  })

  it('解除だけの更新は update のあと、全列が空の行だけを削除する', async () => {
    await updateStockNote('7203', { memo: '' })
    expect(methods()).toEqual([
      'from', 'update', 'eq', 'eq',
      'from', 'delete', 'eq', 'eq', 'is', 'is', 'is',
    ])
    expect((argsOf('update')[0][0] as Record<string, unknown>).content).toBeNull()
    expect(argsOf('eq').slice(2)).toEqual([['user_id', 'u1'], ['ticker_code', '7203']])
    expect(argsOf('is')).toEqual([['content', null], ['status', null], ['bucket', null]])
  })

  it('解除だけの更新では行を新規作成しない（upsert しない）', async () => {
    await updateStockNote('7203', { status: null })
    expect(methods()).not.toContain('upsert')
  })

  it('空の patch では何もしない', async () => {
    await updateStockNote('7203', {})
    expect(mock.state.calls).toEqual([])
  })

  it('未ログインならエラー', async () => {
    mock.state.user = null
    await expect(updateStockNote('7203', { memo: 'x' })).rejects.toThrow('Unauthorized')
  })

  it('DB エラーは保存失敗として投げる', async () => {
    mock.state.error = { message: 'violates check constraint' }
    await expect(updateStockNote('7203', { memo: 'x' })).rejects.toThrow('保存に失敗しました')
  })
})
