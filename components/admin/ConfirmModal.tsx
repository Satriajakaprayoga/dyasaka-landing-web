"use client";

import Link from "next/link";
import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatDate } from "./ui";

type Props = {
  open: boolean;
  title: string;
  description?: string;
  /** Impact list — blocker/cascade lines, rendered in a bordered box. */
  children?: React.ReactNode;
  confirmLabel?: string;
  /** Busy-state text on the confirm button (defaults to "Menghapus…"). */
  busyLabel?: string;
  /** "danger" (default) is the delete look; "primary" for non-destructive dialogs. */
  tone?: "danger" | "primary";
  busy?: boolean;
  /** Disables the confirm button (e.g. RESTRICT blockers found). */
  disabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

// Shared delete-confirmation dialog. Every admin delete opens this with a
// per-row impact check (see docs/routes/README.md "Delete confirmation").
export default function ConfirmModal({
  open,
  title,
  description,
  children,
  confirmLabel = "Hapus",
  busyLabel = "Menghapus…",
  tone = "danger",
  busy = false,
  disabled = false,
  onConfirm,
  onClose,
}: Props) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onClose();
      }}
    >
      <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-md" showCloseButton={false}>
        <DialogHeader className="flex-row items-start justify-between gap-3">
          <div>
            <DialogTitle className="text-base font-semibold text-foreground">
              {title}
            </DialogTitle>
            {description && (
              <DialogDescription className="mt-1.5 text-sm text-muted-foreground">
                {description}
              </DialogDescription>
            )}
          </div>
          <DialogClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Tutup"
              disabled={busy}
            >
              <XIcon className="h-4 w-4" />
            </Button>
          </DialogClose>
        </DialogHeader>

        {children && (
          <div className="max-h-60 space-y-1.5 overflow-y-auto rounded-lg border border-border bg-muted/40 p-3 text-sm">
            {children}
          </div>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={busy}
          >
            Batal
          </Button>
          <Button
            type="button"
            variant={tone === "primary" ? "default" : "destructive"}
            onClick={onConfirm}
            disabled={busy || disabled}
            title={disabled ? "Tidak dapat dilanjutkan" : undefined}
          >
            {busy ? busyLabel : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Impact link rows (shared by the per-feature modals) ----------

export type ImpactBookingRef = {
  id: string;
  customer_name: string;
  event_date: string;
  status?: string;
};

export type ImpactProductRef = { id: string; name: string };

const bookingStatusLabels: Record<string, string> = {
  pending: "Menunggu",
  confirmed: "Dikonfirmasi",
  done: "Selesai",
  cancelled: "Dibatalkan",
};

export function ModalLinkRow({
  href,
  main,
  sub,
  aside,
}: {
  href: string;
  main: React.ReactNode;
  sub?: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="-mx-1.5 flex items-center justify-between gap-2 rounded-md px-1.5 py-1 transition hover:bg-background"
    >
      <span className="min-w-0">
        <span className="block truncate font-medium text-foreground">
          {main}
        </span>
        {sub != null && (
          <span className="block truncate text-xs text-muted-foreground">{sub}</span>
        )}
      </span>
      {aside != null && (
        <span className="shrink-0 text-right text-xs">{aside}</span>
      )}
    </Link>
  );
}

/** Bookings rendered as links into the booking detail pages. Active
 * bookings (pending/confirmed) get a "akan dibatalkan" marker — used by
 * the product modal where the trigger cancels them. */
export function ImpactBookingList({
  bookings,
  max = 5,
}: {
  bookings: ImpactBookingRef[];
  max?: number;
}) {
  return (
    <>
      {bookings.slice(0, max).map((b) => {
        const active = b.status === "pending" || b.status === "confirmed";
        return (
          <ModalLinkRow
            key={b.id}
            href={`/admin/bookings/${b.id}`}
            main={b.customer_name}
            sub={formatDate(b.event_date)}
            aside={
              b.status ? (
                <span
                  className={
                    active
                      ? "font-medium text-destructive"
                      : "text-muted-foreground"
                  }
                >
                  {active
                    ? "akan dibatalkan"
                    : bookingStatusLabels[b.status] ?? b.status}
                </span>
              ) : undefined
            }
          />
        );
      })}
      {bookings.length > max && (
        <p className="text-xs text-muted-foreground">
          +{bookings.length - max} booking lainnya
        </p>
      )}
    </>
  );
}

/** Products rendered as links into the recipe editor. */
export function ImpactProductList({
  products,
  max = 5,
}: {
  products: ImpactProductRef[];
  max?: number;
}) {
  return (
    <>
      {products.slice(0, max).map((p) => (
        <ModalLinkRow
          key={p.id}
          href={`/admin/products/${p.id}/edit`}
          main={p.name}
        />
      ))}
      {products.length > max && (
        <p className="text-xs text-muted-foreground">
          +{products.length - max} produk lainnya
        </p>
      )}
    </>
  );
}
