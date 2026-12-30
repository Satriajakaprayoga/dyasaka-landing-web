import { redirect } from "next/navigation";
import AdminHeader from "@/components/admin/AdminHeader";
import AdminThemeSync from "@/components/admin/AdminThemeSync";
import AdminSidebar from "@/components/admin/AdminSidebar";
import BottomNav from "@/components/admin/BottomNav";
import NavigationLoader from "@/components/admin/NavigationLoader";
import PageTransition from "@/components/admin/PageTransition";
import SnackbarProvider from "@/components/admin/Snackbar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { createServerSupabase } from "@/lib/supabase-server";
import { getAccessMap } from "@/lib/admin-auth";
import { fullAccessMap, type AppRole } from "@/lib/access";

export default async function AdminPanelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/admin/login");

  const [profileRes, companyRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("role, is_active")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("company_profile")
      .select("logo_url")
      .limit(1)
      .maybeSingle(),
  ]);

  const profile = profileRes.data;
  if (!profile || !profile.is_active) redirect("/admin/login?error=access");

  const role = profile.role as AppRole;
  const permissions =
    role === "owner" ? fullAccessMap() : await getAccessMap(supabase, role);

  return (
    <TooltipProvider>
      <SnackbarProvider>
      <AdminThemeSync />
      <SidebarProvider>
        <AdminSidebar
          logoUrl={companyRes.data?.logo_url ?? null}
          permissions={permissions}
        />
        <SidebarInset className="min-h-svh bg-muted">
          <AdminHeader />
          <div className="mx-auto w-full max-w-screen-2xl px-4 pt-4 pb-24 md:px-6 md:py-6 md:pb-6">
            <PageTransition>{children}</PageTransition>
          </div>
        </SidebarInset>
        <BottomNav permissions={permissions} />
        <NavigationLoader logoUrl={companyRes.data?.logo_url ?? null} />
      </SidebarProvider>
      </SnackbarProvider>
    </TooltipProvider>
  );
}
