import BookingCapacityView from "@/components/admin/BookingCapacityView";
import { BackLink, Breadcrumbs, PageHeader } from "@/components/admin/ui";

export default function BookingCapacityPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between gap-4">
        <Breadcrumbs
          items={[
            { label: "Dashboard", href: "/admin" },
            { label: "Booking", href: "/admin/bookings" },
            { label: "Kapasitas Tanggal" },
          ]}
        />
        <BackLink href="/admin/bookings" label="Kembali ke Booking" />
      </div>
      <PageHeader
        title="Kapasitas Tanggal"
        subtitle="Atur batas maksimal booking per tanggal acara"
      />
      <BookingCapacityView />
    </div>
  );
}
