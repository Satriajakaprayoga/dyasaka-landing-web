# Admin Brand Logo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the uploaded `company_profile.logo_url` in the admin sidebar/mobile header and route loading screens, falling back to the existing 🎈 / balloon SVG when no logo is set.

**Architecture:** The admin layout and both loading boundaries read the single public `company_profile` row server-side and pass `logoUrl` into the existing client `AdminSidebar` and shared `PageLoader`. No client fetch, no schema change.

**Tech Stack:** Next.js 16 App Router, React 19, Supabase (`company_profile`, public read policy), TypeScript, Tailwind.

**Spec:** `docs/superpowers/specs/2026-11-29-admin-brand-logo-design.md`

**Status:** Implemented 2026-11-29 — UI-only, no migration.

## Global Constraints

- Do **not** commit anything unless asked.
- Do not touch unrelated uncommitted work in the tree.
- No schema changes, migrations, storage policy changes, or new dependencies.
- Fallback is **only** for a null/missing `logo_url`; no client `onError` in this phase.
- Keep the “Dyasaka” / “Dyasaka Admin” text unchanged.
- Use plain `<img>` for the Supabase public URL (the project does not configure `next/image` remote patterns for it).
- After `npx tsc --noEmit`, restore the build artifact: `git checkout -- tsconfig.tsbuildinfo`.

## Review Focus

1. **No profile / no logo** — sidebar and loaders show the current fallback, never a broken `<img>`.
2. **Upload/remove** — `router.refresh()` re-reads the layout; the new logo/fallback appears without a client fetch.
3. **No flicker** — the logo is passed from the server render, not fetched in `useEffect`.
4. **Public safety** — loading reads only the public company row; no booking/customer data.
5. **Layout** — wide/tall logos use `object-contain`; the sidebar text and nav do not shift.
6. **No schema** — this is presentation only.

---

### Task 1: Read the profile in the admin layout

**Files:**
- Modify: `app/admin/(panel)/layout.tsx`
- Modify: `components/admin/AdminSidebar.tsx`

**Interfaces:**
- `AdminSidebar` gains `logoUrl: string | null`.
- Layout passes `profile?.logo_url ?? null`.

- [ ] **Step 1: Make the layout async and read the logo**

```tsx
import { createServerSupabase } from "@/lib/supabase-server";

export default async function AdminPanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createServerSupabase();
  const { data: profile } = await supabase
    .from("company_profile")
    .select("logo_url")
    .limit(1)
    .maybeSingle();

  return (
    <div className="min-h-screen bg-gray-100">
      <AdminSidebar logoUrl={profile?.logo_url ?? null} />
      ...
    </div>
  );
}
```

Do not throw when the query fails or returns no row; pass null.

- [ ] **Step 2: Add the prop and a local brand mark**

In `AdminSidebar`:

```tsx
type Props = { logoUrl: string | null };

function BrandMark({
  logoUrl,
  imgClass,
  fallbackClass,
}: {
  logoUrl: string | null;
  imgClass: string;
  fallbackClass: string;
}) {
  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={logoUrl} alt="Logo perusahaan" className={imgClass} />
    );
  }
  return <span className={fallbackClass}>🎈</span>;
}

export default function AdminSidebar({ logoUrl }: Props) { ... }
```

- [ ] **Step 3: Use it in both headers**

Desktop/drawer:

```tsx
<BrandMark
  logoUrl={logoUrl}
  imgClass="h-9 w-9 rounded-lg bg-white object-contain p-1"
  fallbackClass="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-lg"
/>
```

Mobile top bar:

```tsx
<BrandMark
  logoUrl={logoUrl}
  imgClass="h-7 w-7 rounded bg-white object-contain p-0.5"
  fallbackClass="text-lg"
/>
```

Keep the surrounding name/subtitle markup as is.

- [ ] **Step 4: Verify**

`npx tsc --noEmit`, `npx eslint 'app/admin/(panel)/layout.tsx' components/admin/AdminSidebar.tsx`.
Expected: PASS; restore `tsconfig.tsbuildinfo`.

