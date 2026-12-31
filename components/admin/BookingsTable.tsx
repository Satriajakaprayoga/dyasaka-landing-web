"use client";

import Link from "next/link";
import type {
  Booking,
  BookingStatus,
  Product,
  ProductImage,
} from "@/lib/types";
import {
  Card,
  ProjectStatusBadge,
  Skeleton,
  formatDate,
  formatTime,
} from "./ui";
import { EyeIcon, PackageIcon, PencilIcon, TrashIcon } from "./icons";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export type BookingRow = Booking & {
  products:
    | (Pick<Product, "name"> & {
        product_images?: Pick<ProductImage, "image_url" | "sort_order">[] | null;
      })
    | null;
};

/** First saved photo of the booked product, or null when none exists. */
export function bookingProductCover(b: BookingRow) {
  return [...(b.products?.product_images ?? [])].sort(
    (a, c) => a.sort_order - c.sort_order,
  )[0];
}

export const bookingStatusOptions: { value: BookingStatus; label: string }[] =
  [
    { value: "pending", label: "Menunggu" },
    { value: "confirmed", label: "Dikonfirmasi" },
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

const headCell =
  "h-10 px-4 text-xs font-medium uppercase tracking-wide text-muted-foreground";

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
          <TableRow className="bg-muted/50 hover:bg-transparent">
            <TableHead className={headCell}>Tanggal</TableHead>
            <TableHead className={headCell}>Customer</TableHead>
            <TableHead className={headCell}>Produk</TableHead>
            <TableHead className={`${headCell} hidden xl:table-cell`}>
              Tema
            </TableHead>
            <TableHead className={headCell}>Status</TableHead>
            <TableHead className={headCell}>Persiapan</TableHead>
            <TableHead className={headCell}>Pengerjaan</TableHead>
            <TableHead className={`${headCell} min-w-60 text-right`}>
              Aksi
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((b) => (
            <TableRow key={b.id}>
              <TableCell className="whitespace-nowrap px-4 py-3 align-top">
                <Link
                  href={`/admin/bookings/${b.id}`}
                  className="font-medium text-foreground underline-offset-4 hover:underline"
                >
                  {formatDate(b.event_date)}
                  {b.event_time ? ` · ${formatTime(b.event_time)}` : ""}
                </Link>
              </TableCell>
              <TableCell className="px-4 py-3 align-top">
                <Link
                  href={`/admin/bookings/${b.id}`}
                  className="font-medium text-foreground underline-offset-4 hover:underline"
                >
                  {b.customer_name}
                </Link>
                <p className="mt-0.5 text-xs text-muted-foreground">{b.phone}</p>
                {b.celebrant_name && (
                  <p className="text-xs text-muted-foreground">
                    Untuk {b.celebrant_name}
                  </p>
                )}
              </TableCell>
              <TableCell className="px-4 py-3 align-top text-muted-foreground">
                <div className="flex items-center gap-2.5">
                  {(() => {
                    const cover = bookingProductCover(b);
                    return cover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={cover.image_url}
                        alt=""
                        className="h-11 w-11 shrink-0 rounded-lg border border-border object-cover"
                      />
                    ) : (
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                        <PackageIcon className="h-4 w-4" />
                      </span>
                    );
                  })()}
                  <div className="min-w-0">
                    <span className="block max-w-36 truncate">
                      {b.products?.name ?? "Custom"}
                    </span>
                    {b.theme && (
                      <span className="mt-0.5 block max-w-36 truncate text-xs xl:hidden">
                        {b.theme}
                      </span>
                    )}
                  </div>
                </div>
              </TableCell>
              <TableCell className="hidden px-4 py-3 align-top text-muted-foreground xl:table-cell">
                <span className="block max-w-44 truncate">
                  {b.theme ?? "—"}
                </span>
              </TableCell>
              <TableCell className="px-4 py-3 align-top">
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
              </TableCell>
              <TableCell className="whitespace-nowrap px-4 py-3 align-top">
                {b.dp_received_at ? (
                  <span className="text-xs text-muted-foreground">
                    Sudah Disiapkan
                  </span>
                ) : (
                  <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                    Belum Disiapkan
                  </span>
                )}
              </TableCell>
              <TableCell className="whitespace-nowrap px-4 py-3 align-top">
                <ProjectStatusBadge status={b.project_status} />
              </TableCell>
              <TableCell className="whitespace-nowrap px-4 py-3 text-right align-top">
                {deletingId === b.id ? (
                  <span className="px-2 py-1.5 text-xs text-muted-foreground">
                    Menghapus…
                  </span>
                ) : (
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
                      className="text-destructive hover:text-destructive"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                      Hapus
                    </Button>
                  </div>
                )}
              </TableCell>
            </TableRow>
          ))}
          {loadingMore &&
            Array.from({ length: 3 }).map((_, i) => (
              <TableRow key={`loading-${i}`} aria-hidden="true">
                <TableCell colSpan={8} className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-11 w-11 shrink-0 rounded-lg" />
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
