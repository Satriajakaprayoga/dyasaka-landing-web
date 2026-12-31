"use client";

import { useCallback, useEffect, useState } from "react";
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
import { Badge, formatDate, formatTime } from "./ui";
import { useSnackbar } from "./Snackbar";

type CapacityBooking = {
  id: string;
  customer_name: string;
  celebrant_name: string | null;
  phone: string;
  event_time: string | null;
  product_name: string | null;
};

type Availability = {
  date: string;
  capacity: {
    event_date: string;
    max_capacity: number;
    booked_count: number;
  } | null;
  default_capacity: number;
  bookings: CapacityBooking[];
};

type Props = {
  open: boolean;
  eventDate: string;
  onClose: () => void;
};

/**
 * Fallback shown when the admin saves a confirmed booking onto a full date.
 * Lists the confirmed bookings that already hold the date, and offers two
 * actions: raise the date's max_capacity (+1) or re-check availability.
 */
export default function BookingCapacityModal({
  open,
  eventDate,
  onClose,
}: Props) {
  const { showSnackbar } = useSnackbar();
  const [data, setData] = useState<Availability | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async (date: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/admin/date-capacity?date=${encodeURIComponent(date)}`,
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError((body.error as string | undefined) ?? "Gagal memuat kapasitas");
        return;
      }
      setData(body as Availability);
    } catch {
      setError("Gagal memuat kapasitas");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !eventDate) return;
    const timer = setTimeout(() => void load(eventDate), 0);
    return () => clearTimeout(timer);
  }, [open, eventDate, load]);

  const maxCapacity =
    data?.capacity?.max_capacity ?? data?.default_capacity ?? 1;
  const bookedCount = data?.capacity?.booked_count ?? data?.bookings.length ?? 0;
  const available = data !== null && bookedCount < maxCapacity;

  async function handleAddCapacity() {
    if (!eventDate) return;
    const nextMax = bookedCount + 1;
    setAdding(true);
    try {
      const res = await fetch("/api/admin/date-capacity", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_date: eventDate, max_capacity: nextMax }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        showSnackbar(
          (body.error as string | undefined) ?? "Gagal menambah kapasitas",
          "error",
        );
        return;
      }
      showSnackbar(
        `Kapasitas ${formatDate(eventDate)} dinaikkan ke ${nextMax}`,
        "success",
      );
      await load(eventDate);
    } catch {
      showSnackbar("Gagal menambah kapasitas", "error");
    } finally {
      setAdding(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !adding) onClose();
      }}
    >
      <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-md">
        <DialogHeader className="flex-row items-start justify-between gap-3">
          <div>
            <DialogTitle className="text-base font-semibold text-foreground">
              {available ? "Tanggal Tersedia" : "Tanggal Sudah Penuh"}
            </DialogTitle>
            <DialogDescription className="mt-1 text-sm text-muted-foreground">
              {eventDate ? formatDate(eventDate) : ""} · terisi {bookedCount}{" "}
              dari {maxCapacity} booking confirmed
            </DialogDescription>
          </div>
          <DialogClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Tutup"
              disabled={adding}
            >
              <XIcon className="h-4 w-4" />
            </Button>
          </DialogClose>
        </DialogHeader>

        {loading && !data ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            Memuat…
          </p>
        ) : error ? (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Badge tone={available ? "green" : "red"}>
                {available ? "Tersedia" : "Penuh"}
              </Badge>
              {available && (
                <p className="text-xs text-muted-foreground">
                  Tutup modal ini, lalu klik Simpan Booking lagi.
                </p>
              )}
            </div>

            <div>
              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Sudah dibooking oleh
              </p>
              {data && data.bookings.length > 0 ? (
                <ul className="divide-y divide-border rounded-lg border border-border">
                  {data.bookings.map((b) => (
                    <li key={b.id} className="px-3 py-2">
                      <p className="text-sm font-medium text-foreground">
                        {b.customer_name}
                        {b.celebrant_name ? (
                          <span className="font-normal text-muted-foreground">
                            {" "}
                            · Untuk {b.celebrant_name}
                          </span>
                        ) : null}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {b.product_name ?? "Booking custom"}
                        {b.event_time ? ` · ${formatTime(b.event_time)}` : ""} ·{" "}
                        {b.phone}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground">
                  Belum ada booking confirmed di tanggal ini.
                </p>
              )}
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={() => void load(eventDate)}
            disabled={loading || adding || !eventDate}
          >
            {loading ? "Memeriksa…" : "Cek ketersediaan"}
          </Button>
          <Button
            type="button"
            onClick={handleAddCapacity}
            disabled={adding || loading || !data || available}
          >
            {adding
              ? "Menambah…"
              : `Tambah kapasitas (jadi ${bookedCount + 1})`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
