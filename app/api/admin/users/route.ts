import { NextRequest, NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase-server";
import { createAdminSupabase } from "@/lib/supabase-admin";
import { requireOwner } from "@/lib/admin-auth";
import { isAppRole, type AppRole, type UserAccount } from "@/lib/access";

const ROLE_ORDER: Record<AppRole, number> = { owner: 0, admin: 1, staff: 2 };

function clean(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

/**
 * Tautan staff harus menunjuk baris staff yang ada dan aktif — pilihan di
 * panel hanya berisi staff aktif, jadi API memegang aturan yang sama.
 */
async function checkStaffLink(
  admin: ReturnType<typeof createAdminSupabase>,
  staffId: string,
): Promise<NextResponse | null> {
  const { data, error } = await admin
    .from("staff")
    .select("id, is_active")
    .eq("id", staffId)
    .maybeSingle();

  if (error) {
    // ID bukan uuid yang valid datang sebagai 22P02 — perlakukan seperti
    // staff yang tidak ada, bukan kegagalan server.
    if (error.code === "22P02") {
      return fail("Data staff tidak ditemukan.");
    }
    console.error("[api/admin/users] staff link", error);
    return fail("Gagal memeriksa data staff.", 500);
  }
  if (!data) return fail("Data staff tidak ditemukan.");
  if (!data.is_active) return fail("Staff ini nonaktif — pilih staff aktif.");
  return null;
}

function toAccount(
  user: User,
  profile:
    | {
        full_name: string | null;
        role: string;
        staff_id: string | null;
        is_active: boolean;
        created_at: string;
      }
    | undefined,
): UserAccount {
  return {
    id: user.id,
    email: user.email ?? null,
    full_name:
      profile?.full_name ??
      clean(user.user_metadata?.full_name) ??
      user.email ??
      null,
    role: (profile?.role as AppRole) ?? "staff",
    staff_id: profile?.staff_id ?? null,
    is_active: profile?.is_active ?? false,
    created_at: profile?.created_at ?? user.created_at,
    last_sign_in_at: user.last_sign_in_at ?? null,
    banned_until: user.banned_until ?? null,
  };
}

export async function GET() {
  const supabase = await createServerSupabase();
  const caller = await requireOwner(supabase);
  if (caller instanceof NextResponse) return caller;

  const admin = createAdminSupabase();

  const [{ data: authData, error: authError }, { data: profiles, error }] =
    await Promise.all([
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      admin.from("profiles").select("*"),
    ]);

  if (authError || error) {
    console.error("[api/admin/users] GET", authError ?? error);
    return fail("Gagal memuat daftar akun.", 500);
  }

  const profileById = new Map(
    (profiles ?? []).map((p) => [p.id, p] as const),
  );

  const users = (authData?.users ?? [])
    .map((u) => toAccount(u, profileById.get(u.id)))
    .sort(
      (a, b) =>
        ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
        (a.full_name ?? a.email ?? "").localeCompare(
          b.full_name ?? b.email ?? "",
          "id",
        ),
    );

  return NextResponse.json({ users });
}

export async function POST(req: NextRequest) {
  const supabase = await createServerSupabase();
  const caller = await requireOwner(supabase);
  if (caller instanceof NextResponse) return caller;

  const body = await req.json().catch(() => null);
  if (!body) return fail("Data akun tidak valid.");

  const email = String(body.email ?? "")
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return fail("Email tidak valid.");
  }

  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < 8) {
    return fail("Kata sandi minimal 8 karakter.");
  }

  const role = body.role;
  if (!isAppRole(role)) {
    return fail("Role tidak valid.");
  }

  const fullName = clean(body.full_name);
  if (!fullName) return fail("Nama akun wajib diisi.");
  if (fullName.length > 100) {
    return fail("Nama akun maksimal 100 karakter.");
  }

  const staffId = clean(body.staff_id);
  if (role !== "staff" && staffId) {
    return fail("Hanya akun staff lapangan yang dapat ditautkan ke data staff.");
  }

  const admin = createAdminSupabase();

  if (staffId) {
    const staffLinkError = await checkStaffLink(admin, staffId);
    if (staffLinkError) return staffLinkError;
  }

  const { data: created, error: createError } =
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
      app_metadata: { role },
    });

  if (createError || !created.user) {
    console.error("[api/admin/users] create", createError);
    const duplicate =
      createError?.status === 422 ||
      /already|registered|exists/i.test(createError?.message ?? "");
    return fail(
      duplicate
        ? "Email ini sudah dipakai akun lain."
        : "Gagal membuat akun. Periksa kembali data lalu coba lagi.",
      duplicate ? 409 : 500,
    );
  }

  // Trigger auth.users sudah membuat profil default staff; upsert
  // menimpa role/nama yang dipilih pemilik.
  const { error: profileError } = await admin.from("profiles").upsert(
    {
      id: created.user.id,
      full_name: fullName,
      role,
      staff_id: role === "staff" ? staffId : null,
      is_active: true,
    },
    { onConflict: "id" },
  );

  if (profileError) {
    console.error("[api/admin/users] profile", profileError);
    await admin.auth.admin.deleteUser(created.user.id);
    const duplicateStaff =
      profileError.code === "23505"
        ? "Staff ini sudah ditautkan ke akun lain."
        : null;
    return fail(
      duplicateStaff ?? "Gagal menyimpan profil akun. Akun dibatalkan.",
      duplicateStaff ? 409 : 500,
    );
  }

  return NextResponse.json(
    { user: { id: created.user.id, email } },
    { status: 201 },
  );
}

