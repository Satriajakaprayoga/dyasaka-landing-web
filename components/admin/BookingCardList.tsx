"use client";

import Link from "next/link";
import type { BookingStatus } from "@/lib/types";
import {
  bookingProductCover,
  bookingStatusOptions,
  type BookingRow,
} from "./BookingsTable";
import {
  Card,
  ProjectStatusBadge,
  Skeleton,
  formatDate,
  formatTime,
} from "./ui";
import {
  EllipsisVerticalIcon,
  EyeIcon,
  PackageIcon,
  PencilIcon,
  TrashIcon,
  WhatsAppIcon,
} from "./icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { buildWhatsAppLink, normalizePhoneToWa } from "@/lib/booking-helpers";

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

// Card view — the phone default (1 column) and the desktop/tablet
// alternative via the view toggle (2–3 columns). Presentation only:
// data, filters and the delete/status flows live in BookingsView. The
// inline status select is preserved here too — status changes are the
// most common phone action on this list.
export default function BookingCardList({
  items,
  deletingId,
  statusBusyId,
  loadingMore = false,
  onStatusChange,
  onDelete,
}: Props) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
      {items.map((b) => (
        <Card key={b.id} className="flex flex-col p-3 md:p-4">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <Link
                href={`/admin/bookings/${b.id}`}
                className="min-w-0 text-sm font-semibold uppercase leading-snug text-foreground underline-offset-4 hover:underline"
              >
                {b.customer_name}
              </Link>
              <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                {formatDate(b.event_date)}
                {b.event_time ? ` · ${formatTime(b.event_time)}` : ""}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Aksi booking ${b.customer_name}`}
                    title="Aksi"
                    className="-mr-1.5 -mt-1 h-8 w-8 shrink-0"
                  >
                    <EllipsisVerticalIcon className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>Ganti status</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                      {bookingStatusOptions.map((s) => (
                        <DropdownMenuItem
                          key={s.value}
                          disabled={statusBusyId === b.id || b.status === s.value}
                          onSelect={() => onStatusChange(b, s.value)}
                        >
                          {s.label}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                  <DropdownMenuItem asChild>
                    <Link href={`/admin/bookings/${b.id}/edit`}>
                      <PencilIcon className="h-4 w-4" />
                      Ubah
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={deletingId === b.id}
                    onSelect={() => onDelete(b)}
                  >
                    <TrashIcon className="h-4 w-4" />
                    Hapus
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <div className="mt-2 flex gap-3">
            <ProductPhoto b={b} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <Link
                  href={`/admin/bookings/${b.id}`}
                  className="min-w-0 truncate text-sm font-medium text-foreground underline-offset-4 hover:underline"
                >
                  {b.products?.name ?? "Custom"}
                </Link>
                <div className="shrink-0">
                  <ProjectStatusBadge status={b.project_status} />
                </div>
              </div>
              {b.theme && (
                <div className="mt-1 min-w-0 text-xs text-muted-foreground">
                  <p>Tema:</p>
                  <p className="truncate font-medium text-foreground">
                    {b.theme}
                  </p>
                </div>
              )}
              {b.celebrant_name && (
                <p className="truncate text-xs text-muted-foreground">
                  Untuk {b.celebrant_name}
                </p>
              )}
              <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                <span className="font-medium text-foreground">Catatan:</span>{" "}
                {b.message?.trim() ? b.message : "--"}
              </p>
            </div>
          </div>

          {/* mt-auto pins actions to the bottom so grid rows stretch
              to equal heights. */}
          <div className="mt-auto flex gap-2 pt-3">
            <Button
              asChild
              className="min-h-10 flex-1 md:min-h-8 md:px-4"
            >
              <Link href={`/admin/bookings/${b.id}`}>
                <EyeIcon className="h-3.5 w-3.5" />
                Detail
              </Link>
            </Button>
            {b.phone && (
              <Button
                asChild
                variant="ghost"
                aria-label={`Hubungi WhatsApp ${b.customer_name}`}
                title="WhatsApp"
                className="min-h-10 w-10 shrink-0 md:min-h-8 md:w-9"
              >
                <a
                  href={buildWhatsAppLink(
                    normalizePhoneToWa(b.phone),
                    `Halo ${b.customer_name}, saya dari admin ingin menghubungi terkait booking Anda.`,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <WhatsAppIcon className="h-4 w-4" />
                </a>
              </Button>
            )}
          </div>
        </Card>
      ))}
      {loadingMore &&
        Array.from({ length: 3 }).map((_, i) => (
          <BookingCardSkeleton key={`loading-${i}`} />
        ))}
    </div>
  );
}

/** Booked product cover, same shape as the product list photo. */
function ProductPhoto({ b }: { b: BookingRow }) {
  const cover = bookingProductCover(b);
  const dpPaid = Boolean(b.dp_received_at);
  return (
    <div className="relative aspect-[5/6] w-16 shrink-0 overflow-hidden rounded-xl border border-border bg-muted sm:w-20">
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={cover.image_url}
          alt={b.products?.name ?? "Produk"}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center">
          <PackageIcon className="h-5 w-5 text-muted-foreground" />
        </span>
      )}
      {/* Preparation status as plain typography over a translucent strip on the photo. */}
      <span
        className={
          "absolute inset-x-0 bottom-0 py-0.5 text-center text-[10px] font-semibold uppercase leading-tight tracking-wide " +
          (dpPaid
            ? "bg-emerald-600/85 text-white"
            : "bg-amber-500/90 text-amber-950")
        }
      >
        {dpPaid ? "Sudah Disiapkan" : "Belum Disiapkan"}
      </span>
    </div>
  );
}

function BookingCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex flex-col rounded-xl border border-border bg-card p-3 shadow-xs md:p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-3 w-16" />
        </div>
        <Skeleton className="h-8 w-8 shrink-0 rounded-lg" />
      </div>
      <div className="mt-2 flex gap-3">
        <Skeleton className="aspect-[5/6] w-16 shrink-0 rounded-xl sm:w-20" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-5 w-20 shrink-0 rounded-full" />
          </div>
          <div className="mt-1 flex flex-col gap-1">
            <Skeleton className="h-3 w-10" />
            <Skeleton className="h-3 w-16" />
          </div>
          <Skeleton className="mt-1 h-3 w-2/5" />
          <Skeleton className="mt-1.5 h-3 w-full" />
          <Skeleton className="mt-1 h-3 w-4/5" />
        </div>
      </div>
      <div className="mt-auto flex gap-2 pt-3">
        <Skeleton className="h-10 flex-1 rounded-lg md:h-8" />
        <Skeleton className="h-10 w-10 shrink-0 rounded-lg md:h-8 md:w-9" />
      </div>
    </div>
  );
}