---

### Task 2: Logo in the loading screens

**Files:**
- Modify: `components/admin/PageLoader.tsx`
- Modify: `app/admin/(panel)/loading.tsx`
- Modify: `app/(public)/loading.tsx`

**Interfaces:**
- `PageLoader` gains `logoUrl?: string | null` (default null).
- Both loading boundaries fetch `company_profile.logo_url` and pass it.

- [ ] **Step 1: Add the optional logo to `PageLoader`**

```tsx
export default function PageLoader({
  label = "Memuat…",
  logoUrl = null,
}: {
  label?: string;
  logoUrl?: string | null;
}) {
  return (
    <div role="status" aria-live="polite" className="...">
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl}
          alt=""
          className="h-16 w-auto max-w-[10rem] object-contain"
        />
      ) : (
        <BalloonLogo className="h-16 w-16 animate-balloon-float drop-shadow-sm" />
      )}
      <div className="h-1.5 w-10 animate-pulse rounded-full bg-gray-300" />
      <p className="text-sm text-gray-400">{label}</p>
    </div>
  );
}
```

Keep `BalloonLogo` exactly as the fallback; the uploaded logo does not float.

- [ ] **Step 2: Admin loading boundary**

```tsx
import { createServerSupabase } from "@/lib/supabase-server";
import PageLoader from "@/components/admin/PageLoader";

export default async function AdminPanelLoading() {
  const supabase = await createServerSupabase();
  const { data } = await supabase
    .from("company_profile")
    .select("logo_url")
    .limit(1)
    .maybeSingle();

  return <PageLoader logoUrl={data?.logo_url ?? null} />;
}
```

- [ ] **Step 3: Public loading boundary**

Same shape; the public read policy allows the anon server client to read
`company_profile`. Keep the default “Memuat…” label.

- [ ] **Step 4: Verify**

`npx tsc --noEmit`, `npx eslint` on the three files.
Expected: PASS; restore `tsconfig.tsbuildinfo`.

---

### Task 3: Settings copy

**Files:**
- Modify: `components/admin/CompanyProfileForm.tsx`

- [ ] **Step 1: Add a helper under the logo controls**

After the logo preview/actions block, before the company-name field:

```tsx
<p className="mb-4 text-xs text-gray-400">
  Logo ini dipakai di invoice, panel admin, dan layar loading. Tanpa logo,
  panel memakai ikon balon bawaan.
</p>
```

No new controls; upload/remove already exist.

- [ ] **Step 2: Verify**

`npx tsc --noEmit`, `npx eslint components/admin/CompanyProfileForm.tsx`.
Expected: PASS; restore `tsconfig.tsbuildinfo`.

---

### Task 4: Documentation and final verification

**Files:**
- Modify: `docs/routes/admin/settings.md`
- Modify: `docs/routes/README.md`
- Modify: `docs/superpowers/specs/2026-11-29-admin-brand-logo-design.md`
- Modify: `docs/superpowers/plans/2026-11-29-admin-brand-logo.md`

- [ ] **Step 1: Docs**

- Settings: the logo bullet now also feeds the admin sidebar/mobile
  header and both loading screens; null → fallback.
- Routes README: note the admin shell/loading uses the company logo when
  uploaded, balloon fallback otherwise.
- Mark the design/plan implemented after the checks pass.
- Do not claim the broken-URL fallback or company-name swap.

- [ ] **Step 2: Run verification**

1. `npm run typecheck`
2. `npm run lint`
3. `npm test`
4. `git checkout -- tsconfig.tsbuildinfo`

Expected: all pass; lint may keep the repo's existing warnings.

- [ ] **Step 3: Report**

State exactly what ran. No admin session → no visual check of the
sidebar/loader; say so. Do not commit.

---

## Self-review notes

- Spec coverage: sidebar (Task 1), loading (Task 2), settings copy
  (Task 3), docs/verification (Task 4).
- No client fetch and no schema change.
- Missing profile/logo and query errors both fall back safely.
- Public loading reads only the public company row.
