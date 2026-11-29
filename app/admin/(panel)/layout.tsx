import AdminSidebar from "@/components/admin/AdminSidebar";
import PageTransition from "@/components/admin/PageTransition";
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
      <div className="lg:pl-64">
        <main className="mx-auto max-w-5xl px-4 pb-28 pt-8 lg:px-8 lg:pb-8">
          <PageTransition>{children}</PageTransition>
        </main>
      </div>
    </div>
  );
}
