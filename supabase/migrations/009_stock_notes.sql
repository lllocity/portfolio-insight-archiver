-- ============================================================
-- 009_stock_notes.sql
-- stock_memo を stock_notes にリネームし、銘柄ごとの方針（整理対象）と投資枠を持たせる
--
-- 背景: 整理対象・投資枠をメモ本文に「整理対象」「バリュー枠」「テーマ枠(半導体)」等と書いて
--       管理していた。「ユーザー×銘柄ごとの自分の方針」として、メモと同じ1行に構造化して持つ。
--       最初から設計した場合の形に揃えるため、テーブル名・制約名も合わせて変更する。
--
-- 最終形:
--   content       TEXT NULL     -- 自由記述メモ。なしは NULL（空文字は持たない）。1〜100文字
--   status        TEXT NULL     -- 方針。'cleanup' = 整理対象
--   status_set_at TIMESTAMPTZ   -- status を設定した日時。status と必ず対
--   bucket        TEXT NULL     -- 投資枠。'value' = バリュー / 'theme' = テーマ / 'yutai' = 優待・応援
--                               -- NULL = 未分類（CSV 取り込み直後の新規銘柄など）
--   theme_name    TEXT NULL     -- テーマ名。bucket = 'theme' のときのみ。1〜30文字
--   メモ・status・bucket のいずれもない行は持たない（stock_notes_not_empty）
--   status と bucket は独立（例: バリュー枠かつ整理対象）
--
-- 値の表示名は frontend/src/lib/stockNotes.ts・supabase/functions/_shared/stock-notes.ts に定義。
-- 値を増やすときは CHECK を作り直し、両ファイルも揃える。
--
-- RLS ポリシー・権限はテーブルに付随するため、リネーム後もそのまま有効。
-- ============================================================

BEGIN;

-- 1. リネーム（テーブル・シーケンス・制約・ポリシー）
ALTER TABLE stock_memo RENAME TO stock_notes;
ALTER SEQUENCE stock_memo_id_seq RENAME TO stock_notes_id_seq;
ALTER TABLE stock_notes RENAME CONSTRAINT stock_memo_pkey TO stock_notes_pkey;
ALTER TABLE stock_notes RENAME CONSTRAINT stock_memo_user_id_fkey TO stock_notes_user_id_fkey;
ALTER TABLE stock_notes RENAME CONSTRAINT stock_memo_user_id_ticker_code_key TO stock_notes_user_id_ticker_code_key;
ALTER POLICY "stock_memo_user_isolation" ON stock_notes RENAME TO "stock_notes_user_isolation";

-- UNIQUE (user_id, ticker_code) のインデックスと同一定義で重複しているため削除
DROP INDEX idx_stock_memo_user_ticker;

-- 2. content を NULL 可にする（メモなし = NULL）
ALTER TABLE stock_notes DROP CONSTRAINT stock_memo_content_check;
ALTER TABLE stock_notes ALTER COLUMN content DROP NOT NULL;

-- 3. 列を追加
ALTER TABLE stock_notes
  ADD COLUMN status        TEXT,
  ADD COLUMN status_set_at TIMESTAMPTZ,
  ADD COLUMN bucket        TEXT,
  ADD COLUMN theme_name    TEXT;

-- 4. 既存データの移行（1回限り）
--    メモ本文の書式（2026-12 時点の本番データ）:
--      「バリュー枠」「優待・応援枠」「テーマ枠(半導体)」「テーマ枠（宇宙）」
--      「整理対象」「整理候補」を「・」でつなげたもの（例: 整理候補・バリュー枠）
--      文中に含まれるもの（例: 優待・応援枠。あまりに配当利回りが低いので整理対象。）
--    1銘柄に複数の投資枠が書かれたメモはない。

-- 4-1. 空文字メモは「メモなし」。他に情報もないので行ごと削除
DELETE FROM stock_notes WHERE content = '';

-- 4-2. 優待・応援枠（「・」を含むため、区切り分割より先に文字列として除く）
UPDATE stock_notes
   SET bucket  = 'yutai',
       content = replace(content, '優待・応援枠', '')
 WHERE content LIKE '%優待・応援枠%';

-- 4-3. テーマ枠（括弧は半角・全角の両方）
UPDATE stock_notes
   SET bucket     = 'theme',
       theme_name = NULLIF(btrim(substring(content FROM 'テーマ枠[(（]([^)）]*)[)）]')), ''),
       content    = regexp_replace(content, 'テーマ枠([(（][^)）]*[)）])?', '')
 WHERE content LIKE '%テーマ枠%';

-- 4-4. 整理対象・整理候補 → status = 'cleanup'
--      設定日時は正確な値がないため、メモの最終更新日時で代用する
UPDATE stock_notes
   SET status        = 'cleanup',
       status_set_at = updated_at
 WHERE content LIKE '%整理対象%' OR content LIKE '%整理候補%';

-- 4-5. バリュー枠
UPDATE stock_notes
   SET bucket = 'value'
 WHERE content LIKE '%バリュー枠%';

-- 4-6. 本文から構造化済みの要素を除く。
--      「・」区切りの要素のうち、ちょうど「バリュー枠」「整理対象」「整理候補」であるものだけを除く。
--      文中に含まれる場合（理由の説明など）は本文を残す。
UPDATE stock_notes
   SET content = array_to_string(
                   array_remove(array_remove(array_remove(
                     string_to_array(content, '・'), 'バリュー枠'), '整理対象'), '整理候補'),
                   '・')
 WHERE content IS NOT NULL;

-- 4-7. 除去で残った先頭・末尾の区切り記号と空白を整え、空になったら NULL
UPDATE stock_notes
   SET content = NULLIF(regexp_replace(content, '^[・。、\s]+|[・、\s]+$', '', 'g'), '')
 WHERE content IS NOT NULL;

-- 5. 制約
ALTER TABLE stock_notes
  ADD CONSTRAINT stock_notes_content_check
    CHECK (content IS NULL OR char_length(content) BETWEEN 1 AND 100),
  ADD CONSTRAINT stock_notes_status_check
    CHECK (status IN ('cleanup')),
  ADD CONSTRAINT stock_notes_status_pair
    CHECK ((status IS NULL) = (status_set_at IS NULL)),
  ADD CONSTRAINT stock_notes_bucket_check
    CHECK (bucket IN ('value', 'theme', 'yutai')),
  ADD CONSTRAINT stock_notes_theme_name_check
    CHECK (theme_name IS NULL OR (bucket = 'theme' AND char_length(theme_name) BETWEEN 1 AND 30)),
  ADD CONSTRAINT stock_notes_not_empty
    CHECK (content IS NOT NULL OR status IS NOT NULL OR bucket IS NOT NULL);

COMMIT;
