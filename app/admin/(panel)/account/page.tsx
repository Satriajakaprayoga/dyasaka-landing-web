import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase-server";
import { getSessionProfile } from "@/lib/admin-auth";
import AccountForm from "@/components/admin/AccountForm";
import {
  Badge,
  Breadcrumbs,
  Card,
  PageHeader,
} from "@/components/admin/ui";
import type { AppRole } from "@/lib/access";

const roleLabels: Record<AppRole, string> = {
  owner: "Pemilik",
  admin: "Admin",
  staff: "Staf Lapangan",
};

export default async function AccountPage() {
  const supabase = await createServerSupabase();
  const profile = await getSessionProfile(supabase);

  if (!profile) redirect("/admin/login?error=access");

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4">
        <Breadcrumbs
          items={[
            {
              label: "Panel",
              href: profile.role === "staff" ? "/admin/projects" : "/admin",
            },
            { label: "Akun Saya" },
          ]}
        />
      </div>

      <PageHeader
        title="Akun Saya"
        subtitle="Informasi akun dan penggantian kata sandi"
      />

      <Card className="mb-6 p-5">
        <dl className="grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Nama
            </dt>
            <dd className="mt-0.5 text-sm text-foreground">
              {profile.full_name ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Role
            </dt>
            <dd className="mt-0.5">
              <Badge
                tone={
                  profile.role === "owner"
                    ? "green"
                    : profile.role === "admin"
                      ? "blue"
                      : "gray"
                }
              >
                {roleLabels[profile.role]}
              </Badge>
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Email
            </dt>
            <dd className="mt-0.5 text-sm text-foreground">
              {profile.email ?? "—"}
            </dd>
          </div>
        </dl>
      </Card>

      <Card className="p-5">
        <h2 className="mb-1 text-base font-semibold text-foreground">
          Ganti Kata Sandi
        </h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Masukkan kata sandi saat ini untuk memastikan perubahan dilakukan oleh
          pemilik akun.
        </p>
        <AccountForm email={profile.email ?? ""} />
      </Card>
    </div>
  );
}
