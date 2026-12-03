# Admin shadcn/ui Adoption Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the admin to a consistent shadcn/ui + Studio Admin visual language on Tailwind CSS 4 while preserving every current admin flow and keeping the public site and public invoice intact.

**Architecture:** Upgrade the toolchain first, isolate the public invoice, then add a compatibility layer over `components/admin/ui.tsx`. Migrate the admin shell, dashboard and products first; follow with invoice/forms/operational pages and finish with finance/settings. Supabase, API routes, auth, filters, infinite scroll and form payloads stay in place.

**Tech Stack:** Next.js 16.4.6 (App Router), React 19.3.1, TypeScript, Tailwind CSS 4, shadcn/ui with the Radix `nova` preset, `lucide-react`, `npm`.

**Spec:** `docs/superpowers/specs/2026-12-02-admin-shadcn-design.md`

## Global Constraints

- Tailwind CSS 4; shadcn/ui initialized with `--base radix --preset nova`; Next.js 16.4.6; React 19.3.1; Node >= 24.
- Do not add Clerk, TanStack Table, React Hook Form, Zod, Zustand, Recharts, Sonner, dnd-kit, a PDF library, a chart library, a command palette, global search or dark mode.
- Do not change database schema, migrations, RLS policies, API request/response shapes, route URLs or auth guards.
- Preserve `useInfiniteList`, `useInfiniteProducts`, `useAdminViewMode`, `useInfiniteSentinel`, `usePersistentFilters` and their storage keys.
- The public invoice `app/invoice/[token]/page.tsx` must render identically before and after this work. Isolate it from admin UI wrappers before those wrappers change.
- Keep Plus Jakarta Sans and the uploaded company logo/fallback.
- Use semantic tokens (`bg-background`, `text-muted-foreground`, `border-border`, etc.) in new shadcn code. Do not add manual `dark:` colour overrides.
- New shadcn compositions use `flex flex-col gap-*`, not new `space-y-*`; use `size-*` for equal dimensions and `cn()` for conditional classes.
- Preserve labels, `aria-label`s, keyboard focus, the pink global focus outline and 44 px mobile touch targets.
- Tailwind 4 browser floor: Safari 16.4+, Chrome 111+, Firefox 128+.
- Verify read-only against the linked Supabase project; do not confirm a destructive action during manual checks.

## Review Focus

- **Public invoice must not drift.** `app/invoice/[token]` currently imports admin UI wrappers; it must be isolated and visually compared before and after the Tailwind/shadcn work. Owned by Task 2.
- **Public Tailwind defaults must not silently change.** Border colour, ring width, shadow scale, placeholder colour and the Jakarta font variable are the most likely v3→v4 regressions. Owned by Task 1.
- **Infinite scrolling must survive the wider admin shell.** The product/booking/item sentinels must still fetch after filters, view switches and short lists. Owned by Task 6 (products), Task 9 (bookings), Task 10 (items).
- **Mobile navigation and focus must remain usable.** The old bottom nav/top bar/drawer becomes one shadcn sidebar sheet; focus, scroll lock and active state must still work. Owned by Task 4.
- **Invoice preview must not expose internal cost or lie about totals.** Draft totals come from local lines; issued totals come from stored items; `cost_snapshot`/`vendor_price` never appear in the preview. Owned by Task 7.

---

## File Structure

**Foundation**
- Modify: `package.json`, `package-lock.json`, `postcss.config.js`, `app/globals.css`, `app/layout.tsx`
- Delete: `tailwind.config.js`
- Create: `components.json`, `lib/utils.ts`, `components/ui/*` (generated shadcn files)

**Public invoice protection**
- Create: `components/invoice/public-invoice-ui.tsx`
- Modify: `app/invoice/[token]/page.tsx`

**Admin compatibility and shell**
- Modify: `components/admin/ui.tsx`
- Create: `components/admin/admin-nav.ts`, `components/admin/AdminHeader.tsx`
- Rewrite: `components/admin/AdminSidebar.tsx`
- Delete: `components/admin/BottomNav.tsx`
- Modify: `app/admin/(panel)/layout.tsx`

**Pilot pages**
- Modify: `app/admin/(panel)/page.tsx`, `app/admin/(panel)/products/page.tsx`,
  `app/admin/login/page.tsx`
- Modify: `components/admin/ProductsView.tsx`, `ProductsTable.tsx`,
  `ProductCardList.tsx`, `skeletons.tsx`

