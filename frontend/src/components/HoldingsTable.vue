<template>
  <div class="overflow-x-auto rounded-lg border border-gray-200 bg-white">
    <table class="w-full text-sm" data-testid="holdings-table">
      <thead class="bg-gray-50 text-xs text-gray-500">
        <tr>
          <th scope="col" class="w-32 px-3 py-2 text-left font-medium">銘柄コード</th>
          <th scope="col" class="px-3 py-2 text-left font-medium">企業名</th>
          <th
            scope="col"
            class="cursor-pointer px-3 py-2 text-left font-medium hover:text-gray-800"
            :aria-sort="sortAriaLabel('sectorName')"
            @click="toggleSort('sectorName')"
          >
            セクター {{ sortIcon('sectorName') }}
          </th>
          <th scope="col" class="px-3 py-2 text-right font-medium">数量</th>
          <th
            scope="col"
            class="cursor-pointer px-3 py-2 text-right font-medium hover:text-gray-800"
            :aria-sort="sortAriaLabel('totalValuation')"
            @click="toggleSort('totalValuation')"
          >
            評価額 {{ sortIcon('totalValuation') }}
          </th>
          <th
            scope="col"
            class="cursor-pointer px-3 py-2 text-right font-medium hover:text-gray-800"
            :aria-sort="sortAriaLabel('totalProfitLoss')"
            @click="toggleSort('totalProfitLoss')"
          >
            損益 {{ sortIcon('totalProfitLoss') }}
          </th>
          <th
            scope="col"
            class="cursor-pointer px-3 py-2 text-right font-medium hover:text-gray-800"
            :aria-sort="sortAriaLabel('totalProfitLossPct')"
            @click="toggleSort('totalProfitLossPct')"
          >
            損益率 {{ sortIcon('totalProfitLossPct') }}
          </th>
          <th
            scope="col"
            class="cursor-pointer px-3 py-2 text-right font-medium hover:text-gray-800"
            :aria-sort="sortAriaLabel('estimatedAnnualDividend')"
            @click="toggleSort('estimatedAnnualDividend')"
          >
            受取配当額(年) {{ sortIcon('estimatedAnnualDividend') }}
          </th>
          <th scope="col" class="px-3 py-2 text-left font-medium">支払い時期（推定）</th>
          <th
            scope="col"
            class="cursor-pointer whitespace-nowrap px-3 py-2 text-left font-medium hover:text-gray-800"
            :aria-sort="sortAriaLabel('bucket')"
            @click="toggleSort('bucket')"
          >
            枠 {{ sortIcon('bucket') }}
          </th>
          <th scope="col" class="whitespace-nowrap px-3 py-2 text-center font-medium">整理</th>
          <th scope="col" class="w-48 px-3 py-2 text-left font-medium">メモ</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-gray-100">
        <tr
          v-for="h in sortedHoldings"
          :key="h.tickerCode"
          data-testid="holdings-row"
          :class="h.status === 'cleanup' ? 'bg-amber-50 hover:bg-amber-100' : 'hover:bg-gray-50'"
        >
          <td class="w-32 break-all px-3 py-2">
            <span class="font-mono font-medium">{{ h.tickerCode }}</span>
            <span
              v-if="nisaStatus(h.accounts)"
              class="ml-1 inline-block whitespace-nowrap rounded px-1 py-px align-middle text-[10px] font-semibold"
              :class="nisaStatus(h.accounts) === 'all'
                ? 'bg-emerald-600 text-white'
                : 'border border-emerald-600 text-emerald-700'"
              :title="describeAccounts(h.accounts)"
              data-testid="nisa-badge"
            >{{ nisaStatus(h.accounts) === 'all' ? 'NISA' : '一部NISA' }}</span>
          </td>
          <td class="px-3 py-2 text-gray-700">
            <a
              v-if="h.companyName && /^\d{3}[0-9A-Z]$/.test(h.tickerCode)"
              :href="`https://finance.yahoo.co.jp/quote/${h.tickerCode}.T`"
              target="_blank"
              rel="noopener noreferrer"
              class="text-blue-600 hover:underline"
            >{{ h.companyName }}</a>
            <span v-else>{{ f.nullish(h.companyName) }}</span>
          </td>
          <td class="whitespace-nowrap px-3 py-2">
            <span
              class="whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium text-white"
              :style="{ backgroundColor: sectorColorMap[h.sectorName] ?? '#9ca3af' }"
            >{{ h.sectorName }}</span>
          </td>
          <td class="px-3 py-2 text-right">{{ h.totalQuantity }}</td>
          <td class="px-3 py-2 text-right font-medium">{{ f.formatCurrency(h.totalValuation) }}</td>
          <td class="whitespace-nowrap px-3 py-2 text-right" :class="f.colorClass(h.totalProfitLoss)">
            {{ f.formatCurrency(h.totalProfitLoss) }}
          </td>
          <td class="whitespace-nowrap px-3 py-2 text-right" :class="f.colorClass(h.totalProfitLossPct)">
            {{ f.formatPct(h.totalProfitLossPct) }}
          </td>
          <td class="px-3 py-2 text-right">{{ h.estimatedAnnualDividend ? f.formatCurrency(h.estimatedAnnualDividend) : '-' }}</td>
          <td class="px-3 py-2 text-xs text-gray-500">{{ f.formatDividendMonths(h.dividendMonths) }}</td>
          <td class="whitespace-nowrap px-3 py-2">
            <div class="flex flex-col gap-1">
              <!-- 標準の select をバッジ風に見せる（開いたメニューは標準のまま） -->
              <div class="relative w-fit">
                <select
                  :value="h.bucket ?? ''"
                  class="cursor-pointer appearance-none rounded-full border py-0.5 pl-2.5 pr-6 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-300"
                  :class="bucketBadgeClass(h.bucket)"
                  :aria-label="`${h.tickerCode} の投資枠`"
                  data-testid="bucket-select"
                  @change="onBucketChange(h, ($event.target as HTMLSelectElement).value)"
                >
                  <option value="">{{ UNCLASSIFIED_LABEL }}</option>
                  <option v-for="b in BUCKETS" :key="b" :value="b">{{ BUCKET_LABELS[b] }}</option>
                </select>
                <svg
                  class="pointer-events-none absolute right-2 top-1/2 h-2.5 w-2.5 -translate-y-1/2 opacity-60"
                  :class="bucketTextClass(h.bucket)"
                  viewBox="0 0 10 6"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="1.5"
                  aria-hidden="true"
                ><path d="M1 1l4 4 4-4" /></svg>
              </div>
              <template v-if="h.bucket === 'theme'">
                <input
                  v-if="isEditing(h.tickerCode, 'themeName')"
                  v-model="editingContent"
                  type="text"
                  :maxlength="THEME_NAME_MAX_LENGTH"
                  placeholder="テーマ名"
                  class="w-28 rounded border border-blue-400 px-1 py-0.5 text-xs focus:outline-none"
                  data-testid="theme-name-input"
                  @keydown.enter="(e: KeyboardEvent) => { if (!e.isComposing) commitEdit() }"
                  @keydown.esc="cancelEdit"
                  @blur="commitEdit"
                  autofocus
                />
                <button
                  v-else
                  class="text-left text-xs"
                  :class="h.themeName ? 'text-gray-600 hover:text-gray-900' : 'text-gray-400 hover:text-blue-600'"
                  data-testid="theme-name"
                  @click="startEdit(h.tickerCode, 'themeName', h.themeName ?? '')"
                >{{ h.themeName ?? '＋テーマ名' }}</button>
              </template>
            </div>
          </td>
          <td class="px-3 py-2 text-center">
            <input
              type="checkbox"
              :checked="h.status === 'cleanup'"
              class="h-4 w-4 cursor-pointer accent-amber-600"
              :aria-label="`${h.tickerCode} を整理対象にする`"
              data-testid="cleanup-checkbox"
              @change="emit('update-note', h.tickerCode, { status: ($event.target as HTMLInputElement).checked ? 'cleanup' : null })"
            />
          </td>
          <td class="w-48 px-3 py-2">
            <template v-if="isEditing(h.tickerCode, 'memo')">
              <div class="flex flex-col gap-1">
                <input
                  v-model="editingContent"
                  type="text"
                  :maxlength="MEMO_MAX_LENGTH"
                  class="w-full rounded border border-blue-400 px-2 py-0.5 text-xs focus:outline-none"
                  data-testid="memo-input"
                  @keydown.enter="(e: KeyboardEvent) => { if (!e.isComposing) commitEdit() }"
                  @keydown.esc="cancelEdit"
                  @blur="commitEdit"
                  autofocus
                />
                <span class="text-right text-xs text-gray-400">{{ editingContent.length }}/{{ MEMO_MAX_LENGTH }}</span>
              </div>
            </template>
            <template v-else>
              <span
                v-if="h.memo"
                class="cursor-pointer text-xs text-gray-600 hover:text-gray-900"
                data-testid="memo"
                @click="startEdit(h.tickerCode, 'memo', h.memo)"
              >{{ h.memo }}</span>
              <button
                v-else
                class="text-xs text-gray-400 hover:text-blue-600"
                data-testid="memo-add"
                @click="startEdit(h.tickerCode, 'memo', '')"
              >＋</button>
            </template>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue'
