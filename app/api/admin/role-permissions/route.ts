import { NextRequest, NextResponse } from "next/server";
import { createServerSupabase } from "@/lib/supabase-server";
import { createAdminSupabase } from "@/lib/supabase-admin";
import { requireOwner } from "@/lib/admin-auth";
import {
  APP_MODULES,
  MODULE_KEYS,
  isAccessLevel,
  type AccessLevel,
  type AppRole,
} from "@/lib/access";

export async function GET() {
  const supabase = await createServerSupabase();
  const caller = await requireOwner(supabase);
  if (caller instanceof NextResponse) return caller;

  const { data, error } = await supabase
    .from("role_permissions")
    .select("role, module, access, updated_at")
    .order("role")
    .order("module");

  if (error) {
    console.error("[api/admin/role-permissions] GET", error);
    return NextResponse.json(
      { error: "Gagal memuat hak akses." },
      { status: 500 },
    );
  }

  return NextResponse.json({ modules: APP_MODULES, permissions: data ?? [] });
}

type Change = { role: AppRole; module: string; access: AccessLevel };

export async function PATCH(req: NextRequest) {
  const supabase = await createServerSupabase();
  const caller = await requireOwner(supabase);
  if (caller instanceof NextResponse) return caller;

  const body = await req.json().catch(() => null);
  const raw = Array.isArray(body?.changes) ? body.changes : null;
  if (!raw) {
    return NextResponse.json(
      { error: "Data perubahan tidak valid." },
      { status: 400 },
    );
  }
  if (raw.length > 100) {
    return NextResponse.json(
      { error: "Terlalu banyak perubahan sekaligus." },
      { status: 400 },
    );
  }

  const changes: Change[] = [];
  for (const item of raw) {
    const role = item?.role;
    const mod = item?.module;
    const access = item?.access;

    if (role !== "admin" && role !== "staff") {
      return NextResponse.json(
        { error: "Hanya role admin dan staff yang dapat diatur." },
        { status: 400 },
      );
    }
    if (typeof mod !== "string" || !MODULE_KEYS.includes(mod)) {
      return NextResponse.json(
        { error: "Modul tidak dikenal." },
        { status: 400 },
      );
    }
    if (mod === "users") {
      return NextResponse.json(
        { error: "Modul Akun & Hak Akses hanya untuk pemilik." },
        { status: 400 },
      );
    }
    if (!isAccessLevel(access)) {
      return NextResponse.json(
        { error: "Tingkat akses tidak valid." },
        { status: 400 },
      );
    }

    changes.push({ role, module: mod, access });
  }

  const admin = createAdminSupabase();
  const rows = changes.map((c) => ({
    role: c.role,
    module: c.module,
    access: c.access,
    updated_at: new Date().toISOString(),
    updated_by: caller.id,
  }));

  const { error } = await admin
    .from("role_permissions")
    .upsert(rows, { onConflict: "role,module" });

  if (error) {
    console.error("[api/admin/role-permissions] PATCH", error);
    return NextResponse.json(
      { error: "Gagal menyimpan hak akses." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