**Invoice**
- Create: `components/admin/InvoicePreview.tsx`
- Modify: `components/admin/InvoiceManager.tsx`,
  `app/admin/(panel)/bookings/[id]/invoice/[invoiceId]/page.tsx`

**Remaining admin surfaces**
- Modify: product/form/detail components under `components/admin/`
- Modify: booking/project/item pages under `app/admin/(panel)/`
- Modify: finance/settings/master-data pages and components
- Modify: `docs/DESIGN_TOKENS.md`, `docs/routes/README.md`,
  `docs/routes/admin/*`, `docs/superpowers/HANDOFF.md`

---

### Task 1: Tailwind 4 foundation and public baseline

**Files:**
- Modify: `package.json`, `package-lock.json`, `postcss.config.js`,
  `app/globals.css`, `app/layout.tsx`
- Delete: `tailwind.config.js`
- Test: existing `npm run typecheck`, `npm test`, `npm run lint`,
  `npm run build`; manual public-route check

**Interfaces:**
- Consumes: the existing `--font-jakarta` variable from `app/layout.tsx`
- Produces: Tailwind 4 PostCSS pipeline; `--font-sans` available through
  the CSS theme; no `tailwind.config.js`

- [ ] **Step 1: Create the feature branch**

```bash
git switch -c feat/admin-shadcn
```

Expected: the working tree still contains only the approved design doc.

- [ ] **Step 2: Run the official upgrade tool**

```bash
npx @tailwindcss/upgrade
```

Review the resulting diff before keeping it. Expected changes:
`postcss.config.js` uses `@tailwindcss/postcss`; `app/globals.css` starts
with `@import "tailwindcss";`; renamed utilities are updated; the
JavaScript config is migrated or emptied.

- [ ] **Step 3: Fix the font ownership**

Move `jakarta.variable` from `<body>` to `<html>` in `app/layout.tsx`:

```tsx
<html lang="id" className={jakarta.variable}>
  <body className="font-sans">
```

Keep `--font-sans: var(--font-jakarta)` in the CSS theme. The rendered
font must remain Plus Jakarta Sans.

- [ ] **Step 4: Finish the PostCSS and config migration**

`postcss.config.js` must contain only the Tailwind 4 plugin:

```js
module.exports = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};
```

Remove `autoprefixer` from `package.json`; add `@tailwindcss/postcss` and
`tw-animate-css` as needed. Delete `tailwind.config.js` after confirming
its only setting was the Jakarta font.

- [ ] **Step 5: Add the compatibility base to `app/globals.css`**

Keep the existing animations and unlayered pink `:focus-visible` rule.
Add:

```css
@layer base {
  *,
  ::after,
  ::before,
  ::backdrop,
  ::file-selector-button {
    border-color: var(--border);
  }

  button:not(:disabled),
  [role="button"]:not(:disabled) {
    cursor: pointer;
  }

  input::placeholder,
  textarea::placeholder {
    color: var(--color-gray-400);
  }
}
```

`--border` must match the current `gray-200` appearance. Keep the body
text colour at the current `#1f2937` equivalent.

- [ ] **Step 6: Install and run the automated checks**

```bash
npm install
npm run typecheck
npm test
npm run lint
npm run build
```

Expected: all commands exit 0. If the upgrade tool leaves a renamed
utility that changes layout, fix the class rather than weakening a check.

- [ ] **Step 7: Compare the public routes**

Check `/`, `/catalog`, a product detail page, `/availability`,
`/invoice/[token]`, `/offline` and 404 at 390, 768 and 1440 px. Confirm
the font, borders, shadows, focus rings, gradients and placeholder text
match the pre-upgrade baseline. If a difference is a real regression, fix
it before continuing.

- [ ] **Step 8: Commit**

```bash
git add package.json package-lock.json postcss.config.js app/globals.css app/layout.tsx tailwind.config.js docs/superpowers/specs/2026-12-02-admin-shadcn-design.md docs/superpowers/plans/2026-12-02-admin-shadcn.md
git commit -m "chore: upgrade admin foundation to Tailwind CSS 4"
```

---

### Task 2: shadcn initialization and public invoice isolation

**Files:**
- Create: `components.json`, `lib/utils.ts`, `components/ui/*`,
  `components/invoice/public-invoice-ui.tsx`
- Modify: `app/globals.css`, `app/invoice/[token]/page.tsx`,
  `package.json`, `package-lock.json`
- Test: manual public invoice comparison; typecheck/build

