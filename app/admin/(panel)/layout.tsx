import AdminHeader from "@/components/admin/AdminHeader";
import AdminSidebar from "@/components/admin/AdminSidebar";
import PageTransition from "@/components/admin/PageTransition";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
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
    <TooltipProvider>
      <SidebarProvider>
        <AdminSidebar logoUrl={profile?.logo_url ?? null} />
        <SidebarInset className="min-h-svh bg-gray-100">
          <AdminHeader />
          <div className="mx-auto w-full max-w-screen-2xl px-4 py-4 md:px-6 md:py-6">
            <PageTransition>{children}</PageTransition>
          </div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
