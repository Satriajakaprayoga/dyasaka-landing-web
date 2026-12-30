import { Suspense } from "react";
import Link from "next/link";
import BookingsView from "@/components/admin/BookingsView";
import { Breadcrumbs, PageHeader } from "@/components/admin/ui";
import { Button } from "@/components/ui/button";
import { CalendarIcon, PlusIcon } from "@/components/admin/icons";
import { ProductTableRowsSkeleton } from "@/components/admin/skeletons";

export default function BookingsListPage() {
  return (
    <div>
      <div className="mb-4">
        <Breadcrumbs
          items={[{ label: "Dashboard", href: "/admin" }, { label: "Booking" }]}
        />
      </div>
      <PageHeader title="Daftar Booking" subtitle="Kelola semua booking acara">
        <Button asChild variant="outline">
          <Link href="/admin/bookings/capacity">
            <CalendarIcon className="h-4 w-4" />
            Kapasitas
          </Link>
        </Button>
        <Button asChild>
          <Link href="/admin/bookings/new">
            <PlusIcon className="h-4 w-4" />
            Tambah Booking
          </Link>
        </Button>
      </PageHeader>

      <Suspense fallback={<ProductTableRowsSkeleton rows={8} />}>
        <BookingsView />
      </Suspense>
    </div>
  );
}