**Interfaces:**
- Consumes: the Tailwind 4 CSS pipeline from Task 1
- Produces: `shadcn` aliases and primitives; `PublicInvoiceStatusBadge`
  and `publicInvoiceButtonClass` for the public invoice

- [ ] **Step 1: Isolate the public invoice before touching `ui.tsx`**

Create `components/invoice/public-invoice-ui.tsx` with:

```tsx
export const publicInvoiceButtonClass: string;
export function PublicInvoiceStatusBadge({
  status,
}: {
  status: InvoiceStatus;
}): React.ReactElement;
```

Copy the current `btnPrimary` class string verbatim. Copy the current
`InvoiceStatusBadge` markup and its four status labels/tones (draft,
issued, paid, void) into this file. Do not use `components/admin/ui`.

Update `app/invoice/[token]/page.tsx` to import only these public
components plus `formatDate`/`formatRupiah`. Its markup, RPC, print CSS,
copy and route stay unchanged.

- [ ] **Step 2: Verify the isolated public invoice**

Render `/invoice/[token]` against a known issued invoice and confirm the
badge, replacement link, totals and print layout look identical. This is
the last checkpoint before the admin wrappers change.

- [ ] **Step 3: Initialize shadcn/ui**

```bash
npx shadcn@latest init --base radix --preset nova
```

Expected: `components.json`, `lib/utils.ts`, CSS variables and the
`@/components/ui` alias are created. Review the diff; do not overwrite
the custom animations, focus rule or compatibility base.

- [ ] **Step 4: Merge the neutral tokens into `app/globals.css`**

Add the `:root`/`.dark`/`@theme inline` blocks from the design doc. Keep
`--font-sans: var(--font-jakarta)`, the light admin palette, the semantic
success/warning/info tokens and the public compatibility base. Do not add
a dark-mode toggle.

- [ ] **Step 5: Add the initial component set**

```bash
npx shadcn@latest add button card badge input label textarea select table \
  skeleton separator breadcrumb sidebar sheet dropdown-menu dialog \
  alert-dialog progress empty field input-group toggle-group tooltip
```

Read every generated file. Fix imports to the project's aliases if the
CLI did not. Do not add `chart`, `command`, `sonner`, `drawer`, `calendar`,
`form` or `data-table`.

- [ ] **Step 6: Run the checks**

```bash
npm run typecheck
npm run build
```

Expected: both pass. Check `/invoice/[token]` again; it must not use the
new admin wrappers.

- [ ] **Step 7: Commit**

```bash
git add components.json lib/utils.ts components/ui components/invoice app/globals.css app/invoice/[token]/page.tsx package.json package-lock.json
git commit -m "feat: initialize shadcn/ui and isolate the public invoice"
```

---

### Task 3: Admin compatibility layer

**Files:**
- Modify: `components/admin/ui.tsx`
- Modify: `components/admin/ConfirmModal.tsx`
- Modify: `components/ui/badge.tsx`
- Test: typecheck, `npm test`, build; visual smoke on `/admin/products`

**Interfaces:**
- Consumes: shadcn `Button`, `Card`, `Badge`, `Breadcrumb`, `Empty`,
  `Skeleton`
- Produces: the same exports as today, except `inputClass`/`labelClass`
  remain frozen for unmigrated forms

- [ ] **Step 1: Add semantic badge variants**

Extend `components/ui/badge.tsx` with `success`, `warning` and `info`
variants using the CSS tokens from Task 2. Keep the generated
`default`/`secondary`/`destructive`/`outline` variants.

- [ ] **Step 2: Rewrite the wrappers without changing their API**

In `components/admin/ui.tsx`:
- `Card({ children, className })` wraps the shadcn card surface; preserve
  the existing padding when a page passes it.
- `Badge({ tone, children })` maps `green→success`, `amber→warning`,
  `red→destructive`, `blue→info`, `gray→secondary`.
- `btnPrimary`/`btnSecondary` use `buttonVariants` with the same default
  and outline variants.
- `Breadcrumbs` uses shadcn `Breadcrumb` with Next `Link`.
- `EmptyState` uses shadcn `Empty`.
- `Skeleton` uses shadcn `Skeleton`.
- `PageHeader` keeps its current props and uses the new type scale.
- Keep `inputClass` and `labelClass` unchanged in this task; forms migrate
  later.
- Keep `formatDate`, `formatDateTime`, `formatRupiah` unchanged.

