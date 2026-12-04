import type { User } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase-server";
import { createAdminSupabase } from "@/lib/supabase-admin";
import { getSessionProfile } from "@/lib/admin-auth";
import type { AppRole, StaffOption, UserAccount } from "@/lib/access";
import UsersView from "@/components/admin/UsersView";
import {
  Breadcrumbs,
  Card,
  PageHeader,
} from "@/components/admin/ui";

const ROLE_ORDER: Record<AppRole, number> = { owner: 0, admin: 1, staff: 2 };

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
    full_name: profile?.full_name ?? user.email ?? null,
    role: (profile?.role as AppRole) ?? "staff",
    staff_id: profile?.staff_id ?? null,
    is_active: profile?.is_active ?? false,
    created_at: profile?.created_at ?? user.created_at,
    last_sign_in_at: user.last_sign_in_at ?? null,
    banned_until: user.banned_until ?? null,
  };
}

export default async function UsersPage() {
  const supabase = await createServerSupabase();
  const caller = await getSessionProfile(supabase);

  if (!caller || caller.role !== "owner") redirect("/admin");

  let admin: ReturnType<typeof createAdminSupabase>;
  try {
    admin = createAdminSupabase();
  } catch {
    return (
      <div className="mx-auto max-w-3xl">
        <Breadcrumbs
          items={[
            { label: "Dashboard", href: "/admin" },
            { label: "Akun Pengguna" },
          ]}
        />
        <PageHeader
          title="Akun Pengguna"
          subtitle="Kelola akun tim dan hak aksesnya"
        />
        <Card className="p-5">
          <p className="text-sm font-medium text-foreground">
            Service role key belum diatur
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Tambahkan <code>SUPABASE_SERVICE_ROLE_KEY</code> (key service role,
            bukan publishable key) ke environment server, lalu muat ulang
            halaman ini.
          </p>
        </Card>
      </div>
    );
  }

  const [{ data: authData, error: authError }, { data: profiles }, { data: staff }] =
    await Promise.all([
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      admin.from("profiles").select("*"),
      admin
        .from("staff")
        .select("id, name, is_active")
        .order("name"),
    ]);

  if (authError) {
    console.error("[admin/users] list", authError);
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

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-4">
        <Breadcrumbs
          items={[
            { label: "Dashboard", href: "/admin" },
            { label: "Akun Pengguna" },
          ]}
        />
      </div>

      <PageHeader
        title="Akun Pengguna"
        subtitle="Pemilik, admin, dan staff lapangan — akses mengikuti matriks izin"
      />

      <UsersView
        initialUsers={users}
        staff={(staff ?? []) as StaffOption[]}
        currentUserId={caller.id}
      />
    </div>
  );
}
