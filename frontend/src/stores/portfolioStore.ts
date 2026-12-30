import { defineStore } from 'pinia'
import { ref } from 'vue'
import { fetchLatestPortfolio } from '@/api/portfolioApi'
import { updateStockNote } from '@/api/stockNotesApi'
import type { EnrichedHolding, PortfolioResponse, StockNotePatch } from '@/types/portfolio'

export const usePortfolioStore = defineStore('portfolio', () => {
  const data = ref<PortfolioResponse | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  // 銘柄ノート（メモ・整理対象・投資枠）の保存エラー。
  // 画面全体を覆う globalError（error）には載せず、保有銘柄一覧の上に inline 表示する
  const noteError = ref<string | null>(null)

  async function load() {
    loading.value = true
    error.value = null
    try {
      data.value = await fetchLatestPortfolio()
    } catch (e: unknown) {
      error.value = (e as { message?: string })?.message ?? '読み込みに失敗しました'
    } finally {
      loading.value = false
    }
  }

  // CSVインポート後の再取得
  const reload = load

  /** patch を保有銘柄の表示用フィールドに反映した値を返す（API 側の正規化と同じ規則） */
  function applyPatch(h: EnrichedHolding, patch: StockNotePatch): Partial<EnrichedHolding> {
    const next: Partial<EnrichedHolding> = {}
    const text = (v: string | null) => (v?.trim() ? v.trim() : null)
    if (patch.memo !== undefined) next.memo = text(patch.memo)
    if (patch.status !== undefined) next.status = patch.status
    if (patch.bucket !== undefined) {
      next.bucket = patch.bucket
      if (patch.bucket !== 'theme') next.themeName = null
    }
    if (patch.themeName !== undefined && (patch.bucket ?? h.bucket) === 'theme') {
      next.themeName = text(patch.themeName)
    }
    return next
  }

  /**
   * 銘柄ノートを更新する。画面（一覧・集計）には即時反映し、保存に失敗したら元に戻す。
   */
  async function updateNote(tickerCode: string, patch: StockNotePatch): Promise<void> {
    const h = data.value?.holdings.find((x) => x.tickerCode === tickerCode)
    if (!h) return
    const next = applyPatch(h, patch)
    const prev = Object.fromEntries(
      Object.keys(next).map((k) => [k, h[k as keyof EnrichedHolding]]),
    ) as Partial<EnrichedHolding>

    Object.assign(h, next)
    noteError.value = null
    try {
      await updateStockNote(tickerCode, patch)
    } catch (e: unknown) {
      Object.assign(h, prev)
      noteError.value = `${tickerCode}: ${(e as { message?: string })?.message ?? '保存に失敗しました'}`
    }
  }

  return { data, loading, error, noteError, load, reload, updateNote }
})