import { useFormatters } from '@/composables/useFormatters'
import { buildSectorColorMap } from '@/composables/useSectorColors'
import {
  BUCKETS,
  BUCKET_LABELS,
  UNCLASSIFIED_LABEL,
  MEMO_MAX_LENGTH,
  THEME_NAME_MAX_LENGTH,
} from '@/lib/stockNotes'
import { nisaStatus, describeAccounts } from '@/lib/account'
import { bucketBadgeClass, bucketTextClass } from '@/lib/bucketColors'
import type { EnrichedHolding, InvestmentBucket, SectorAllocation, StockNotePatch } from '@/types/portfolio'

const props = defineProps<{ holdings: EnrichedHolding[]; sectors: SectorAllocation[] }>()
// 保存は親（ストア）が行う。一覧は props の値をそのまま表示する
const emit = defineEmits<{ 'update-note': [tickerCode: string, patch: StockNotePatch] }>()

const sectorColorMap = computed(() => buildSectorColorMap(props.sectors))
const f = useFormatters()

// インライン編集（メモ・テーマ名）
type EditField = 'memo' | 'themeName'
const editing = ref<{ tickerCode: string; field: EditField } | null>(null)
const editingContent = ref('')

function isEditing(tickerCode: string, field: EditField): boolean {
  return editing.value?.tickerCode === tickerCode && editing.value.field === field
}