Restyle `components/admin/ConfirmModal.tsx` with shadcn `Dialog` while
preserving its exact props, busy/disabled state, impact children and
confirm/cancel callbacks. Its title/description must remain available to
screen readers. This keeps delete/void flows on the new surface without
rewriting their logic.

- [ ] **Step 3: Run the checks**

```bash
npm run typecheck
npm test
npm run build
```

Expected: all pass. `npm test` still reports 68 passing tests.

- [ ] **Step 4: Visual smoke**

Open `/admin/products` and `/admin/bookings` with an admin session. Cards,
badges and buttons must render; no form is expected to be migrated yet.
Check the public invoice again; it must be unaffected.

- [ ] **Step 5: Commit**

```bash
git add components/admin/ui.tsx components/ui/badge.tsx
git commit -m "refactor: add shadcn compatibility layer for admin primitives"
```

---

### Task 4: Admin shell, sidebar and header

**Files:**
- Create: `components/admin/admin-nav.ts`,
  `components/admin/AdminHeader.tsx`
- Rewrite: `components/admin/AdminSidebar.tsx`
- Delete: `components/admin/BottomNav.tsx`
- Modify: `app/admin/(panel)/layout.tsx`
- Test: typecheck/build; desktop and mobile shell check

**Interfaces:**
- Consumes: shadcn `Sidebar`, `SidebarProvider`, `SidebarInset`,
  `SidebarTrigger`, `Separator`; `sidebarItems`-style grouped nav data
- Produces: `adminNavGroups` and the new shell; `AdminSidebar` still takes
  `{ logoUrl: string | null }`

- [ ] **Step 1: Define the grouped navigation**

Create `components/admin/admin-nav.ts`:

```ts
export type AdminNavItem = {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
};

export type AdminNavGroup = {
  label: string;
  items: AdminNavItem[];
};

export const adminNavGroups: AdminNavGroup[];
```

Use the existing 14 destinations and icons. Groups: Operasional,
Katalog, Keuangan, Tim & Sistem.

- [ ] **Step 2: Rewrite `AdminSidebar` with shadcn Sidebar**

Keep `"use client"`, `usePathname`, the Supabase sign-out and the
logo/fallback. Replace the fixed `<aside>`, mobile top bar, drawer,
backdrop and `<BottomNav>` with `Sidebar`, `SidebarHeader`,
`SidebarContent`, `SidebarFooter`, `SidebarGroup`, `SidebarMenu`,
`SidebarMenuButton` and `SidebarMenuItem`. Use `isActive` exactly as the
old component did: `/admin` exact, other routes `startsWith`.

- [ ] **Step 3: Add `AdminHeader`**

Create a 48 px header with `SidebarTrigger`, a vertical `Separator`, the
text “Panel Admin”, and a compact **Lihat Situs** link. Logout stays in
the sidebar footer. No global search or theme control.

- [ ] **Step 4: Update the panel layout**

Use `SidebarProvider` + `AdminSidebar` + `SidebarInset` + `AdminHeader`.
Keep the server-side `company_profile.logo_url` read and `PageTransition`.
Change the content wrapper to `max-w-screen-2xl` with `px-4 py-4 md:px-6
md:py-6`.

- [ ] **Step 5: Remove the old mobile navigation**

Delete `components/admin/BottomNav.tsx` and all imports. Confirm the
shadcn sidebar sheet is the only mobile navigation surface.

- [ ] **Step 6: Verify**

At 1440, 1024 and 390 px: active state, collapse-to-icon, mobile sheet,
footer links, logout, logo/fallback, focus outline and no horizontal
overflow. Do not log out of a shared session unless it is safe.

- [ ] **Step 7: Commit**

```bash
git add app/admin/'(panel)'/layout.tsx components/admin/AdminSidebar.tsx components/admin/AdminHeader.tsx components/admin/admin-nav.ts components/admin/BottomNav.tsx
git commit -m "feat: replace the admin shell with a shadcn sidebar layout"
```

---

### Task 5: Dashboard

**Files:**
- Modify: `app/admin/(panel)/page.tsx`,
  `components/admin/skeletons.tsx`
- Test: typecheck/build; count and empty-state check

**Interfaces:**
- Consumes: the existing Supabase queries and `Card`/`Badge`/`Progress`/
  `EmptyState` primitives
- Produces: the Studio Admin-style dashboard with the same data and links

- [ ] **Step 1: Rebuild the page header and metric cards**

