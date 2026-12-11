import { notFound, redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase-server";
import { getSessionProfile } from "@/lib/admin-auth";
import PreparationWorkspace, {
  type PrepBooking,
  type PrepRow,
} from "@/components/admin/PreparationWorkspace";
import type { Booking, Product } from "@/lib/types";

type BookingWithProduct = Booking & {
  products:
    | (Pick<Product, "name"> & {
        product_images: { image_url: string; sort_order: number }[] | null;
      })
    | null;
};

export default async function ChecklistDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const params = await props.params;
  const supabase = await createServerSupabase();
  const profile = await getSessionProfile(supabase);

  if (!profile) redirect("/admin/login");
  if (profile.role === "staff") {
    redirect(`/admin/fieldwork/${params.id}`);
  }

  const [bookingRes, checklistRes] = await Promise.all([
    supabase
      .from("bookings")
      .select(
        "id, customer_name, celebrant_name, event_date, installation_date, event_address, phone, theme, project_status, design_source, design_reference_url, design_result_url, products(name, product_images(image_url, sort_order))",
      )
      .eq("id", params.id)
      .single(),
    supabase
      .from("checklist_items")
      .select("id, label, status, note, completed_at, sort_order")
      .eq("booking_id", params.id)
      .eq("phase", "stock_check")
      .order("sort_order"),
  ]);

  if (!bookingRes.data) notFound();

  const booking = bookingRes.data as unknown as BookingWithProduct;
  const prepBooking: PrepBooking = {
    id: booking.id,
    customer_name: booking.customer_name,
    celebrant_name: booking.celebrant_name,
    event_date: booking.event_date,
    installation_date: booking.installation_date,
    event_address: booking.event_address,
    phone: booking.phone,
    theme: booking.theme,
    project_status: booking.project_status,
    product_name: booking.products?.name ?? null,
    design_source: booking.design_source,
    design_reference_url: booking.design_reference_url,
    design_result_url: booking.design_result_url,
    product_design_url:
      booking.products?.product_images
        ?.slice()
        .sort((a, z) => a.sort_order - z.sort_order)[0]?.image_url ?? null,
  };

  return (
    <PreparationWorkspace
      key={prepBooking.id}
      booking={prepBooking}
      rows={(checklistRes.data ?? []) as unknown as PrepRow[]}
    />
  );
}
