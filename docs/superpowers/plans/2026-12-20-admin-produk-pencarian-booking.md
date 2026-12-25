# Admin Product Search and Booking Link Implementation Plan

> **For agentic workers:** Use this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let admins add categories, prevent duplicate product names within a category, search and compare products, and copy a product booking link.

**Architecture:** Add a shared product-name comparison helper, then use it in the authenticated products API for name checks and save validation. Extend the existing `ProductForm` with category creation, category-scoped product search, and a copy-link action on edit; keep the existing public product page and booking flow.

**Tech Stack:** Next.js 16, React 19, TypeScript, Supabase, and the existing shadcn dialog components. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-20-admin-produk-pencarian-booking-design.md`

## Global Constraints

- Do not create a public page or change the existing booking flow.
- Do not create product relationships; the search modal only displays products for comparison.
- Do not add third-party services, packages, or a database migration.
- Keep the existing WhatsApp inquiry and follow-up actions.
- Use the existing categories POST API and product list API patterns.

## Review Focus

- Product names that differ only by case or extra surrounding spaces count as duplicates; pin this in the helper test.
- Editing a product must not flag its unchanged name as a duplicate; pin this in the helper test.
- POST and PATCH must reject a duplicate in the same category, but allow the same name in another category; verify both API branches in code review and focused checks.
- A stale name-check response must not mark a newer input value as duplicate; keep the displayed check tied to the value and category that were checked.
- Clipboard errors must show a useful message, and product search results must show the first product photo when available plus name, category, and price; verify in the UI review.

---

### Task 1: Product Name Validation

**Files:**
- Create: `lib/product-name.ts`
- Create: `lib/product-name.test.ts`
- Modify: `app/api/admin/products/route.ts`

**Interfaces:**
- Produces: `normalizeProductName(name: string): string` and `isDuplicateProductName(name: string, products: { id: string; name: string }[], excludeId?: string): boolean`.
- The products API uses the helper for `GET ?check_name=...&category=...&exclude_id=...`, `POST`, and `PATCH`.

- [ ] **Step 1: Add helper tests**

Test that trim and case differences match, a different name does not match, and `excludeId` ignores the product being edited.

- [ ] **Step 2: Run the focused test and confirm it fails**

Run: `node --test lib/product-name.test.ts`
Expected: the test fails because the helper does not exist yet.

- [ ] **Step 3: Implement the name helper**

Normalize by trimming and lowercasing. Compare names within the supplied category rows, excluding `excludeId` when present.

- [ ] **Step 4: Add authenticated duplicate checks to the products API**

For `GET` with `check_name`, require a category and name, fetch only `id,name` for that category, and return `{ exists }`. For `POST`, check before insert. For `PATCH`, load the current category/name when needed, compute the effective values, and check before update. Return HTTP 409 with a clear Indonesian error when a duplicate exists. Do not include the current product in the PATCH comparison.

- [ ] **Step 5: Run the focused helper test**

Run: `node --test lib/product-name.test.ts`
Expected: all product-name helper tests pass.

### Task 2: Category Creation and Product Search in ProductForm

**Files:**
- Modify: `components/admin/ProductForm.tsx`

**Interfaces:**
- Uses the existing `POST /api/admin/categories` and `GET /api/admin/products` endpoints.
- Search uses `category`, `search`, `page=1`, and `limit=50`; display each returned item's name, category name, first photo by `sort_order`, and price. Search is read-only and does not save a product link.

- [ ] **Step 1: Add category-modal controls and state**

Add a button beside the category selector, a dialog with a category-name field, and a submit action. On success, add the returned category to the local list, select it, and close the dialog. Show the API error in the dialog on failure.

- [ ] **Step 2: Require a category before product name entry**

Disable the product-name input until `category_id` is set. Show a short note that a category is required first. Clear the duplicate-check result when the category changes.

- [ ] **Step 3: Add the category-scoped search and compare dialog**

Show a search button only when a category is selected. Fetch matching products for that category and render name, category, first photo (or a no-photo placeholder), and price. Do not add selection, relationship, or mutation behavior. Show loading, empty, and request-error states.

- [ ] **Step 4: Run the project typecheck**

Run: `npm run typecheck`
Expected: no TypeScript errors.

### Task 3: Form Name Checks and Booking-Link Copy

**Files:**
- Modify: `components/admin/ProductForm.tsx`

**Interfaces:**
- Uses `GET /api/admin/products?check_name=<name>&category=<categoryId>&exclude_id=<productId>` for blur checks.
- Uses the existing `product.id` prop to build `${window.location.origin}/product/${product.id}` on edit.

- [ ] **Step 1: Check names when the field loses focus**

Call the check endpoint on blur when both category and trimmed name exist. Include the current product id on edit. Show an inline duplicate or request error. Ignore responses if the field value or selected category changed after the request started. Block submit when the latest result is a duplicate; the API remains the final check on save.

- [ ] **Step 2: Add copy-booking-link action for edits**

Show a copy button only when `product` exists. Copy the public product URL with the Clipboard API. Give a success message when copied and a clear error message if copying fails. The public page already opens the booking form.

- [ ] **Step 3: Run the focused product-name test and typecheck**

Run: `node --test lib/product-name.test.ts && npm run typecheck`
Expected: helper tests pass and TypeScript reports no errors.

## Self-Review

All design items map to tasks: category modal and required category (Task 2), name checking on blur and save (Tasks 1 and 3), read-only category-scoped product comparison (Task 2), and edit-page product link copy (Task 3). No public booking changes, product relationships, migration, or new service are included. POST/PATCH use the same normalization helper and exclude the edited product; the client check is tied to the input and category values captured when it starts. The selected approach does not add a database unique constraint, so simultaneous concurrent saves remain a database race as recorded in the approved design.