Use one `PageHeader` and four cards. Each card has a muted icon tile, a
large tabular number, a label and a short description. Do not invent
trend percentages. Keep the Produk, Booking Pending, Booking Confirmed
and Kategori links.

- [ ] **Step 2: Restyle the source breakdown**

Use a card with `Progress value={pct}` for each source, the existing
count/percentage text, the UTM details disclosure and the same query.

- [ ] **Step 3: Restyle the operational sections**

Convert Booking Mendatang, Perlu Persiapan, Barang Keluar, Stok Menipis
and Perlu Dipesan to `Card` + `Empty` sections. Keep every existing row
link, count, condition and Suspense boundary.

- [ ] **Step 4: Update the skeletons**

Make `StatsGridSkeleton`, `UpcomingBookingsSkeleton`,
`DashboardSectionSkeleton` and `ProductTableRowsSkeleton` use shadcn
`Skeleton` shapes that match the new cards.

- [ ] **Step 5: Verify**

Check `/admin` with data and with an empty state. Counts match the current
queries; links open the same routes; no card overflows at 390 px.

- [ ] **Step 6: Commit**

```bash
git add app/admin/'(panel)'/page.tsx components/admin/skeletons.tsx
git commit -m "feat: restyle the admin dashboard with shadcn cards"
```

---

### Task 6: Products list and admin login

**Files:**
- Modify: `components/admin/ProductsView.tsx`,
  `components/admin/ProductsTable.tsx`,
  `components/admin/ProductCardList.tsx`,
  `app/admin/(panel)/products/page.tsx`, `app/admin/login/page.tsx`
- Test: typecheck/build; search/filter/view/infinite-scroll check

**Interfaces:**
- Consumes: `useInfiniteProducts`, `usePersistentFilters`,
  `useInfiniteSentinel`, `ConfirmModal` and the existing delete-impact flow
- Produces: shadcn toolbar/table/cards; the same filter keys and sentinel

- [ ] **Step 1: Restyle the toolbar**

Use `InputGroup` for search, `Select` for category/status and `ToggleGroup`
for table/card. Keep the same filter state, debounce, count text and
`hasFilters` reset behaviour.

- [ ] **Step 2: Restyle the table**

Use shadcn `Table` with sticky header, cover image, category, price/margin,
status/vendor badges and a `DropdownMenu` for Ubah/Hapus. Preserve the
`deletingId` disabled state and `aria-label`s.

- [ ] **Step 3: Restyle the cards**

Use `Card` for the phone/card view, with the existing recipe disclosure,
price/margin, badges and actions. Keep the phone default and equal-height
grid behaviour.

- [ ] **Step 4: Restyle the login page**

Use `Card`, `Field`, `Input`, `Button` and an inline error surface. Keep
the Supabase sign-in call, redirect and session behaviour unchanged.

- [ ] **Step 5: Verify**

Search, category/status filters, table/card toggle, infinite scroll after
a short result set, edit link and delete dialog open/cancel. Do not confirm
a delete against the linked project. Check `/admin/login` visually.

- [ ] **Step 6: Commit**

```bash
git add components/admin/ProductsView.tsx components/admin/ProductsTable.tsx components/admin/ProductCardList.tsx app/admin/'(panel)'/products/page.tsx app/admin/login/page.tsx
git commit -m "feat: restyle product management and admin login"
```

---

### Task 7: Invoice manager with editor and preview

**Files:**
- Create: `components/admin/InvoicePreview.tsx`
- Modify: `components/admin/InvoiceManager.tsx`,
  `app/admin/(panel)/bookings/[id]/invoice/[invoiceId]/page.tsx`
- Test: typecheck/build; draft/issued/payment/public-link check

**Interfaces:**
- Consumes: `Invoice`, `InvoiceItem`, `CompanyBankAccount`,
  `BookingRef`, the existing `lines` state and `save-lines` payload
- Produces:

```ts
type PreviewLine = {
  description: string;
  quantity: number;
  unit_price: number;
  line_total: number;
};

type InvoicePreviewProps = {
  invoice: Invoice;
  booking: BookingRef;
  items: InvoiceItem[];
  draftLines?: PreviewLine[];
  dueDate: string | null;
  bankAccount: CompanyBankAccount | null;
  notes: string | null;
  paid: number;
  companyName: string | null;
  logoUrl: string | null;
};
```

- [ ] **Step 1: Build the admin-only preview**

