import AdminHeader from "@/components/admin/AdminHeader";
import AdminSidebar from "@/components/admin/AdminSidebar";
import BottomNav from "@/components/admin/BottomNav";
import NavigationLoader from "@/components/admin/NavigationLoader";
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
        <SidebarInset className="min-h-svh bg-muted">
          <AdminHeader />
          <div className="mx-auto w-full max-w-screen-2xl px-4 pt-4 pb-24 md:px-6 md:py-6 md:pb-6">
            <PageTransition>{children}</PageTransition>
          </div>
        </SidebarInset>
        <BottomNav />
        <NavigationLoader logoUrl={profile?.logo_url ?? null} />
      </SidebarProvider>
    </TooltipProvider>
  );
}
