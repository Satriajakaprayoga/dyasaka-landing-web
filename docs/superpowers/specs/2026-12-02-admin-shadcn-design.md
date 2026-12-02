# Admin shadcn/ui adoption — Studio Admin visual language

| | |
| --- | --- |
| **Status** | Proposed — awaiting approval |
| **Date** | 2026-12-02 |
| **Area** | Admin shell, admin UI primitives, all admin pages; Tailwind 4 foundation |
| **Data** | No schema or API change |
| **Reference** | [Studio Admin by arhamkhnz](https://studio-admin.arhamkhnz.com/) |

## Intent

The admin works, but its UI is assembled from a local set of ad-hoc
primitives in `components/admin/ui.tsx` and page-specific markup. Buttons,
inputs, cards, badges, tables and modals drift between pages. The goal is a
consistent admin UI built on shadcn/ui, using Studio Admin as the visual
reference — not a copy of that template's demo screens or its data layer.

The public site will be redesigned separately. This work must leave its
behaviour and current appearance intact while it creates a Tailwind 4 +
shadcn foundation that the later public redesign can reuse.

This is a project, not a one-page change. It ships in phases so every step
can be reviewed against working admin flows.

## Goals

- Upgrade the project to Tailwind CSS 4 with shadcn/ui installed and
  documented.
- Adopt Studio Admin's visual language: light neutral shell, grouped
  collapsible sidebar, compact header, wider content area, card-based
  metrics, restrained tables and consistent form controls.
- Keep one set of admin primitives: `Button`, `Card`, `Badge`, `Input`,
  `Select`, `Textarea`, `Label`, `Table`, `Dialog`, `AlertDialog`,
  `DropdownMenu`, `Sidebar`, `Breadcrumb`, `Separator`, `Skeleton`,
  `Progress`, `Empty` and `Field`.
- Preserve every current admin flow: Supabase reads/writes, API routes,
  auth, filters, infinite scroll, form payloads, delete-impact checks and
  route URLs.
- Give the invoice manager a Studio Admin-style editor + preview layout
  without changing its booking-scoped lifecycle or ledger-derived totals.
- Keep the public site working on the new Tailwind version until its own
  redesign begins.
- Make the migration reviewable in phases, with the public site and the
  existing admin as the regression baseline.

## Non-goals

- Copying Studio Admin's dashboards, CRM/finance/analytics pages, landing
  page, auth flows or mock data.
- Creating a standalone invoice list/create route. Our invoice is created
  and managed from a booking; the template's create-invoice page is a
  layout reference, not a new feature.
- Adding Clerk, billing, organizations, RBAC, theme presets, dark-mode
  toggle, command palette, global search, notifications or a chart library.
- Adding invoice client selection, tax, discount, PDF generation or a
  drag-and-drop line-item dependency. Our invoice model has none of those
  concepts and this project does not introduce them.
- Replacing the current infinite-list hooks with TanStack Table, or the
  current form state with React Hook Form/Zod.
- Changing database tables, migrations, RLS policies, API contracts or
  route names.
- Redesigning the public site in this project. Only the Tailwind 4 upgrade
  and compatibility fixes are in scope there.
- Pixel-for-pixel parity with the template. Structure may differ where the
  existing admin's flows need it.
- A full icon sweep in the first phase. Existing icons remain until their
  page is migrated; new shadcn compositions use `lucide-react`.

## Current state (verified)

- Next.js `16.4.6`, React `19.3.1`, TypeScript `5.5`, Node `>=24`.
- Tailwind `3.4.4`; `tailwind.config.js` only sets
  `fontFamily.sans` to `var(--font-jakarta)`.
- `app/globals.css` uses the v3 `@tailwind` directives, global body colour
  `#1f2937`, page/balloon/confetti animations and an unlayered pink
  `:focus-visible` outline.
- `postcss.config.js` runs `tailwindcss` and `autoprefixer`.
- No `components.json`, no `components/ui`, no shadcn/Radix/CVA/
  `tailwind-merge`/`lucide-react` dependencies.
- The admin shell is `components/admin/AdminSidebar.tsx`: a fixed dark
  `bg-gray-900` sidebar with 14 links, a mobile top bar and `BottomNav`.
- `app/admin/(panel)/layout.tsx` wraps the panel in
  `max-w-5xl` with `px-4 pt-8`; tables are constrained by that width.
- `components/admin/ui.tsx` exports the current shared primitives:
  `Card`, `Skeleton`, `PageHeader`, `Badge`/status badges, `Breadcrumbs`,
  `BackLink`, `EmptyState`, `inputClass`, `labelClass`, `btnPrimary`,
  `btnSecondary`, and the date/money formatters. `ConfirmModal` is a
  separate component that consumes the same primitives.
- 37 `.tsx` files live under `components/admin`; 101 `.tsx` files exist
  under `app` and `components` in total.
- Invoice admin is `components/admin/InvoiceManager.tsx`, rendered at
  `/admin/bookings/[id]/invoice/[invoiceId]`. It is a stateful client
  component with draft, issued, paid and void states, and it saves through
  `/api/admin/invoices`. There is no standalone invoice list route; invoice
  links also appear on booking and project detail pages.
- `app/invoice/[token]/page.tsx` is the public, printable invoice. It
  imports `InvoiceStatusBadge`, `btnPrimary` and formatters from
  `components/admin/ui`, so it is a public compatibility surface even
  though the rest of the invoice admin lives under `app/admin`.
- Public pages use many explicit `bg-gray-*`, `text-gray-*`, `border-gray-*`
  and pink classes. The Tailwind upgrade must not silently re-style them.
- The template is Next.js 16, React 19, Tailwind 4, shadcn/ui with the
  `radix-nova` style, `lucide-react` icons and light neutral default theme.
  It uses TanStack Table, React Hook Form, Zod, Zustand and Recharts in its
  demo, but those are template implementation choices, not requirements for
  our admin.

## Approaches considered

1. **Big-bang rewrite of every admin page plus the Tailwind upgrade.**
   Rejected. The diff would be too large to review, every admin flow would
   break at once, and a public regression would be hard to attribute to the
   upgrade or to a page rewrite.
2. **Upgrade Tailwind 4 first, then migrate admin shell → dashboard →
   products → operational pages → finance/settings (chosen).** The toolchain
   risk is isolated from the UI migration, each phase has a working
   baseline, and the public site can be checked immediately after the
   upgrade.
3. **Stay on Tailwind 3 and backport Studio Admin to v3 components.**
   Rejected after the scope decision: the public site will be redesigned and
   the template is Tailwind 4. Backporting would leave the project on an
   older shadcn path and create a second migration later.
4. **Use shadcn only for new pages, leave existing admin pages alone.**
   Rejected. It would preserve the inconsistency this work exists to remove.

## Constraints

- Tailwind 4 targets Safari 16.4+, Chrome 111+ and Firefox 128+. The project
  already requires a modern Next runtime; we accept these browser targets.
- The shadcn CLI writes `components.json`, `lib/utils.ts`, CSS variables and
  component files. `app/globals.css` contains custom animations and focus
  styles that must survive initialization.
- `components/admin/ui.tsx` is imported by 30 files. Replacing its API in
  one step would create a large, risky diff; it becomes a compatibility
  layer during the migration.
- Admin forms are controlled with local state and submit through existing
  API routes. shadcn inputs must remain drop-in controls, not a new form
  library.
- The admin runs against the linked Supabase project. Verification must be
  read-only unless a disposable local fixture is added; this project adds
  no fixtures.
- The public site remains on its current visual design for now. Any global
  token that changes public colours must be checked against the public
  routes.
- The public invoice imports admin UI wrappers. Before those wrappers
  change, isolate the public invoice from the admin compatibility layer so
  the customer-facing document cannot drift with admin styling.

## Foundation — Tailwind 4 and shadcn

### 1. Branch and baseline

- Implement on a dedicated branch, e.g. `feat/admin-shadcn`.
- Record the current public and admin screens at 390 px, 768 px and
  1440 px before the upgrade. These are the comparison baseline.
- Keep the Tailwind upgrade and the admin shell as separate commits.

### 2. Tailwind 4 upgrade

Use the official upgrade tool on the branch:

```bash
npx @tailwindcss/upgrade
```

Then review the diff by hand. The expected structural changes:

- `postcss.config.js` switches to `@tailwindcss/postcss`; `autoprefixer`
  is removed.
- `app/globals.css` imports Tailwind with `@import "tailwindcss";` instead
  of the three `@tailwind` directives.
- `tailwind.config.js` is removed after its only setting, the Jakarta font,
  is moved into the CSS theme.
- Deprecated/renamed utilities are updated by the tool (`shadow-sm` →
  `shadow-xs`, `shadow` → `shadow-sm`, `rounded` → `rounded-sm`,
  `outline-none` → `outline-hidden`, `ring` → `ring-3`, `bg-gradient-*` →
  `bg-linear-*`, and similar). The diff is reviewed rather than trusted
  blindly.
- `tailwindcss`, `@tailwindcss/postcss` and `tw-animate-css` are the
  Tailwind dependencies. `postcss` remains for the Next toolchain.

Add a small compatibility base so the unredesigned public site keeps its v3
defaults:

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

`--border` is set to the neutral border value that matches the current
`gray-200` appearance. This preserves the public site while giving shadcn
the semantic token it expects.

### 3. shadcn initialization

Initialize with the Radix-based Nova preset so component APIs match the
template's `radix-nova` style:

```bash
npx shadcn@latest init --base radix --preset nova
```

The generated configuration uses:

- RSC: yes
- TypeScript: yes
- CSS variables: yes
- aliases: `@/components`, `@/components/ui`, `@/lib/utils`,
  `@/lib`, `@/hooks`
- icon library: `lucide`

The CLI may rewrite `app/globals.css`. Merge rather than overwrite: keep the
existing `page-in`, balloon, confetti and reduced-motion rules, and keep the
unlayered pink focus outline. Add the shadcn `:root`, `.dark` and
`@theme inline` blocks around them.

Proposed token shape (values can be tuned during implementation):

```css
@import "tailwindcss";
@import "tw-animate-css";

@theme inline {
  --font-sans: var(--font-jakarta);
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-sidebar: var(--sidebar);
  --color-sidebar-foreground: var(--sidebar-foreground);
  --color-sidebar-accent: var(--sidebar-accent);
  --color-sidebar-border: var(--sidebar-border);
  --color-success: var(--success);
  --color-warning: var(--warning);
  --color-info: var(--info);
}

:root {
  --radius: 0.625rem;
  --background: oklch(0.985 0 0);
  --foreground: oklch(0.21 0.02 260);
  --card: oklch(1 0 0);
  --card-foreground: var(--foreground);
  --primary: oklch(0.205 0 0);
  --primary-foreground: oklch(0.985 0 0);
  --muted: oklch(0.97 0 0);
  --muted-foreground: oklch(0.556 0 0);
  --border: oklch(0.922 0 0);
  --input: oklch(0.922 0 0);
  --ring: oklch(0.708 0 0);
  --sidebar: oklch(1 0 0);
  --sidebar-foreground: var(--foreground);
  --sidebar-accent: oklch(0.97 0 0);
  --sidebar-border: var(--border);
  --success: oklch(0.527 0.154 150.069);
  --warning: oklch(0.681 0.162 75.834);
  --info: oklch(0.546 0.245 262.881);
}
```

- The admin uses a light page background and white cards. The sidebar is
  light, not the current dark `gray-900`.
- The primary action colour is neutral near-black, matching Studio Admin's
  default theme. Pink remains the public-brand accent and the global focus
  ring; the admin does not introduce a second brand colour.
- Plus Jakarta Sans stays the site font. The template's Geist is not adopted.
  Move `jakarta.variable` to `<html>` (or define `--font-sans` on the body)
  so `--font-sans: var(--font-jakarta)` resolves; keep `font-sans` on the
  body. The rendered font must not change.
- Dark mode is not enabled in this project; the `.dark` token block can be
  generated but no toggle is added.

### 4. Initial component set

Add only the components the migration actually uses:

```bash
npx shadcn@latest add button card badge input label textarea select table \
  skeleton separator breadcrumb sidebar sheet dropdown-menu dialog \
  alert-dialog progress empty field input-group toggle-group tooltip
```

- `Sidebar` brings the mobile `Sheet` behaviour.
- `Field`/`FieldGroup` are used for new form layouts.
- `InputGroup` is used for search fields.
- `ToggleGroup` replaces the products table/card toggle when that page is
  migrated.
- `Tooltip` is used for icon-only buttons in the shell and tables.
- No `chart`, `command`, `sonner`, `drawer`, `calendar`, `form` or
  `data-table` component is added in this project.

### 5. Compatibility layer

`components/admin/ui.tsx` keeps its exported names so the existing 30
importing files continue to compile while pages are migrated:

| Existing export | New implementation |
| --- | --- |
| `Card` | shadcn `Card` composition, or a thin wrapper |
| `Badge`, status badges | shadcn `Badge` with semantic `success`/`warning`/`info`/`destructive` variants |
| `btnPrimary`, `btnSecondary` | `buttonVariants({ variant: "default" \| "outline" })` |
| `inputClass` | shadcn-compatible control classes until the page uses `Input` |
| `labelClass` | shadcn-compatible label classes until the page uses `Label` |
| `Breadcrumbs` | shadcn `Breadcrumb` markup |
| `EmptyState` | shadcn `Empty` |
| `Skeleton` | shadcn `Skeleton` |
| `PageHeader` | composed header using tokens and the existing API |
| `ConfirmModal` | keep the component and its impact logic; restyle its surface with `Dialog` |
| `formatDate`, `formatDateTime`, `formatRupiah` | unchanged |

The compatibility layer is temporary. When a page is migrated, its imports
move to `@/components/ui/*`; once no page uses a styling export, that export
is removed. Formatters stay.

#### Public invoice isolation

`app/invoice/[token]/page.tsx` is customer-facing and must not inherit the
admin restyle. Before `InvoiceStatusBadge` or `btnPrimary` changes, move the
public invoice to a small public-only component (same badge markup and same
button classes as today) or inline those classes in the public page. The
public invoice then stops importing the evolving admin compatibility layer.
Its data path, RPC, print CSS and copy stay untouched.

This is a compatibility refactor, not a visual redesign. The rendered
public invoice must be identical before and after.

## Admin shell

### Layout

`app/admin/(panel)/layout.tsx` becomes:

```text
SidebarProvider
├── AdminSidebar (light, grouped, collapsible to icons)
└── SidebarInset
    ├── AdminHeader (sidebar trigger, breadcrumb/section label, site link)
    └── main (max-w-screen-2xl, px-4/md:px-6, py-4/md:py-6)
        └── PageTransition
```

- Replace `max-w-5xl` with `max-w-screen-2xl`; wide tables get the room they
  need without becoming edge-to-edge on ultrawide displays.
- Keep the server-side `company_profile.logo_url` read on the layout. The
  logo/fallback logic moves into the shadcn sidebar header.
- Keep `PageTransition`; its animation is unchanged.

### Sidebar groups

Use the existing 14 destinations, grouped for scanning:

| Group | Items |
| --- | --- |
| **Operasional** | Dashboard, Booking, Project |
| **Katalog** | Produk, Inventori, Vendor, Supplier |
| **Keuangan** | Kas, Laporan, Rencana, Pembelian |
| **Tim & Sistem** | Staff, Tipe Sosial Media, Pengaturan |

- Active state uses `SidebarMenuButton isActive`, matching `/admin` exactly
  and `startsWith` for the rest.
- Collapse-to-icon on desktop; `SidebarTrigger` toggles it.
- On mobile, the shadcn `Sidebar` opens as a `Sheet`; `BottomNav` is removed
  from the shell. This is intentional: one navigation surface replaces the
  duplicate top bar + bottom nav + drawer.
- Footer keeps **Lihat Situs** and **Keluar**. A full account dropdown is
  optional; no new user-profile feature is introduced.
- The sidebar header shows the uploaded company logo when present, otherwise
  the existing 🎈 fallback, plus “Dyasaka Admin”.

### Header

- 48 px high, bottom border, sticky on scroll.
- Left: `SidebarTrigger`, vertical `Separator`, a compact section label or
  breadcrumb.
- Right: a compact **Lihat Situs** link. Logout stays in the sidebar
  footer, so the header and footer do not duplicate the same action.
- No global search, notifications, theme switcher or layout customizer.
- Page-specific `PageHeader` stays inside the page; the header does not
  duplicate page titles.

```text
┌ sidebar ─────┬ header ──────────────────────┐
│ logo         │ ☰  Admin             Situs  │
│ Operasional  ├──────────────────────────────┤
│  Dashboard   │ Judul halaman       + Aksi   │
│  Booking     │ [Metrik] [Metrik] [Metrik]   │
│  Project     │ Toolbar / filter             │
│ Katalog      │ Tabel atau kartu             │
│  Produk      │                              │
│  Inventori   │                              │
└──────────────┴──────────────────────────────┘
```

## Page migration

### Phase 1 — dashboard, products list and login

**Dashboard**

- `PageHeader` with title, subtitle and two actions (Produk, Booking).
- Four metric cards in `grid-cols-2 @xl/main:grid-cols-4`:
  Produk, Booking Pending, Booking Confirmed, Kategori.
- Each card: muted icon tile, large tabular number, label, optional short
  description. Do not invent trend percentages; the current queries only
  return counts.
- **Sumber Booking** becomes a card with `Progress` bars and the existing
  UTM details disclosure.
- **Booking Mendatang** becomes a card with the existing date tile, name,
  customer and status badge.
- **Perlu Persiapan**, **Barang Keluar**, **Stok Menipis**, **Perlu Dipesan**
  become two-column cards with `Empty` states. Row links, counts and query
  logic are unchanged.
- Keep the existing Suspense boundaries and skeletons; restyle the skeleton
  shapes with `Skeleton`.

**Products list**

- Header + primary **Tambah Produk** action.
- Toolbar: `InputGroup` search, category `Select`, status `Select`, count,
  and a `ToggleGroup` for table/card view. The phone default remains cards.
- Table: shadcn `Table` with sticky header, border rows, cover image,
  category, price/margin, status badges and a row action menu.
- Cards: shadcn `Card` with cover, title, category, status/vendor badges,
  price/margin and the existing recipe disclosure.
- Keep `ProductsView`, `useInfiniteProducts`, `usePersistentFilters`,
  `useInfiniteSentinel`, the filter keys and the delete-impact flow. The
  sentinel stays after the active view.
- Delete uses the existing `ConfirmModal` logic; its surface is restyled,
  not rewritten.
- The product add/edit **form** is not in Phase 1. It follows in Phase 2 so
  the list pilot can be reviewed first.
- `/admin/login` uses the same card, field, button and error tokens. The
  sign-in logic, redirect and session handling do not change.

### Phase 2 — forms and operational pages

- `ProductForm`, `BookingForm`, `ItemForm` and the detail panels use
  `FieldGroup`/`Field`, `Input`, `Textarea`, `Select`, `Button` and `Card`.
- Forms keep local state, validation messages, upload/compression logic,
  API payloads and redirects.
- Products form: source `ToggleGroup`/radio cards, image thumbnails,
  social-link editor, margin preview.
- Bookings: list, detail, edit/new, invoice manager (details below),
  items, staff, checklist, recipe, checklist template. Invoice summaries
  and status badges on booking/project detail pages are migrated in the
  same pass.
- Items: list, detail, variants, stock history.
- Projects: board/list, filters, blocker chips.
- Tables use shadcn `Table`; destructive confirmations use `Dialog` or
  `AlertDialog` while preserving async impact checks.
- This is the largest phase; split commits by page family.

### Phase 3 — finance, settings and master data

- Ledger, report, plans, orders, staff, settings, social-media types,
  categories, vendors and suppliers.
- Replace remaining `Card`/`Badge`/`inputClass`/`btn*` usages with shadcn
  primitives.
- Keep all report queries, money formatting and settings uploads
  unchanged. Public invoice print styles are untouched by this phase.
- After this phase, remove unused styling exports from
  `components/admin/ui.tsx`; keep formatters and any genuinely shared
  helpers.

### Invoice manager (Phase 2)

This section expands the invoice work listed in Phase 2; it runs before
the Phase 3 work. The template's invoice page is a create-invoice demo
with a client selector, tax/discount adjustments, drag-sortable items and
a PDF/print preview. Our invoice is booking-scoped and has a lifecycle:
draft → issued → paid/void, with payments recorded in the ledger. Only the
parts that map to our model are adopted.

| Template pattern | Our decision |
| --- | --- |
| Two-column editor + live preview | Adopt on `xl` screens: editor left, sticky paper-like preview right. On smaller screens the preview follows the editor; no horizontal squeeze |
| Invoice items with description, qty, unit price, line total | Adopt, using the existing `lines` state and `save-lines` payload |
| Add item / remove item | Adopt. Keep the existing catalog/vendor picker and `cost_snapshot` field in the editor only |
| Drag-to-reorder items | Not adopted in this project. It adds a drag dependency and our current flow has no reorder requirement; the existing stored order is preserved |
| Client selector | Not adopted. The invoice already belongs to a booking; bill-to data comes from the booking and the stored snapshot |
| Tax / discount adjustments | Not adopted. The schema has no tax or discount fields; do not invent them |
| Save as Draft / Send Invoice | Map to the existing **Simpan Draft** and **Terbitkan** actions, including the existing confirmation and validation rules |
| Print / Download PDF | Not adopted as a new PDF path. The existing public invoice page owns printing; the admin preview opens that page in a new tab when the existing public-link panel is available. Drafts have no public print link |
| Payment panel | Keep our issued-invoice payment form (amount, date, ledger note, balance), restyled as a card |
| Public link / WhatsApp | Keep the existing copy-link and WhatsApp actions |

#### Invoice screen

The route's current `max-w-4xl` wrapper becomes the admin content width.
On `xl` screens use a grid like
`grid-cols-[minmax(0,1fr)_minmax(340px,0.75fr)]`; the preview column is
sticky below the header. On smaller screens the preview follows the
editor as a normal card.

```text
┌ editor ──────────────────────┬ preview ──────────────┐
│ Invoice DP · INV-2026-001    │ [company header]      │
│ [status]                     │ [bill to]             │
│                              │ [items table]         │
│ Invoice Items       + Baris  │ Subtotal / Total      │
│ [desc] [qty] [price] [total] │ Dibayar / Sisa        │
│ [desc] [qty] [price] [total] │ [bank / notes]        │
│                              │                       │
│ Jatuh tempo / Bank / Catatan │ [Buka invoice publik] │
│ [Simpan Draft] [Terbitkan]   │                       │
└──────────────────────────────┴───────────────────────┘
```

- **Draft:** the editor is live; the preview recomputes from local lines,
  due date, bank and notes. Dirty state and validation stay as they are.
  The preview carries a **Draft** marker and no public print link.
- **Issued/paid:** the editor becomes read-only document details; the
  preview uses stored `invoice_items`. The payment panel and public-link
  actions follow the existing per-status logic exactly as today.
- **Void:** show the existing replacement notice and the link back to the
  booking; no editing.
- The preview never shows `cost_snapshot`, `vendor_price` or any internal
  margin. It shows only customer-facing fields.
- The preview uses data already loaded by the route: the invoice snapshots
  (`company_name_snapshot`, `customer_name_snapshot`, `phone_snapshot`,
  `event_address_snapshot`, `event_date_snapshot`, `bank_account_snapshot`),
  the booking and the invoice items. No new query is needed.
- For a draft, compute subtotal/total from the local `parsedLines`; do not
  show the stale stored total. For issued/paid, use the stored invoice and
  `invoice_items`.
- The public invoice page (`app/invoice/[token]`) is not migrated in this
  project. It is isolated from the admin wrappers before they change, so its
  markup and print output stay intact.
- The admin route and data query stay the same:
  `/admin/bookings/[id]/invoice/[invoiceId]`.

## Data and behaviour invariants

These must not change in any phase:

- Supabase clients, queries, RPC calls, RLS assumptions and auth guards.
- API routes under `app/api/admin/*` and their request/response shapes.
- Database schema, migrations, policies and storage buckets.
- `lib/types.ts`, `lib/date.ts`, `lib/units.ts`, social-embed validation and
  money/date formatters.
- `useInfiniteList`, `useInfiniteProducts`, `useAdminViewMode`,
  `useInfiniteSentinel`, `usePersistentFilters` and their storage keys.
- Product delete impact checks, booking status updates, DP actions, invoice
  mutations and all existing confirmation steps.
- Invoice numbering, snapshots, DP/final rules, ledger-derived paid/balance
  and the public invoice RPC path.
- Route URLs and link destinations.
- Labels, `aria-label`s, keyboard focus and the pink global focus outline.
- Public site queries and rendering.

## Accessibility

- Every icon-only button keeps a visible `aria-label` and a tooltip where
  useful.
- `Dialog`/`AlertDialog` always include a title; `Sheet` always includes a
  title.
- `Field` uses `data-invalid` and `aria-invalid` for validation.
- `SidebarTrigger` and collapse controls expose an accessible label.
- Focus remains visible on the light shell; the global pink outline is
  retained.
- Tables keep semantic `<table>` markup, header cells and row link labels.
- Mobile touch targets stay at least 44 px for primary row actions.

## Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| Tailwind 4 changes public appearance (border, ring, shadow, placeholder) | Compatibility base; upgrade committed separately; visual check of every public route before admin work |
| shadcn CLI overwrites custom global CSS | Init on a branch; merge tokens into existing CSS; diff review |
| 30 files import `components/admin/ui.tsx` | Keep the compatibility layer; migrate imports page by page |
| Infinite scroll breaks after layout changes | Keep sentinel after the active view; test search, filter, view switch and scroll |
| Sidebar/Sheet focus and scroll issues | Use shadcn primitives as generated; test keyboard and mobile |
| Sticky table headers inside new cards | Use `overflow-x-auto` on the card and `sticky top-0` on the header; test 390/768/1440 |
| Forms accidentally change payloads | No form-library migration; only replace controls and wrappers |
| Jakarta font variable no longer resolves under `@theme` | Move the next/font variable to `<html>` or define the font on body; visually compare headings and body copy |
| Public invoice imports admin UI wrappers | Isolate it behind public-only badge/button markup before changing `ui.tsx`; visually check `/invoice/[token]` before and after Phase 1 |
| Invoice preview diverges from the customer document | Preview is a read-only admin surface; the public invoice remains the source of truth for printed output |
| PWA serves stale CSS after upgrade | Hard reload / clear service worker during verification; check the offline route |
| Large diff hides regressions | Phase commits; typecheck, tests, build and visual smoke after each phase |

## Verification

Automated, after every phase:

```bash
npm run typecheck
npm test
npm run lint
npm run build
git diff --check
```

Manual, after the Tailwind upgrade and after each relevant phase:

- Public: `/`, `/catalog`, a product detail page, `/availability`, the
  public invoice `/invoice/[token]`, `/offline`, 404. Compare against the
  recorded baseline at 390, 768 and 1440 px. No horizontal overflow, no
  missing borders/shadows, no broken focus outlines.
- Admin login at `/admin/login`; then `/admin`, `/admin/products`,
  `/admin/bookings`, `/admin/items`, `/admin/projects`.
- Sidebar: active state, collapse-to-icon, mobile sheet, footer links,
  logout. No duplicate mobile navigation.
- Dashboard: counts match the current queries; empty states render.
- Products: search, category/status filters, table/card toggle, infinite
  scroll, open edit, open delete dialog and cancel. Do not confirm a delete
  against the linked project.
- Invoice (Phase 2): draft editor and preview stay in sync; adding/removing
  a line updates totals; internal cost is absent from the preview; issued
  invoice is read-only; payment panel and public link still work. Open the
  public invoice from the preview and cancel all dialogs without mutating
  the linked booking.
- Browser console: no hydration, missing-component or focus errors.
- Keyboard: tab through the shell, sidebar, toolbar, table actions and
  dialogs.

Because the linked Supabase project is shared, manual checks are read-only
unless a disposable local fixture is added. No database writes are part of
this project.

## Documentation

- This design doc.
- Update `docs/DESIGN_TOKENS.md` with the Tailwind 4 token names and the
  admin component mapping.
- Update `docs/routes/admin/dashboard.md`, `docs/routes/README.md` and the
  affected admin route docs when their structure changes. The navigation
  docs must describe the new sidebar/sheet behaviour and the removed
  `BottomNav`.
- Note the removal of `tailwind.config.js` and the new `components.json` in
  the repository handoff.
- Record any public visual changes from the Tailwind upgrade as follow-up
  work for the public redesign, not as part of this project.

## Open decisions left to the builder

- Exact Indonesian sidebar group labels (`Tim & Sistem` may become
  `Tim & Pengaturan` if it reads better).
- Whether the header shows a breadcrumb or only a section label. Default:
  section label, because pages already render their own breadcrumbs.
- Whether a compact account dropdown replaces the plain logout action in the
  sidebar footer. Default: keep the plain action; no profile feature.
- Whether `ConfirmModal` becomes `Dialog` or `AlertDialog`. Default:
  `Dialog` for the impact list, `AlertDialog` for simple confirmations.
- Whether the invoice preview is a dedicated admin component or a shared
  paper component with the public invoice. Default: a dedicated admin
  preview, so the public print path is not put at risk in this project.
- Whether line-item reordering is needed later. Default: no drag/drop in
  this project; preserve the current order.
- Exact neutral token values; they are tuned against the recorded baseline,
  not copied blindly from the template.
- Whether category/vendor/supplier pages need a table on desktop. Default:
  keep their current list structure, only restyle it.