Create `InvoicePreview` with a paper-like card. Show company name/logo,
invoice number/type/status, dates, bill-to snapshot, line items, subtotal,
total, paid, balance, bank account and notes. Use `draftLines` when present;
otherwise use `items`. Never render `cost_snapshot`, `vendor_price` or
margin. Add a **Draft** marker and hide the public link for drafts.

- [ ] **Step 2: Restyle the editor**

Use a `xl` two-column grid: editor left, sticky preview right. On smaller
screens the preview follows the editor. Keep the existing line state,
catalog/vendor picker, due date/bank/notes fields, validation, `save-lines`,
`issue`, `record-payment`, `void`, copy-link and WhatsApp actions.
Replace `window.confirm` for issue with an `AlertDialog` carrying the same
copy; keep `ConfirmModal` for delete/void.

- [ ] **Step 3: Verify the invoice lifecycle**

Draft: add/remove a line and confirm the preview totals update; internal
cost is absent. Issued: fields are read-only and stored items render.
Payment panel and public link still work for the states that show them.
Open the public invoice and confirm it is the untouched public layout.
Cancel every dialog; do not mutate the linked booking.

- [ ] **Step 4: Commit**

```bash
git add components/admin/InvoicePreview.tsx components/admin/InvoiceManager.tsx app/admin/'(panel)'/bookings/'[id]'/invoice/'[invoiceId]'/page.tsx
git commit -m "feat: add shadcn invoice editor and preview"
```

---

### Task 8: Product and item forms

**Files:**
- Modify: `components/admin/ProductForm.tsx`,
  `components/admin/RecipePanel.tsx`,
  `components/admin/ItemForm.tsx`,
  `components/admin/VariantsPanel.tsx`
- Test: typecheck/build; open add/edit forms and cancel

**Interfaces:**
- Consumes: existing local form state, upload/compression helpers, API
  payloads and redirects
- Produces: shadcn `Field`/`Input`/`Select`/`Textarea`/`Button` forms with
  the same field names and payloads

- [ ] **Step 1: Migrate `ProductForm`**

Use `Card` sections, `FieldGroup`/`Field`, `Input`, `Textarea`, `Select`,
`Button` and radio-card/ToggleGroup controls. Keep the image add/remove/
cover/compression logic, social-link validation, margin preview, payload
keys and redirects unchanged.

- [ ] **Step 2: Migrate `RecipePanel` and `VariantsPanel`**

Use `Table`/`Card`/`Badge`/`Input`/`Button` and the existing add/remove/
save actions. Do not change quantity, included/public flags or stock rules.

- [ ] **Step 3: Migrate `ItemForm`**

Use the same field primitives. Keep unit conversion, categories, type
selection and API payloads unchanged.

- [ ] **Step 4: Verify**

Open new/edit product, recipe, variant and item forms at 390 and 1440 px.
Check labels, keyboard focus and that no submit is required for the smoke.
Do not write test data to the linked project.

- [ ] **Step 5: Commit**

```bash
git add components/admin/ProductForm.tsx components/admin/RecipePanel.tsx components/admin/ItemForm.tsx components/admin/VariantsPanel.tsx
git commit -m "feat: migrate product and item forms to shadcn fields"
```

---

### Task 9: Booking surfaces

**Files:**
- Modify: `components/admin/BookingsView.tsx`,
  `components/admin/BookingsTable.tsx`,
  `components/admin/BookingCardList.tsx`,
  `components/admin/BookingForm.tsx`,
  `components/admin/BookingDetailActions.tsx`,
  `components/admin/BookingItemsPanel.tsx`,
  `components/admin/BookingStaffPanel.tsx`,
  `components/admin/ChecklistPanel.tsx`,
  `components/admin/ChecklistTemplatePanel.tsx`
- Modify: `app/admin/(panel)/bookings/**`
- Test: typecheck/build; list/detail/form/panel smoke

**Interfaces:**
- Consumes: existing booking API, status updates, DP actions, checklist
  generation, staff panels, recipe/items and `useInfiniteList`
- Produces: shadcn booking list/detail/form surfaces with unchanged data

- [ ] **Step 1: Restyle the booking list**

Use the shadcn toolbar/table/cards pattern from products. Keep the inline
status select, project-status badge, persisted filters, infinite sentinel,
delete flow and phone-default cards.

- [ ] **Step 2: Restyle the booking form**

Use `FieldGroup`/`Field`/`Input`/`Select`/`Textarea`/`Button` and cards.
Keep every field name, validation, date rule, source attribution and
payload unchanged.

