import PageLoader from "@/components/admin/PageLoader";
import { createServerSupabase } from "@/lib/supabase-server";

export default async function AdminPanelLoading() {
  const supabase = await createServerSupabase();
  const { data } = await supabase
    .from("company_profile")
    .select("logo_url")
    .limit(1)
    .maybeSingle();

  return <PageLoader logoUrl={data?.logo_url ?? null} />;
}
