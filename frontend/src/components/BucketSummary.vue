<template>
  <div class="rounded-lg border border-gray-200 bg-white p-4 shadow-sm" data-testid="bucket-summary">
    <div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <h2 class="text-sm font-semibold text-gray-700">投資枠・口座・整理対象</h2>
      <p class="text-xs text-gray-400">割合は保有評価額（現金除く）{{ yen(summary.totalValuation) }} に対する比率</p>
    </div>

    <table class="w-full text-sm">
      <thead class="text-xs text-gray-500">
        <tr>
          <th scope="col" class="py-1 pr-3 text-left font-medium">枠</th>
          <th scope="col" class="w-2/5 py-1 pr-3 text-left font-medium">構成比</th>
          <th scope="col" class="py-1 pr-3 text-right font-medium">評価額</th>
          <th scope="col" class="py-1 pr-3 text-right font-medium">銘柄数</th>
          <th scope="col" class="py-1 text-right font-medium">うち整理対象</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-gray-100">
        <tr v-for="row in summary.rows" :key="row.bucket ?? 'none'" data-testid="bucket-row">
          <td class="whitespace-nowrap py-1.5 pr-3" :class="row.bucket ? 'text-gray-700' : 'text-gray-400'">{{ row.label }}</td>
          <td class="py-1.5 pr-3">
            <div class="flex items-center gap-2">
              <div class="flex h-2.5 flex-1 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
                <div :class="barColor(row.bucket)" :style="{ width: `${widthPct(row.valuation - row.cleanupValuation)}%` }" />
                <div class="bg-amber-400" :style="{ width: `${widthPct(row.cleanupValuation)}%` }" />
              </div>
              <span class="w-14 text-right text-xs font-medium tabular-nums text-gray-700" data-testid="bucket-pct">{{ row.pct.toFixed(1) }}%</span>
            </div>
          </td>
          <td class="whitespace-nowrap py-1.5 pr-3 text-right tabular-nums">{{ yen(row.valuation) }}</td>
          <td class="py-1.5 pr-3 text-right tabular-nums">{{ row.count }}</td>
          <td class="whitespace-nowrap py-1.5 text-right text-xs tabular-nums text-gray-500">
            <template v-if="row.cleanupCount > 0">
              {{ row.cleanupCount }}銘柄・{{ yen(row.cleanupValuation) }}
            </template>
            <template v-else>-</template>
          </td>
        </tr>
      </tbody>
    </table>

    <!-- 口座別（複数口座で保有する銘柄は口座ごとに計上） -->
    <div class="mt-4" data-testid="account-summary">
      <div class="mb-1 flex items-baseline justify-between gap-2">
        <h3 class="text-xs font-medium text-gray-500">口座別</h3>
        <p class="text-xs text-gray-500">
          NISA 合計 <span class="font-semibold tabular-nums text-emerald-700" data-testid="nisa-pct">{{ accounts.nisaPct.toFixed(1) }}%</span>
        </p>
      </div>
      <table class="w-full text-sm">
        <tbody class="divide-y divide-gray-100">
          <tr v-for="row in accounts.rows" :key="row.account ?? 'unknown'" data-testid="account-row">
            <td class="w-28 whitespace-nowrap py-1.5 pr-3" :class="row.account ? 'text-gray-700' : 'text-gray-400'">{{ row.label }}</td>
            <td class="py-1.5 pr-3">
              <div class="flex items-center gap-2">
                <div class="flex h-2.5 flex-1 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
                  <div :class="accountBarColor(row.account)" :style="{ width: `${row.pct}%` }" />
                </div>
                <span class="w-14 text-right text-xs font-medium tabular-nums text-gray-700" data-testid="account-pct">{{ row.pct.toFixed(1) }}%</span>
              </div>
            </td>
            <td class="whitespace-nowrap py-1.5 pr-3 text-right tabular-nums">{{ yen(row.valuation) }}</td>
            <td class="w-16 py-1.5 text-right tabular-nums">{{ row.count }}銘柄</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div class="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1 rounded bg-amber-50 px-3 py-2 text-xs text-gray-700" data-testid="cleanup-summary">
      <span class="flex items-center gap-1.5 font-semibold text-amber-800">
        <span class="inline-block h-2.5 w-2.5 rounded-full bg-amber-400" aria-hidden="true" />
        整理対象
      </span>
      <span>
        <span class="text-base font-bold tabular-nums text-gray-800" data-testid="cleanup-pct">{{ summary.cleanup.pct.toFixed(1) }}%</span>
        （{{ summary.cleanup.count }}銘柄・{{ yen(summary.cleanup.valuation) }}）
      </span>
      <span>
        含み損益
        <span class="font-medium tabular-nums" :class="f.colorClass(String(summary.cleanup.profitLoss))">{{ yen(summary.cleanup.profitLoss) }}</span>
      </span>
      <span>
        整理で失う年間配当（予想）
        <span class="font-medium tabular-nums">{{ yen(summary.cleanup.annualDividend) }}</span>
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useFormatters } from '@/composables/useFormatters'
import { summarizeBuckets } from '@/lib/stockNotes'
import { summarizeAccounts } from '@/lib/account'
import type { Account, EnrichedHolding, InvestmentBucket } from '@/types/portfolio'

const props = defineProps<{ holdings: EnrichedHolding[] }>()
const f = useFormatters()
const yen = (n: number) => f.formatCurrency(String(Math.round(n)))

const summary = computed(() => summarizeBuckets(props.holdings))
const accounts = computed(() => summarizeAccounts(props.holdings))

function widthPct(valuation: number): number {
  const total = summary.value.totalValuation
  return total > 0 ? (valuation / total) * 100 : 0
}

function barColor(bucket: InvestmentBucket | null): string {
  switch (bucket) {
    case 'value': return 'bg-blue-500'
    case 'theme': return 'bg-violet-500'
    case 'yutai': return 'bg-rose-400'
    default: return 'bg-gray-300'
  }
}

function accountBarColor(account: Account | null): string {
  switch (account) {
    case 'tokutei': return 'bg-slate-500'
    case 'ippan': return 'bg-slate-400'
    case 'nisa_growth': return 'bg-emerald-600'
    case 'nisa_tsumitate': return 'bg-emerald-400'
    default: return 'bg-gray-300'
  }
}
</script>