function startEdit(tickerCode: string, field: EditField, current: string) {
  editing.value = { tickerCode, field }
  editingContent.value = current
}

function cancelEdit() {
  editing.value = null
  editingContent.value = ''
}

function commitEdit() {
  const target = editing.value
  if (!target) return
  const value = editingContent.value.trim() || null
  const h = props.holdings.find((x) => x.tickerCode === target.tickerCode)
  const current = target.field === 'memo' ? h?.memo : h?.themeName
  cancelEdit()
  if (value === (current ?? null)) return
  emit('update-note', target.tickerCode, { [target.field]: value })
}

function onBucketChange(h: EnrichedHolding, value: string) {
  const bucket = (value || null) as InvestmentBucket | null
  if (bucket === h.bucket) return
  emit('update-note', h.tickerCode, { bucket })
}

type NumericSortKey = 'totalValuation' | 'totalProfitLoss' | 'totalProfitLossPct' | 'estimatedAnnualDividend'
type StringSortKey = 'sectorName' | 'bucket'
type SortKey = NumericSortKey | StringSortKey
const sortKey = ref<SortKey>('totalValuation')
const sortDir = ref<'asc' | 'desc'>('desc')

function toggleSort(key: SortKey) {
  if (sortKey.value === key) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc'
  } else {
    sortKey.value = key
    sortDir.value = key === 'sectorName' || key === 'bucket' ? 'asc' : 'desc'
  }
}

function sortIcon(key: SortKey): string {
  if (sortKey.value !== key) return '↕'
  return sortDir.value === 'asc' ? '↑' : '↓'
}

function sortAriaLabel(key: SortKey): 'ascending' | 'descending' | 'none' {
  if (sortKey.value !== key) return 'none'
  return sortDir.value === 'asc' ? 'ascending' : 'descending'
}

const sortedHoldings = computed(() => {
  return [...props.holdings].sort((a, b) => {
    if (sortKey.value === 'sectorName') {
      const cmp = a.sectorName.localeCompare(b.sectorName, 'ja')
      return sortDir.value === 'asc' ? cmp : -cmp
    }
    if (sortKey.value === 'bucket') {
      // 枠の定義順（未分類は常に末尾）。同じ枠内は評価額の降順
      const rank = (x: EnrichedHolding) => (x.bucket ? BUCKETS.indexOf(x.bucket) : BUCKETS.length)
      const cmp = rank(a) - rank(b)
      if (cmp !== 0) return a.bucket && b.bucket ? (sortDir.value === 'asc' ? cmp : -cmp) : cmp
      return parseFloat(b.totalValuation) - parseFloat(a.totalValuation)
    }
    const aRaw = a[sortKey.value]
    const bRaw = b[sortKey.value]
    if (aRaw == null && bRaw == null) return 0
    if (aRaw == null) return 1
    if (bRaw == null) return -1
    const av = parseFloat(aRaw)
    const bv = parseFloat(bRaw)
    return sortDir.value === 'asc' ? av - bv : bv - av
  })
})
</script>
