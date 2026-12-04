import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  canAccess,
  fullAccessMap,
  type AccessLevel,
  type AppRole,
} from "./access";
import { isDatabaseSetupError } from "./db-errors";

export type SessionProfile = {
  id: string;
  email: string | null;
  full_name: string | null;
  role: AppRole;
  staff_id: string | null;
  is_active: boolean;
};

async function loadProfile(
  supabase: SupabaseClient,
): Promise<SessionProfile | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("full_name, role, staff_id, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    console.error(
      isDatabaseSetupError(error)
        ? "[admin-auth] Skema akses belum siap. Jalankan migrasi database."
        : "[admin-auth] Gagal memuat profil.",
      error.message,
    );
    return null;
  }

  if (!data || !data.is_active) return null;

  return {
    id: user.id,
    email: user.email ?? null,
    full_name: data.full_name ?? null,
    role: data.role as AppRole,
    staff_id: data.staff_id ?? null,
    is_active: data.is_active,
  };
}

export async function getAccessMap(
  supabase: SupabaseClient,
  role: AppRole,
): Promise<Record<string, AccessLevel>> {
  if (role === "owner") return fullAccessMap();

  const { data, error } = await supabase
    .from("role_permissions")
    .select("module, access")
    .eq("role", role);

  if (error) {
    console.error(
      isDatabaseSetupError(error)
        ? "[admin-auth] Matriks akses belum siap. Jalankan migrasi database."
        : "[admin-auth] Gagal memuat matriks akses.",
      error.message,
    );
  }

  const map: Record<string, AccessLevel> = {};
  for (const row of data ?? []) {
    map[row.module] = row.access as AccessLevel;
  }
  return map;
}

export async function getSessionProfile(
  supabase: SupabaseClient,
): Promise<SessionProfile | null> {
  return loadProfile(supabase);
}

/** 401 when signed out, 403 when the role/module cannot do the action. */
export async function requireModule(
  supabase: SupabaseClient,
  module: string,
  write: boolean,
): Promise<SessionProfile | NextResponse> {
  const profile = await loadProfile(supabase);
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (profile.role === "owner") return profile;

  const access = await getAccessMap(supabase, profile.role);
  if (!canAccess(access[module], write)) {
    return NextResponse.json(
      { error: "Akun ini tidak memiliki akses untuk tindakan tersebut." },
      { status: 403 },
    );
  }

  return profile;
}

export async function requireOwner(
  supabase: SupabaseClient,
): Promise<SessionProfile | NextResponse> {
  const profile = await loadProfile(supabase);
  if (!profile) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (profile.role !== "owner") {
    return NextResponse.json(
      { error: "Hanya pemilik yang dapat mengelola akun." },
      { status: 403 },
    );
  }
  return profile;
}
