import { createServerSupabase } from "@/lib/supabase-server";
import { notFound } from "next/navigation";
import type { PickerProduct } from "@/components/admin/ProductPicker";
import BookingForm from "@/components/admin/BookingForm";
import { BackLink, Breadcrumbs } from "@/components/admin/ui";

export default async function EditBookingPage(props: {
  params: Promise<{ id: string }>;
}) {
  const params = await props.params;
  const supabase = await createServerSupabase();

  const [{ data: booking }, { data: products }] = await Promise.all([
    supabase
      .from("bookings")
      .select("*")
      .eq("id", params.id)
      .single(),
    supabase
      .from("products")
      .select("*, product_images(image_url, sort_order), categories(name)")
      .order("name"),
  ]);

  if (!booking) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6">
        <div className="flex items-center justify-between gap-4">
          <Breadcrumbs
            items={[
              { label: "Dashboard", href: "/admin" },
              { label: "Booking", href: "/admin/bookings" },
              { label: booking.customer_name },
              { label: "Ubah" },
            ]}
          />
          <BackLink href="/admin/bookings" />
        </div>
        <h1 className="mt-4 text-2xl font-semibold text-foreground">
          Ubah Booking
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {booking.customer_name} · {booking.event_date}
        </p>
      </div>

      <BookingForm
        booking={booking}
        products={(products ?? []) as PickerProduct[]}
      />
    </div>
  );
}
