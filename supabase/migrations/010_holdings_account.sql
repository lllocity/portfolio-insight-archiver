-- ============================================================
-- 010_holdings_account.sql
-- holdings を「銘柄×口座」の粒度で保存する
--
-- 背景: SBI の保有証券 CSV は口座ごとのセクション（特定預り／NISA預り（成長投資枠）等）に分かれ、
--       同じ銘柄を複数の口座で保有し得る（例: 投信を特定とつみたて投資枠の両方で保有）。
--       これまでは取り込み時に銘柄ごとに合算して口座情報を捨てていた。
--       CSV と同じ粒度で保存し、銘柄ごとの合算は読み出し時に行う
--       （supabase/functions/_shared/holdings-aggregate.ts の aggregateHoldings）。
--
-- account: 取り込み時（csv-import）にセクション見出しから判定する。
--   'tokutei' = 特定 / 'ippan' = 一般 / 'nisa_growth' = NISA 成長投資枠 / 'nisa_tsumitate' = NISA つみたて投資枠
--   NULL = 口座不明（010 より前に取り込んだスナップショット。CSV が残っていないため埋めない）
--   値と表示名の定義は supabase/functions/_shared/account.ts・frontend/src/lib/account.ts。
--   値を増やすときは両方と CHECK 制約を揃える。
--
-- 集計への影響:
--   daily_change_by_snapshot（007/008）は行ごとの SUM のため、口座ごとの行でも結果は変わらない。
--   snapshots.holding_count は銘柄数（口座をまたいで1銘柄）のまま。
--
-- RLS: 既存の holdings_user_isolation がそのまま適用される（列追加のみ）。
-- ============================================================

BEGIN;

ALTER TABLE holdings
  ADD COLUMN account TEXT
    CONSTRAINT holdings_account_check
    CHECK (account IN ('tokutei', 'ippan', 'nisa_growth', 'nisa_tsumitate'));

-- 一意キーを (スナップショット, 銘柄) → (スナップショット, 銘柄, 口座) に変更。
-- 口座不明（NULL）の行が同じ銘柄で重複しないよう NULLS NOT DISTINCT とする（PostgreSQL 15+）。
ALTER TABLE holdings DROP CONSTRAINT holdings_snapshot_id_ticker_code_key;
ALTER TABLE holdings
  ADD CONSTRAINT holdings_snapshot_id_ticker_code_account_key
    UNIQUE NULLS NOT DISTINCT (snapshot_id, ticker_code, account);

COMMIT;
