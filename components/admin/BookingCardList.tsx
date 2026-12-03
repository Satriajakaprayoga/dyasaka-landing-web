"use client";

import Link from "next/link";
import type { BookingStatus } from "@/lib/types";
import {
  bookingStatusOptions,
  type BookingRow,
} from "./BookingsTable";
import {
  BookingStatusBadge,
  Card,
  ProjectStatusBadge,
  Skeleton,
  formatDate,
} from "./ui";
import { EyeIcon, PencilIcon, TrashIcon } from "./icons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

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
        <Card key={b.id} className="flex flex-col p-4 transition hover:shadow-md">
          <div className="flex items-center justify-between gap-2">
            <Link
              href={`/admin/bookings/${b.id}`}
              className="text-sm font-semibold text-foreground hover:underline underline-offset-2"
            >
              {formatDate(b.event_date)}
            </Link>
            <BookingStatusBadge status={b.status} />
          </div>

          <div className="mt-2 min-w-0">
            <Link
              href={`/admin/bookings/${b.id}`}
              className="block truncate text-sm font-medium text-foreground hover:underline underline-offset-2"
            >
              {b.customer_name}
            </Link>
            <p className="truncate text-xs text-muted-foreground">{b.phone}</p>
            {b.celebrant_name && (
              <p className="truncate text-xs text-muted-foreground">
                Untuk {b.celebrant_name}
              </p>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary">
              {b.products?.name ?? "Custom"}
            </Badge>
            {b.theme && (
              <Badge variant="outline" className="max-w-full truncate">
                {b.theme}
              </Badge>
            )}
          </div>

          {/* Inline status editing + project stage mirror, same as the
              table row. */}
          <div className="mt-3 flex items-center gap-2">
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
            <ProjectStatusBadge status={b.project_status} />
          </div>

          {/* mt-auto pins actions to the bottom so grid rows stretch
              to equal heights. */}
          <div className="mt-auto pt-3">
            <div className="flex gap-2 border-t border-border pt-3 md:justify-end">
              <Button
                asChild
                variant="outline"
                className="min-h-11 flex-1 md:min-h-8 md:flex-none"
              >
                <Link href={`/admin/bookings/${b.id}`}>
                  <EyeIcon className="h-3.5 w-3.5" />
                  Detail
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="min-h-11 flex-1 md:min-h-8 md:flex-none"
              >
                <Link href={`/admin/bookings/${b.id}/edit`}>
                  <PencilIcon className="h-3.5 w-3.5" />
                  Ubah
                </Link>
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => onDelete(b)}
                disabled={deletingId === b.id}
                className="min-h-11 flex-1 md:min-h-8 md:flex-none"
              >
                <TrashIcon className="h-3.5 w-3.5" />
                {deletingId === b.id ? "…" : "Hapus"}
              </Button>
            </div>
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

function BookingCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex flex-col rounded-xl border border-border bg-card p-4 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-5 w-20 shrink-0 rounded-full" />
      </div>
      <Skeleton className="mt-2 h-4 w-2/3" />
      <Skeleton className="mt-1.5 h-3 w-1/2" />
      <div className="mt-2 flex gap-1.5">
        <Skeleton className="h-5 w-24 rounded-full" />
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
      <Skeleton className="mt-3 h-8 w-32 rounded-lg" />
      <div className="mt-3 flex gap-2 border-t border-border pt-3 md:justify-end">
        <Skeleton className="h-11 flex-1 rounded-lg md:h-9 md:w-24" />
        <Skeleton className="h-11 flex-1 rounded-lg md:h-9 md:w-24" />
        <Skeleton className="h-11 flex-1 rounded-lg md:h-9 md:w-24" />
      </div>
    </div>
  );
}
