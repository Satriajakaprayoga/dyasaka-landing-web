# Design Tokens — Manual Execution Guide

**Status**: Manual process (no automated token generator yet).  
**Scope**: Colors and values that flow from Supabase into the UI.  
**Last reviewed**: 2026-12-03 (admin shadcn migration).

---

## 1. Admin UI Tokens & Status Mapping

The admin panel is built on shadcn/ui (Radix + Tailwind 4) with the
`nova` preset. Screens use semantic tokens instead of raw palette
classes, so light-mode contrast and hover states stay consistent:

| Token | Used for |
| --- | --- |
| `bg-background` / `text-foreground` | Page and card surfaces, primary text |
| `bg-muted` / `text-muted-foreground` | App shell background, secondary text, table headers |
| `border-border` / `border-input` | Dividers, card and control borders |
| `bg-primary` / `text-primary-foreground` | Primary buttons, selected filters and toggles |
| `bg-destructive` / `text-destructive` | Destructive actions and error copy |
| `ring-ring` | Focus rings |

Admin primitives live in `components/ui/*` (shadcn) and are re-exported
through `components/admin/ui.tsx` (compatibility layer: `Card`, `Badge`,
`Breadcrumbs`, `PageHeader`, `EmptyState`, skeletons and the
`inputClass` / `labelClass` / `btnPrimary` / `btnSecondary` helpers).
Do not add raw `bg-gray-*` or `text-gray-*` classes to admin screens;
use the tokens above.

Feature cards use the standard `PanelHeader` (`title`, short
`description`, optional `actions`) inside a plain `<Card>`, with the body
wrapped in `<div className="p-4">` (or `p-4 sm:p-5`). The header has a
bottom border and shows the title, a short description under it, and
actions or counters on the right. Use this structure for every feature
card.

Status badges use the `Badge` component with a semantic `tone`, which
maps to a shadcn badge variant:

| Tone | shadcn variant | Meaning |
| --- | --- | --- |
| `gray` | `secondary` | Draft / not started / neutral |
| `blue` | `info` | Issued, approved, in progress on the happy path |
| `green` | `success` | Done, paid, received, ready |
| `amber` | `warning` | Pending, partial, needs attention |
| `red` | `destructive` | Cancelled, void, blocking |

Per-status labels and tones are defined next to the badge helpers in
`components/admin/ui.tsx`:

| Status Type | Value → tone |
| --- | --- |
| **BookingStatus** | `pending` amber · `confirmed` green · `done` blue · `cancelled` red |
| **ProjectStatus** | `not_started` gray · `preparing` amber · `ready` blue · `in_progress` green · `returning` amber · `completed` blue |
| **RentalStatus** | `reserved` gray · `checked_out` amber · `returned` green |
| **InvoiceStatus** | `draft` gray · `issued` blue · `paid` green · `void` red |
| **PlanStatus** | `draft` gray · `approved` blue · `in_progress` amber · `done` green · `cancelled` red |
| **PlanType** | all values gray |
| **PurchaseOrderStatus** | `draft` gray · `ordered` blue · `partially_received` amber · `received` green · `cancelled` red |
| **ChecklistStatus** | rendered inline in `ChecklistPanel` with the same tones (pending amber, in_stock green, need_order amber, done green) |
| **BookingStaffStatus** | rendered inline in `BookingStaffPanel` (planned gray, confirmed green, cancelled red) |

### How to manually update a status color

1. **Add/modify the type** in `lib/types.ts` (if new status).
2. **Update the map** in `components/admin/ui.tsx` (label + tone) or the
   inline map in the panel that renders it.
3. **Pick a tone**, not a color class — the tone carries the light-mode
   background, text and ring.
4. **Run verification**: `npm run typecheck && npm run lint && npm test && npm run build`.

---

## 2. Product Color Attribute (Supabase JSONB)

Products store a free-form `attributes` JSONB column in Supabase. One common key is `"color"`. The UI reads this value and applies a matching Tailwind color.

### Current convention (informal, enforced by code review)

| Supabase `attributes.color` value | Tailwind class | Example |
| --- | --- | --- |
| `red` | `bg-red-500` | Product card with red variant |
| `pink` | `bg-pink-500` | |
| `purple` | `bg-purple-500` | |
| `deep-purple` | `bg-purple-600` | |
| `indigo` | `bg-indigo-500` | |
| `blue` | `bg-blue-500` | |
| `light-blue` | `bg-blue-100` | |
| `cyan` | `bg-cyan-500` | |
| `teal` | `bg-teal-500` | |
| `green` | `bg-green-500` | |
| `light-green` | `bg-green-100` | |
| `lime` | `bg-lime-500` | |
| `yellow` | `bg-yellow-500` | |
| `amber` | `bg-amber-500` | |
| `orange` | `bg-orange-500` | |
| `deep-orange` | `bg-orange-600` | |
| `brown` | `bg-brown-500` | |
| `grey` | `bg-gray-500` | |
| `blue-grey` | `bg-gray-500` | |

### How to manually add a new product color

1. **Decide on the canonical name** (keep it short, no spaces; use `kebab-case` if multiple words).
2. **Add the mapping** to the table above.
3. **Find where product colors are rendered** (typically `components/landing/ProductCard.tsx` or admin product forms).
4. **Add a switch / mapping object** that maps the color string to a Tailwind class. Example pattern:

   ```tsx
   // In the component that renders the product color badge:
   const colorMap: Record<string, string> = {
     red: "bg-red-500",
     pink: "bg-pink-500",
     // ... other colors
     mynewcolor: "bg-orange-500", // newly added
   };

   const badgeClass = colorMap[product.attributes?.color ?? "grey"] || "bg-gray-300";
   ```

5. **Run verification**: `npm test && npm run build`.

---

## 3. Manual Token Refresh Checklist

Run this checklist whenever a status type is added/changed or a new product color is introduced:

- [ ] **Type check**: `npm run typecheck` — no new TypeScript errors.
- [ ] **Lint**: `npm run lint` — no new ESLint errors (the 6 pre-existing `setState-in-effect` warnings are acceptable).
- [ ] **Tests**: `npm test` — all 68 unit tests pass.
- [ ] **Build**: `npm run build` — succeeds, `/robots.txt` and `/sitemap.xml` generated.
- [ ] **Audit**: `npm audit --omit=dev` — 0 vulnerabilities (production deps only).
- [ ] **DB migration** (if schema changed): migrate Supabase migration file and regenerate types with `supabase gen types`.

---

## 4. Known Limitations

- **No automated generator** — all mappings are maintained manually in this document and the badge maps in `components/admin/ui.tsx`.  
- **Product color** is stored as a free‑form string in Supabase `attributes`; there is no enforced enum. This means any string can appear at runtime, so the `colorMap` default falls back to `bg-gray-300`.
- **Status types** are exhaustive TypeScript unions, so a new value will cause a compile error until it is added to the table above.

---
*This document is executed manually. To update a token, follow the steps in sections 1–3, then re‑run the verification checklist.*