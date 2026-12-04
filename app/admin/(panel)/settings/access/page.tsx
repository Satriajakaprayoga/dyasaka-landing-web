import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase-server";
import { getSessionProfile } from "@/lib/admin-auth";
import AccessMatrix from "@/components/admin/AccessMatrix";
import {
  Breadcrumbs,
  Card,
  PageHeader,
} from "@/components/admin/ui";

export default async function AccessPage() {
  const supabase = await createServerSupabase();
  const caller = await getSessionProfile(supabase);

  if (!caller || caller.role !== "owner") redirect("/admin");

  const { data, error } = await supabase
    .from("role_permissions")
    .select("role, module, access")
    .order("role")
    .order("module");

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4">
        <Breadcrumbs
          items={[
            { label: "Dashboard", href: "/admin" },
            { label: "Pengaturan", href: "/admin/settings" },
            { label: "Hak Akses" },
          ]}
        />
      </div>

      <PageHeader
        title="Hak Akses"
        subtitle="Atur modul yang dapat dibuka admin dan staff lapangan"
      >
        <Link
          href="/admin/users"
          className="text-sm font-medium text-muted-foreground transition hover:text-foreground"
        >
          Kelola akun →
        </Link>
      </PageHeader>

      {error ? (
        <Card className="p-5">
          <p className="text-sm font-medium text-destructive">
            Gagal memuat matriks hak akses
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Pastikan migrasi <code>profiles_and_access</code> sudah dijalankan.
          </p>
        </Card>
      ) : (
        <AccessMatrix initialPermissions={data ?? []} />
      )}
    </div>
  );
}
