-- ============================================================
-- DP invoice breakdown.
--
-- A DP invoice now shows the event cost breakdown on its lines
-- (package, items, transport -> subtotal = total biaya acara) while
-- billing only the deposit (total = nominal DP). `subtotal > total`
-- therefore marks a DP invoice with a visible breakdown. `dp_label`
-- is the name of the deposit row on the invoice ("Deposit (DP)" or
-- the admin's own wording); NULL falls back to "Deposit (DP)".
--
-- Older DP invoices keep their single deposit line (subtotal = total)
-- and render without a breakdown — no data migration needed. The
-- public RPC serialises whole rows via to_jsonb(i), so it picks the
-- new column up automatically.
-- ============================================================

alter table public.invoices
  add column if not exists dp_label text;

comment on column public.invoices.dp_label is
  'Label baris uang muka pada invoice DP ("Deposit (DP)" bila kosong).';