export async function PATCH(req: NextRequest) {
  const supabase = await createServerSupabase();
  const caller = await requireOwner(supabase);
  if (caller instanceof NextResponse) return caller;

  const body = await req.json().catch(() => null);
  if (!body) return fail("Data akun tidak valid.");

  const id = clean(body.id);
  if (!id) return fail("Akun tidak ditemukan.", 404);

  const admin = createAdminSupabase();

  const { data: target, error: readError } = await admin
    .from("profiles")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (readError || !target) {
    if (readError) console.error("[api/admin/users] read", readError);
    return fail("Akun tidak ditemukan.", 404);
  }

  const wantsRole = body.role !== undefined;
  const wantsActive = body.is_active !== undefined;

  if (id === caller.id && (wantsRole || wantsActive)) {
    return fail(
      "Tidak dapat mengubah role atau status akun sendiri.",
    );
  }

  if (wantsRole && !isAppRole(body.role)) {
    return fail("Role tidak valid.");
  }

  // Validasi tautan staff sebelum operasi Auth/profil mana pun dijalankan,
  // supaya penolakan tidak meninggalkan perubahan setengah jadi.
  const nextStaffId =
    body.staff_id !== undefined ? clean(body.staff_id) : undefined;
  const nextRole = wantsRole ? body.role : target.role;

  if (nextStaffId && nextRole !== "staff") {
    return fail("Hanya akun staff lapangan yang dapat ditautkan ke data staff.");
  }

  if (nextStaffId && nextStaffId !== target.staff_id) {
    const staffLinkError = await checkStaffLink(admin, nextStaffId);
    if (staffLinkError) return staffLinkError;
  }

  if (
    target.role === "owner" &&
    ((wantsRole && body.role !== "owner") ||
      (wantsActive && body.is_active === false))
  ) {
    const { count, error } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "owner");

    if (error) {
      console.error("[api/admin/users] owner count", error);
      return fail("Gagal memeriksa pemilik lain.", 500);
    }

    if ((count ?? 0) <= 1) {
      return fail(
        "Akun ini satu-satunya pemilik. Buat pemilik lain sebelum menurunkan atau menonaktifkannya.",
      );
    }
  }

  const patch: Record<string, unknown> = {};

  if (body.full_name !== undefined) {
    const fullName = clean(body.full_name);
    if (!fullName) return fail("Nama akun wajib diisi.");
    if (fullName.length > 100) {
      return fail("Nama akun maksimal 100 karakter.");
    }
    patch.full_name = fullName;
  }

  if (wantsRole) {
    patch.role = body.role;
    // A non-staff role cannot keep a staff link.
    if (body.role !== "staff" && body.staff_id === undefined) {
      patch.staff_id = null;
    }
  }

  if (nextStaffId !== undefined) {
    patch.staff_id = nextStaffId;
  }

  if (wantsActive) {
    patch.is_active = Boolean(body.is_active);
  }

  if (body.password !== undefined) {
    const password = typeof body.password === "string" ? body.password : "";
    if (password.length < 8) {
      return fail("Kata sandi minimal 8 karakter.");
    }

    const { error } = await admin.auth.admin.updateUserById(id, { password });
    if (error) {
      console.error("[api/admin/users] password", error);
      return fail("Gagal mengganti password akun.", 500);
    }
  }

  if (wantsActive) {
    const active = Boolean(body.is_active);
    const { error } = await admin.auth.admin.updateUserById(id, {
      // Unban with "none"; a long ban blocks future sign-ins.
      ban_duration: active ? "none" : "876000h",
    });
    if (error) {
      console.error("[api/admin/users] ban", error);
      return fail("Gagal mengubah status akun.", 500);
    }
  }

  if (wantsRole) {
    const { error } = await admin.auth.admin.updateUserById(id, {
      app_metadata: { role: body.role },
    });
    if (error) {
      console.error("[api/admin/users] role metadata", error);
      return fail("Gagal menyimpan role akun.", 500);
    }
  }

  if (Object.keys(patch).length > 0) {
    const { error } = await admin
      .from("profiles")
      .update(patch)
      .eq("id", id);

    if (error) {
      console.error("[api/admin/users] update", error);
      const duplicateStaff =
        error.code === "23505"
          ? "Staff ini sudah ditautkan ke akun lain."
          : null;
      return fail(
        duplicateStaff ?? "Gagal menyimpan perubahan akun.",
        duplicateStaff ? 409 : 500,
      );
    }
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const supabase = await createServerSupabase();
  const caller = await requireOwner(supabase);
  if (caller instanceof NextResponse) return caller;

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return fail("Akun tidak ditemukan.", 404);

  if (id === caller.id) {
    return fail("Tidak dapat menghapus akun sendiri.");
  }

  const admin = createAdminSupabase();

  const { data: target } = await admin
    .from("profiles")
    .select("id, role")
    .eq("id", id)
    .maybeSingle();

  if (!target) return fail("Akun tidak ditemukan.", 404);

  if (target.role === "owner") {
    const { count } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("role", "owner");

    if ((count ?? 0) <= 1) {
      return fail(
        "Akun ini satu-satunya pemilik dan tidak dapat dihapus.",
      );
    }
  }

  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) {
    console.error("[api/admin/users] delete", error);
    return fail("Gagal menghapus akun.", 500);
  }

  return NextResponse.json({ ok: true });
}
