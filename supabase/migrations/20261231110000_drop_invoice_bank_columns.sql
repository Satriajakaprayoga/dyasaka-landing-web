-- Invoices no longer store bank details: every invoice (draft, issued,
-- or legacy) reads the active accounts from company_bank_accounts.
-- Drop the old draft reference and issue snapshot columns.
alter table public.invoices
  drop column if exists bank_account_snapshot,
  drop column if exists bank_account_id;