- [ ] **Step 3: Restyle the detail actions and panels**

Use cards, tables, badges, dialogs and sheets for items, staff, checklist,
recipe, checklist template and invoice links. Keep all status transitions,
DP actions, stock effects and delete-impact checks.

- [ ] **Step 4: Verify**

Open the booking list, a detail page, new/edit form, item panel, staff
panel and checklist at 390 and 1440 px. Change no data; cancel dialogs.
Confirm the project-detail invoice summary still renders.

- [ ] **Step 5: Commit**

```bash
git add components/admin/BookingsView.tsx components/admin/BookingsTable.tsx components/admin/BookingCardList.tsx components/admin/BookingForm.tsx components/admin/BookingDetailActions.tsx components/admin/BookingItemsPanel.tsx components/admin/BookingStaffPanel.tsx components/admin/ChecklistPanel.tsx components/admin/ChecklistTemplatePanel.tsx app/admin/'(panel)'/bookings
git commit -m "feat: migrate booking surfaces to shadcn"
```

---

### Task 10: Item inventory surfaces

**Files:**
- Modify: `components/admin/ItemsView.tsx`,
  `components/admin/ItemsTable.tsx`,
  `components/admin/ItemCardList.tsx`
- Modify: `app/admin/(panel)/items/**`
- Test: typecheck/build; inventory list/detail smoke

**Interfaces:**
- Consumes: existing stock queries, low-stock rules and infinite list
- Produces: shadcn inventory list/cards with unchanged data and actions

- [ ] **Step 1: Restyle the item list**

Use the shadcn toolbar/table/cards pattern. Keep category/type filters,
low-stock badges, variant counts, infinite sentinel and delete flow.

- [ ] **Step 2: Restyle the item detail**

Use `Card`/`Table`/`Badge` for variants, stock quantities, purchase units
and history. Keep all links, labels and actions.

- [ ] **Step 3: Verify**

Check the list, low-stock state, a detail page and the variant table at
390 and 1440 px. Do not change stock.

- [ ] **Step 4: Commit**

```bash
git add components/admin/ItemsView.tsx components/admin/ItemsTable.tsx components/admin/ItemCardList.tsx app/admin/'(panel)'/items
git commit -m "feat: migrate inventory surfaces to shadcn"
```

---

### Task 11: Project surfaces

**Files:**
- Modify: `app/admin/(panel)/projects/page.tsx`,
  `app/admin/(panel)/projects/[id]/page.tsx`
- Test: typecheck/build; project list/detail smoke

**Interfaces:**
- Consumes: existing readiness rules, query-string filters, booking links
- Produces: shadcn project cards/rows with unchanged readiness semantics

- [ ] **Step 1: Restyle the project list**

Use the existing groups and filter links inside cards/rows. Keep the
blocker chips, dates, readiness rules and booking links unchanged.

- [ ] **Step 2: Restyle the project detail**

Use cards, badges and tables for the project summary, invoice lines,
checklist, staff and booking link. Do not add edit actions.

- [ ] **Step 3: Verify**

Check `horizon`, `ready` filters, the Terlewat group, empty states and a
project detail at 390 and 1440 px. Confirm the invoice summary matches.

- [ ] **Step 4: Commit**

```bash
git add app/admin/'(panel)'/projects
git commit -m "feat: migrate project views to shadcn"
```

---

### Task 12: Finance, reports, plans and purchases

**Files:**
- Modify: `components/admin/LedgerView.tsx`,
  `components/admin/BankAccountsPanel.tsx`,
  `components/admin/StaffPayActions.tsx`
- Modify: `app/admin/(panel)/ledger/page.tsx`,
  `app/admin/(panel)/report/page.tsx`,
  `app/admin/(panel)/plans/**`,
  `app/admin/(panel)/orders/**`
- Test: typecheck/build; read-only finance smoke

**Interfaces:**
- Consumes: existing ledger queries, report aggregate, plan/order flows
- Produces: shadcn finance/report/plan/order surfaces with unchanged totals

- [ ] **Step 1: Restyle the ledger and bank panel**

Use `Table`/`Card`/`Dialog`/`Select`/`Input` while keeping filters,
transaction directions, reversal rules and payment actions unchanged.

- [ ] **Step 2: Restyle reports and plans**

Use cards, tables and progress bars. Keep the report queries, plan
statuses, stock-coupling rules and action payloads unchanged.

