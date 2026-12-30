"use client";

import { useCallback, useEffect, useState } from "react";
import type { DateCapacity } from "@/lib/types";
import { formatDateID, todayKey } from "@/lib/date";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge, Card, EmptyState, Skeleton } from "./ui";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "./icons";
import { useSnackbar } from "./Snackbar";

const MAX_CAPACITY_LIMIT = 99;

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function monthLabel(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Date(year, monthNumber - 1, 1).toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
  });
}

function shiftMonth(month: string, delta: number) {
  const [year, monthNumber] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, monthNumber - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
}

function weekdayLabel(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("id-ID", {
    weekday: "long",
  });
}

function readCapacity(value: string) {
  const parsed = Number(value);
  if (
    !Number.isInteger(parsed) ||
    parsed < 1 ||
    parsed > MAX_CAPACITY_LIMIT
  ) {
    return null;
  }
  return parsed;
}

/**
 * Event-date capacity screen (Booking menu). Lists the date_capacity rows
 * of one month and lets the admin change max_capacity or add a date that
 * does not have a row yet. booked_count stays read-only — the DB trigger
 * derives it from confirmed bookings.
 */
export default function BookingCapacityView() {
  const { showSnackbar } = useSnackbar();

  const [month, setMonth] = useState(() => todayKey().slice(0, 7));
  const [items, setItems] = useState<DateCapacity[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Global default for dates that have no date_capacity row yet.
  const [defaultCapacity, setDefaultCapacity] = useState(1);
  const [defaultInput, setDefaultInput] = useState("1");
  const [savingDefault, setSavingDefault] = useState(false);

  const [newDate, setNewDate] = useState(() => todayKey());
  const [newCapacity, setNewCapacity] = useState("2");
  const [savingNew, setSavingNew] = useState(false);

  const load = useCallback(async (targetMonth: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(
        `/api/admin/date-capacity?month=${encodeURIComponent(targetMonth)}`,
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoadError(body.error ?? "Gagal memuat kapasitas tanggal");
        setItems([]);
        return;
      }
      setItems((body.items ?? []) as DateCapacity[]);
      const fetchedDefault = Number(body.default_capacity);
      if (Number.isInteger(fetchedDefault) && fetchedDefault >= 1) {
        setDefaultCapacity(fetchedDefault);
        setDefaultInput(String(fetchedDefault));
      }
    } catch {
      setLoadError("Gagal memuat kapasitas tanggal");
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(month);
  }, [month, load]);

  async function saveCapacity(eventDate: string, maxCapacity: number) {
    const res = await fetch("/api/admin/date-capacity", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event_date: eventDate, max_capacity: maxCapacity }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return (body.error as string | undefined) ?? "Gagal menyimpan kapasitas";
    }

    const saved = body.capacity as DateCapacity | undefined;
    if (saved) {
      const savedMonth = saved.event_date.slice(0, 7);
      if (savedMonth === month) {
        setItems((prev) =>
          [...prev.filter((row) => row.event_date !== saved.event_date), saved].sort(
            (a, b) => (a.event_date < b.event_date ? -1 : 1),
          ),
        );
      } else {
        setMonth(savedMonth);
      }
    }
    return null;
  }

  async function handleSaveDefault(e: React.FormEvent) {
    e.preventDefault();
    const capacity = readCapacity(defaultInput);
    if (capacity === null) {
      showSnackbar(`Kapasitas harus angka bulat 1–${MAX_CAPACITY_LIMIT}`, "error");
      return;
    }

    setSavingDefault(true);
    const res = await fetch("/api/admin/date-capacity", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ default_capacity: capacity }),
    });
    const body = await res.json().catch(() => ({}));
    setSavingDefault(false);

    if (!res.ok) {
      showSnackbar(
        (body.error as string | undefined) ?? "Gagal menyimpan kapasitas default",
        "error",
      );
      return;
    }

    setDefaultCapacity(capacity);
    setDefaultInput(String(capacity));
    showSnackbar(`Kapasitas default tanggal diset ke ${capacity}`, "success");
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!newDate) {
      showSnackbar("Pilih tanggal dulu", "error");
      return;
    }
    const capacity = readCapacity(newCapacity);
    if (capacity === null) {
      showSnackbar(`Kapasitas harus angka bulat 1–${MAX_CAPACITY_LIMIT}`, "error");
      return;
    }

    setSavingNew(true);
    const err = await saveCapacity(newDate, capacity);
    setSavingNew(false);

    if (err) {
      showSnackbar(err, "error");
      return;
    }
    showSnackbar(`Kapasitas ${formatDateID(newDate)} diset ke ${capacity}`, "success");
  }

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <form onSubmit={handleAdd} className="space-y-3">
          <p className="text-sm font-medium text-foreground">
            Atur kapasitas tanggal
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-44">
              <label
                htmlFor="capacity-date"
                className="mb-1 block text-xs font-medium text-muted-foreground"
              >
                Tanggal acara
              </label>
              <Input
                id="capacity-date"
                type="date"
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                required
              />
            </div>
            <div className="w-28">
              <label
                htmlFor="capacity-new"
                className="mb-1 block text-xs font-medium text-muted-foreground"
              >
                Maksimal booking
              </label>
              <Input
                id="capacity-new"
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_CAPACITY_LIMIT}
                step={1}
                value={newCapacity}
                onChange={(e) => setNewCapacity(e.target.value)}
                required
              />
            </div>
            <Button type="submit" disabled={savingNew} className="shrink-0">
              <PlusIcon className="h-4 w-4" />
              {savingNew ? "Menyimpan…" : "Simpan"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Tanggal yang belum diatur memakai kapasitas default ({defaultCapacity})
            saat booking pertama masuk. Menaikkan atau menurunkan kapasitas tidak
            membatalkan booking yang sudah ada.
          </p>
        </form>
      </Card>

      <Card className="p-4">
        <form onSubmit={handleSaveDefault} className="space-y-3">
          <p className="text-sm font-medium text-foreground">
            Kapasitas default tanggal
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-32">
              <label
                htmlFor="capacity-default"
                className="mb-1 block text-xs font-medium text-muted-foreground"
              >
                Maksimal booking
              </label>
              <Input
                id="capacity-default"
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_CAPACITY_LIMIT}
                step={1}
                value={defaultInput}
                onChange={(e) => setDefaultInput(e.target.value)}
                required
              />
            </div>
            <Button
              type="submit"
              disabled={savingDefault || Number(defaultInput) === defaultCapacity}
              className="shrink-0"
            >
              {savingDefault ? "Menyimpan…" : "Simpan default"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Dipakai untuk tanggal yang belum punya pengaturan sendiri. Tanggal
            yang sudah diatur di daftar bawah tetap memakai nilainya masing-masing.
          </p>
        </form>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            aria-label="Bulan sebelumnya"
            title="Bulan sebelumnya"
            className="size-8 shrink-0"
          >
            <ChevronLeftIcon className="h-4 w-4" />
          </Button>
          <p className="min-w-0 truncate text-sm font-semibold capitalize text-foreground">
            {monthLabel(month)}
          </p>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            aria-label="Bulan berikutnya"
            title="Bulan berikutnya"
            className="size-8 shrink-0"
          >
            <ChevronRightIcon className="h-4 w-4" />
          </Button>
        </div>

        {loading ? (
          <div className="space-y-4 p-4" aria-busy="true">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-3">
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-28" />
                </div>
                <Skeleton className="h-8 w-28 rounded-lg" />
              </div>
            ))}
          </div>
        ) : loadError ? (
          <EmptyState
            title="Gagal memuat"
            subtitle="Periksa koneksi internet Anda lalu coba lagi."
          >
            <Button type="button" variant="outline" onClick={() => load(month)}>
              Coba Lagi
            </Button>
          </EmptyState>
        ) : items.length === 0 ? (
          <EmptyState
            title="Belum ada pengaturan kapasitas di bulan ini"
            subtitle={`Semua tanggal di bulan ini masih memakai kapasitas default (${defaultCapacity}). Atur lewat form di atas.`}
          />
        ) : (
          <ul className="divide-y divide-border">
            {items.map((row) => (
              <CapacityRow
                key={`${row.event_date}-${row.max_capacity}`}
                row={row}
                onSave={saveCapacity}
              />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function CapacityRow({
  row,
  onSave,
}: {
  row: DateCapacity;
  onSave: (eventDate: string, maxCapacity: number) => Promise<string | null>;
}) {
  const { showSnackbar } = useSnackbar();
  const [value, setValue] = useState(String(row.max_capacity));
  const [busy, setBusy] = useState(false);

  const full = row.booked_count >= row.max_capacity;
  const dirty = Number(value) !== row.max_capacity;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const capacity = readCapacity(value);
    if (capacity === null) {
      showSnackbar(`Kapasitas harus angka bulat 1–${MAX_CAPACITY_LIMIT}`, "error");
      return;
    }

    setBusy(true);
    const err = await onSave(row.event_date, capacity);
    setBusy(false);

    if (err) {
      showSnackbar(err, "error");
      return;
    }
    showSnackbar(
      `Kapasitas ${formatDateID(row.event_date)} diset ke ${capacity}`,
      "success",
    );
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium text-foreground">
            {formatDateID(row.event_date)}
          </p>
          <Badge tone={full ? "red" : "green"}>
            {full ? "Penuh" : "Tersedia"}
          </Badge>
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {weekdayLabel(row.event_date)} · terisi {row.booked_count} dari{" "}
          {row.max_capacity} booking confirmed
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex shrink-0 items-center gap-2">
        <label
          htmlFor={`capacity-${row.event_date}`}
          className="text-xs text-muted-foreground"
        >
          Maks
        </label>
        <Input
          id={`capacity-${row.event_date}`}
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_CAPACITY_LIMIT}
          step={1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-label={`Kapasitas maksimal ${formatDateID(row.event_date)}`}
          className="w-20"
        />
        <Button type="submit" size="sm" disabled={busy || !dirty}>
          {busy ? "…" : "Simpan"}
        </Button>
      </form>
    </li>
  );
}
