"use client";

import Link from "next/link";
import type { Booking, BookingStatus, Product } from "@/lib/types";
import {
  BookingStatusBadge,
  Card,
  ProjectStatusBadge,
  Skeleton,
  formatDate,
} from "./ui";
import { EyeIcon, PencilIcon, TrashIcon } from "./icons";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export type BookingRow = Booking & { products: Pick<Product, "name"> | null };

export const bookingStatusOptions: { value: BookingStatus; label: string }[] =
  [
    { value: "pending", label: "Pending" },
    { value: "confirmed", label: "Confirmed" },
    { value: "done", label: "Selesai" },
    { value: "cancelled", label: "Dibatalkan" },
  ];

type Props = {
  items: BookingRow[];
  deletingId: string | null;
  /** Id whose inline status select is mid-update. */
  statusBusyId: string | null;
  /** True while the next infinite-scroll batch is being fetched. */
  loadingMore?: boolean;
  onStatusChange: (b: BookingRow, status: BookingStatus) => void;
  onDelete: (b: BookingRow) => void;
};

// Desktop/tablet table view — presentation only. Data, filters and the
// delete/status flows live in BookingsView.
export default function BookingsTable({
  items,
  deletingId,
  statusBusyId,
  loadingMore = false,
  onStatusChange,
  onDelete,
}: Props) {
  return (
    <Card className="overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="sticky top-0 z-10 h-10 bg-muted/95 px-4 text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
              Tanggal
            </TableHead>
            <TableHead className="sticky top-0 z-10 h-10 bg-muted/95 px-4 text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
              Produk
            </TableHead>
            <TableHead className="sticky top-0 z-10 h-10 bg-muted/95 px-4 text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
              Tema
            </TableHead>
            <TableHead className="sticky top-0 z-10 h-10 bg-muted/95 px-4 text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
              Customer
            </TableHead>
            <TableHead className="sticky top-0 z-10 h-10 bg-muted/95 px-4 text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
              Status
            </TableHead>
            <TableHead className="sticky top-0 z-10 h-10 min-w-56 bg-muted/95 px-4 text-right text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
              Aksi
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((b) => (
            <TableRow key={b.id}>
              <TableCell className="whitespace-nowrap px-4 py-3 font-medium text-foreground">
                <Link
                  href={`/admin/bookings/${b.id}`}
                  className="hover:underline underline-offset-2"
                >
                  {formatDate(b.event_date)}
                </Link>
              </TableCell>
              <TableCell className="px-4 py-3 text-muted-foreground">
                {b.products?.name ?? "Custom"}
              </TableCell>
              <TableCell className="px-4 py-3 text-muted-foreground">
                {b.theme ?? "—"}
              </TableCell>
              <TableCell className="px-4 py-3">
                <Link
                  href={`/admin/bookings/${b.id}`}
                  className="font-medium text-foreground hover:underline underline-offset-2"
                >
                  {b.customer_name}
                </Link>
                <div className="text-xs text-muted-foreground">{b.phone}</div>
                {b.celebrant_name && (
                  <div className="text-xs text-muted-foreground">
                    Untuk {b.celebrant_name}
                  </div>
                )}
              </TableCell>
              <TableCell className="px-4 py-3">
                <select
                  value={b.status}
                  disabled={statusBusyId === b.id}
                  onChange={(e) =>
                    onStatusChange(b, e.target.value as BookingStatus)
                  }
                  title="Ubah status"
                  aria-label={`Ubah status booking ${b.customer_name}`}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs font-medium text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
                >
                  {bookingStatusOptions.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <div className="mt-1.5 flex flex-col items-start gap-1">
                  <BookingStatusBadge status={b.status} />
                  <ProjectStatusBadge status={b.project_status} />
                </div>
              </TableCell>
              <TableCell className="whitespace-nowrap px-4 py-3 text-right">
                <div className="flex justify-end gap-1">
                  <Button asChild variant="ghost" size="sm">
                    <Link href={`/admin/bookings/${b.id}`}>
                      <EyeIcon className="h-3.5 w-3.5" />
                      Detail
                    </Link>
                  </Button>
                  <Button asChild variant="ghost" size="sm">
                    <Link href={`/admin/bookings/${b.id}/edit`}>
                      <PencilIcon className="h-3.5 w-3.5" />
                      Ubah
                    </Link>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onDelete(b)}
                    disabled={deletingId === b.id}
                    className="text-destructive hover:text-destructive"
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                    {deletingId === b.id ? "…" : "Hapus"}
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
          {loadingMore &&
            Array.from({ length: 3 }).map((_, i) => (
              <TableRow key={`loading-${i}`} aria-hidden="true">
                <TableCell colSpan={6} className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Skeleton className="h-4 w-1/3" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                    <Skeleton className="hidden h-4 w-24 sm:block" />
                    <Skeleton className="hidden h-5 w-20 rounded-full md:block" />
                  </div>
                </TableCell>
              </TableRow>
            ))}
        </TableBody>
      </Table>
    </Card>
  );
}