- [ ] **Step 3: Restyle purchase orders**

Use tables/cards/forms/dialogs for orders and receipts. Keep status
transitions, quantities, costs and stock effects unchanged.

- [ ] **Step 4: Verify**

Open ledger, report, plans, plan detail, orders and order detail. Confirm
totals and empty states. Do not mutate financial data.

- [ ] **Step 5: Commit**

```bash
git add components/admin/LedgerView.tsx components/admin/BankAccountsPanel.tsx components/admin/StaffPayActions.tsx app/admin/'(panel)'/ledger/page.tsx app/admin/'(panel)'/report/page.tsx app/admin/'(panel)'/plans app/admin/'(panel)'/orders
git commit -m "feat: migrate finance and purchasing surfaces to shadcn"
```

---

### Task 13: Staff, settings, master data and cleanup

**Files:**
- Modify: `components/admin/StaffView.tsx`,
  `components/admin/CompanyProfileForm.tsx`,
  `components/admin/SocialMediaTypesView.tsx`,
  `components/admin/CategoriesView.tsx`,
  `components/admin/VendorsView.tsx`,
  `components/admin/SuppliersView.tsx`
- Modify: `app/admin/(panel)/staff/**`,
  `app/admin/(panel)/settings/page.tsx`,
  `app/admin/(panel)/social-media-types/page.tsx`,
  `app/admin/(panel)/categories/page.tsx`,
  `app/admin/(panel)/vendors/page.tsx`,
  `app/admin/(panel)/suppliers/page.tsx`
- Modify: `components/admin/ui.tsx` (remove unused styling exports only)
- Modify: `docs/DESIGN_TOKENS.md`, `docs/routes/README.md`,
  `docs/routes/admin/*`, `docs/superpowers/HANDOFF.md`
- Test: full typecheck/test/lint/build; final smoke

**Interfaces:**
- Consumes: all migrated primitives
- Produces: consistent remaining admin surfaces, cleaned compatibility
  layer and updated docs

- [ ] **Step 1: Restyle staff and payroll**

Use cards, tables, badges and dialogs for staff, payroll, base salary and
event rates. Keep the payment/ledger coupling unchanged.

- [ ] **Step 2: Restyle settings and master data**

Use `Card`/`Field`/`Input`/`Select`/`Button`/`Dialog` for company profile,
logo, bank accounts, social-media types, categories, vendors and suppliers.
Keep upload/compression and all CRUD payloads unchanged.

- [ ] **Step 3: Remove dead styling exports**

Search for remaining imports of `Card`, `Badge`, `btnPrimary`,
`btnSecondary`, `inputClass`, `labelClass`, `Breadcrumbs`, `EmptyState`,
`PageHeader` and `Skeleton` from `components/admin/ui.tsx`. Remove an
export only when no file imports it. Keep formatters.

- [ ] **Step 4: Update documentation**

Update the token/component mapping, the admin navigation docs (sidebar
sheet, removed `BottomNav`), the invoice docs (editor/preview) and the
handoff. Record that the public invoice is isolated and the public redesign
is still future work.

- [ ] **Step 5: Run the full verification**

```bash
npm run typecheck
npm test
npm run lint
npm run build
git diff --check
```

Manual: public routes and `/invoice/[token]` unchanged; admin shell at 390/
768/1440; dashboard; products; bookings; items; projects; invoice;
finance; settings. Check keyboard focus, no console/hydration errors and
no horizontal overflow.

- [ ] **Step 6: Commit**

```bash
git add components/admin app/admin docs
git commit -m "feat: complete shadcn admin migration and document the system"
```

---

## Final Verification Checklist

- [ ] `npm run typecheck` passes.
- [ ] `npm test` passes (68 tests, unless a task adds a focused test).
- [ ] `npm run lint` passes.
- [ ] `npm run build` passes.
- [ ] `git diff --check` passes.
- [ ] Public invoice `/invoice/[token]` is visually identical to the
  baseline and still prints correctly.
- [ ] Public landing/catalog/product/availability/offline/404 routes are
  visually unchanged apart from any accepted Tailwind 4 fixes.
- [ ] Admin shell works at 1440/1024/390 px; one mobile navigation surface.
- [ ] Product/booking/item infinite scroll works after filters and view
  switches.
- [ ] Invoice draft preview syncs with lines and never shows internal cost;
  issued invoice is read-only; public link prints correctly.
- [ ] No database writes, API contract changes or route changes were made.
