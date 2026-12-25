# Admin Theme and Invoice Updates Implementation Plan

> **For agentic workers:** Use this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a light/dark theme switch to the admin panel, keep invoice sharing visible after payment, and allow more than one bank account on an invoice with all active accounts selected by default.

**Architecture:** Theme lives on `<html class="dark">`, set by a root-layout inline script for admin paths and managed by small client components in the admin panel; the choice is stored in `localStorage`. `InvoiceManager` renders the payment/share card for `issued` and `paid`. Bank account selection becomes a checkbox list stored as multi-line text in the existing `invoices.bank_account_snapshot` column, formatted by a shared helper.

**Tech Stack:** Next.js 16, React 19, TypeScript, Supabase, existing shadcn components. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-25-admin-tema-dan-invoice-design.md`

## Global Constraints

- Theme applies only to the admin panel; public pages and `/admin/login` stay light.
- No new services, packages, or public pages.
- Keep the existing invoice payment and status flow unchanged.
- Existing single-`bank_account_id` rows keep working through snapshot fallback logic.

## Review Focus

- A paid invoice still shows the public link, Copy, and WhatsApp buttons, and the void button stays disabled when money was received.
- An invoice with all active accounts selected lists every account in the snapshot, one per line, on the admin preview and the public invoice page.
- Deselecting every account blocks issue with a clear message; issuing with a since-deactivated account fails and asks for an active account.
- The theme class is removed when leaving the admin panel so public pages never render dark.
- Old drafts with only `bank_account_id` or no bank selection still open with a sensible default.

---

### Task 1: Share panel for paid invoices

**Files:**
- Modify: `components/admin/InvoiceManager.tsx`

**Interfaces:**
- `InvoiceManager` derives `isPaid = invoice.status === "paid"` and shows the "Pembayaran & Pengiriman" card for `isIssued || isPaid`.

- [ ] **Step 1: Show the card for paid invoices**

Add `const isPaid = invoice.status === "paid";` next to `isIssued` and change the card condition from `isIssued` to `isIssued || isPaid`.

- [ ] **Step 2: Typecheck**

Run: `npm run typecheck`. Expected: no TypeScript errors.

### Task 2: Multiple bank accounts on invoices

**Files:**
- Create: `lib/invoice-bank.ts`
- Modify: `app/api/admin/invoices/route.ts`
- Modify: `components/admin/InvoiceManager.tsx`
- Modify: `components/admin/InvoicePreview.tsx`
- Modify: `app/invoice/[token]/page.tsx`

**Interfaces:**
- `lib/invoice-bank.ts` exports `formatBankAccountLine(account): string` and `formatBankAccountsSnapshot(accounts): string` (lines joined with `\n`).
- `PATCH save-lines` accepts `bank_account_ids: string[]`, matches active accounts in company sort order, writes the multi-line text to `bank_account_snapshot`, and keeps `bank_account_id` as the first id (or null).
- `PATCH issue` reuses the saved `bank_account_snapshot`; legacy drafts without it build one from `bank_account_id`, and empty selections are rejected.
- `InvoicePreview` takes `bankAccounts: CompanyBankAccount[]` instead of one `bankAccount`.

- [ ] **Step 1: Keep database unchanged**

No new column or migration: the existing `bank_account_snapshot` text column holds the lines.

- [ ] **Step 2: Add snapshot formatter**

Create `lib/invoice-bank.ts` with both helper functions.

- [ ] **Step 3: Update the invoices API**

`save-lines`: normalize `body.bank_account_ids` to unique non-empty strings, match them against active accounts ordered by `sort_order`, fail with "Pilih rekening bank yang aktif" when one is missing, write the formatted lines to `bank_account_snapshot`, and set `bank_account_id = ids[0] ?? null`. `issue`: reuse `invoice.bank_account_snapshot`; when empty, build a single line from the active `bank_account_id`; fail with "Pilih rekening bank terlebih dahulu" when neither exists.

- [ ] **Step 4: Update InvoiceManager and preview**

Replace the single bank select with a checkbox list recovered by matching saved snapshot lines to active accounts, else the single legacy id, else all active accounts. Update issue/save conditions, footnotes, and pass selected accounts to `InvoicePreview`. Render the snapshot with line breaks.

- [ ] **Step 5: Update the public invoice page**

Show `invoice.bank_account_snapshot` with `whitespace-pre-line`.

### Task 3: Admin theme switch

**Files:**
- Create: `components/admin/useAdminTheme.ts`
- Create: `components/admin/AdminThemeSync.tsx`
- Create: `components/admin/ThemeToggle.tsx`
- Modify: `app/layout.tsx`
- Modify: `app/admin/(panel)/layout.tsx`
- Modify: `components/admin/AdminHeader.tsx`
- Modify: `app/globals.css`

**Interfaces:**
- `ADMIN_THEME_KEY = "admin-theme"`, `useAdminTheme()` returns `{ dark, setDark }`, `applyStoredAdminTheme()` applies the stored value.
- Root layout inline script adds `dark` on `<html>` for admin paths except `/admin/login` when stored value is `"dark"`.
- `AdminThemeSync` re-applies the stored theme on mount and removes `dark` on unmount.
- `ThemeToggle` is a header switch (checkbox input with `role="switch"`) labeled "Tema Gelap".

- [ ] **Step 1: Add theme helpers and components**

Create the hook, sync component, and toggle switch.

- [ ] **Step 2: Wire into layout and header**

Add the inline script in root layout `<head>` and `suppressHydrationWarning` on `<html>`. Render `AdminThemeSync` in the admin panel layout and `ThemeToggle` in `AdminHeader`.

- [ ] **Step 3: Fix CSS for dark mode**

Scope the forced body text color to `html:not(.dark) body`, add `html.dark { color-scheme: dark; }`, and add dark values for `--success`, `--warning`, and `--info`.

- [ ] **Step 4: Typecheck**

Run: `npm run typecheck`. Expected: no TypeScript errors.

## Self-Review

All spec items map to tasks: theme toggle stored in browser, admin-only (Task 3); share panel for paid invoices (Task 1); multiple bank accounts with all active selected by default, stored in the existing snapshot column, preview and public rendering (Task 2). Review Focus items are handled in the listed tasks; theme visual check remains manual because admin pages need a logged-in session.
