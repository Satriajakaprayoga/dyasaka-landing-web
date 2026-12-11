"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  ChecklistPhase,
  ChecklistStatus,
  ProjectStatus,
  RentalStatus,
} from "@/lib/types";
import { phaseOrder, phaseTitles } from "@/lib/checklist-phases";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Badge,
  BookingStatusBadge,
  Card,
  ProjectStatusBadge,
  RentalStatusBadge,
  formatDate,
  formatDateTime,
} from "./ui";
import { ArrowLeftIcon } from "./icons";
import BookingLocationMap from "./BookingLocationMap";

export type StaffBooking = {
  id: string;
  customer_name: string;
  celebrant_name: string | null;
  phone: string;
  event_date: string;
  installation_date: string;
  event_address: string;
  event_latitude: number | null;
  event_longitude: number | null;
  event_map_url: string | null;
  theme: string | null;
  message: string | null;
  status: "pending" | "confirmed" | "done" | "cancelled";
  project_status: ProjectStatus;
  dp_received_at: string | null;
  product_name: string | null;
};

export type StaffItem = {
  id: string;
  item_name: string;
  base_unit: string;
  color: string | null;
  size: string | null;
  sku: string | null;
  quantity: number;
  is_included: boolean;
  rental_status: RentalStatus | null;
  checked_out_at: string | null;
  returned_at: string | null;
};

export type StaffChecklistRow = {
  id: string;
  booking_id: string;
  booking_item_id: string | null;
  phase: ChecklistPhase;
  label: string;
  status: ChecklistStatus;
  note: string | null;
  completed_at: string | null;
  sort_order: number;
  damaged: boolean;
  charge_customer: boolean;
};

type Props = {
  booking: StaffBooking;
  items: StaffItem[];
  checklist: StaffChecklistRow[];
};

function statusLabel(status: ChecklistStatus) {
  if (status === "done") return "Selesai";
  if (status === "in_stock") return "Disiapkan";
  if (status === "printed") return "Sudah dicetak";
  if (status === "need_order") return "Perlu pesan";
  return "Menunggu";
}

export default function StaffFieldworkView({
  booking,
  items,
  checklist,
}: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function send(body: Record<string, unknown>, key: string) {
    setBusy(key);
    setError(null);

    const res = await fetch("/api/admin/fieldwork", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const data = await res.json().catch(() => ({}));
    setBusy(null);

    if (!res.ok) {
      setError(data.error ?? "Gagal menyimpan perubahan.");
      return;
    }

    router.refresh();
  }

  function setChecklistStatus(row: StaffChecklistRow, status: ChecklistStatus) {
    void send(
      { action: "checklist-status", id: row.id, status },
      `checklist-${row.id}`,
    );
  }

  function saveNote(row: StaffChecklistRow, value: string) {
    const note = value.trim();
    if (note === (row.note ?? "")) return;
    void send(
      {
        action: "checklist-status",
        id: row.id,
        status: row.status,
        note,
      },
      `note-${row.id}`,
    );
  }

  function setRentalStatus(item: StaffItem, status: RentalStatus) {
    void send(
      { action: "rental-status", id: item.id, status },
      `rental-${item.id}`,
    );
  }

  const phases = phaseOrder
    .map((phase) => ({
      phase,
      rows: checklist
        .filter((row) => row.phase === phase)
        .sort((a, b) => a.sort_order - b.sort_order),
    }))
    .filter((group) => group.rows.length > 0);

  const done = checklist.filter((row) => row.status === "done").length;
  const orderTotal = checklist.length;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-4">
        <Link
          href="/admin/projects"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-foreground"
        >
          <ArrowLeftIcon className="h-4 w-4" />
          Project
        </Link>
        <span className="text-xs text-muted-foreground">
          {done}/{orderTotal} checklist selesai
        </span>
      </div>

      <div className="mb-6">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold text-foreground">
            {booking.customer_name}
          </h1>
          <BookingStatusBadge status={booking.status} />
          <ProjectStatusBadge status={booking.project_status} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {booking.product_name ?? "Booking custom"}
          {booking.celebrant_name
            ? ` · Untuk ${booking.celebrant_name}`
            : ""}{" "}
          · {formatDate(booking.event_date)}
        </p>
      </div>

      {error && (
        <p className="mb-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <Card className="mb-6 p-4">
        <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs text-muted-foreground">Acara</dt>
            <dd className="mt-0.5 text-foreground">
              {formatDate(booking.event_date)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Instalasi</dt>
            <dd className="mt-0.5 text-foreground">
              {formatDate(booking.installation_date)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Telepon</dt>
            <dd className="mt-0.5 text-foreground">
              <a
                href={`tel:${booking.phone}`}
                className="underline underline-offset-2"
              >
                {booking.phone}
              </a>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Tema</dt>
            <dd className="mt-0.5 text-foreground">{booking.theme || "—"}</dd>
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <dt className="text-xs text-muted-foreground">Lokasi</dt>
            <dd className="mt-0.5 whitespace-pre-line text-foreground">
              {booking.event_address}
            </dd>
            <BookingLocationMap
              address={booking.event_address}
              latitude={booking.event_latitude ?? null}
              longitude={booking.event_longitude ?? null}
              mapUrl={booking.event_map_url ?? null}
            />
          </div>
          {booking.message && (
            <div className="sm:col-span-2 lg:col-span-4">
              <dt className="text-xs text-muted-foreground">
                Pesan / catatan
              </dt>
              <dd className="mt-0.5 whitespace-pre-line text-foreground">
                {booking.message}
              </dd>
            </div>
          )}
        </dl>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-4 sm:p-5">
          <h2 className="mb-1 text-base font-semibold text-foreground">
            Checklist
          </h2>
          <p className="mb-4 text-xs text-muted-foreground">
            Tandai baris yang sudah selesai. Catatan tersimpan saat kolomnya
            ditinggalkan.
          </p>

          {phases.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              Belum ada checklist. Checklist dibuat saat DP diterima.
            </p>
          ) : (
            <div className="space-y-5">
              {phases.map(({ phase, rows }) => (
                <section key={phase}>
                  <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    {phaseTitles[phase]}
                  </h3>
                  <ul className="divide-y divide-border">
                    {rows.map((row) => {
                      const isBusy = busy === `checklist-${row.id}`;
                      return (
                        <li key={row.id} className="space-y-2 py-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="w-full min-w-0 sm:w-auto sm:flex-1">
                              <p
                                className={
                                  "text-sm " +
                                  (row.status === "done"
                                    ? "text-muted-foreground line-through"
                                    : "font-medium text-foreground")
                                }
                              >
                                {row.label}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
                                  {statusLabel(row.status)}
                                </span>
                                {row.damaged && (
                                  <Badge tone="red">Rusak</Badge>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 flex-wrap gap-1.5">
                              {row.status === "done" ? (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={isBusy}
                                  onClick={() =>
                                    setChecklistStatus(row, "pending")
                                  }
                                >
                                  Batalkan
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  disabled={isBusy}
                                  onClick={() =>
                                    setChecklistStatus(row, "done")
                                  }
                                >
                                  Selesai
                                </Button>
                              )}
                            </div>
                          </div>

                          <Input
                            type="text"
                            placeholder="Catatan…"
                            value={notes[row.id] ?? row.note ?? ""}
                            onChange={(e) =>
                              setNotes((current) => ({
                                ...current,
                                [row.id]: e.target.value,
                              }))
                            }
                            onBlur={(e) => saveNote(row, e.target.value)}
                            className="h-8 rounded-md border border-transparent bg-muted/50 px-2 text-xs text-foreground transition hover:border-border focus:border-ring focus:bg-background focus:outline-hidden focus:ring-[3px] focus:ring-ring/50"
                          />

                          {row.completed_at && (
                            <p className="text-[11px] text-muted-foreground">
                              Selesai {formatDateTime(row.completed_at)}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="mb-1 text-base font-semibold text-foreground">
            Barang
          </h2>
          <p className="mb-4 text-xs text-muted-foreground">
            Catat saat barang keluar dan kembali. Barang paket tetap tampil
            sebagai bagian acara.
          </p>

          {items.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">
              Belum ada barang pada booking ini.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {items.map((item) => {
                const isBusy = busy === `rental-${item.id}`;
                const variant = [item.color, item.size]
                  .filter(Boolean)
                  .join(", ");

                return (
                  <li key={item.id} className="py-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground">
                          {item.item_name}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {variant ? `${variant} · ` : ""}
                          {item.quantity} {item.base_unit}
                          {item.is_included ? " · bagian paket" : ""}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {item.rental_status ? (
                            <RentalStatusBadge status={item.rental_status} />
                          ) : (
                            <Badge tone="gray">Bahan habis pakai</Badge>
                          )}
                          {item.checked_out_at && (
                            <span className="text-[11px] text-muted-foreground">
                              Keluar {formatDateTime(item.checked_out_at)}
                            </span>
                          )}
                          {item.returned_at && (
                            <span className="text-[11px] text-muted-foreground">
                              Kembali {formatDateTime(item.returned_at)}
                            </span>
                          )}
                        </div>
                      </div>

                      {item.rental_status && (
                        <div className="flex shrink-0 flex-wrap gap-1.5">
                          {item.rental_status !== "checked_out" &&
                            item.rental_status !== "returned" && (
                              <Button
                                size="sm"
                                disabled={isBusy}
                                onClick={() =>
                                  setRentalStatus(item, "checked_out")
                                }
                              >
                                Keluar
                              </Button>
                            )}
                          {item.rental_status !== "returned" && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={isBusy}
                              onClick={() =>
                                setRentalStatus(item, "returned")
                              }
                            >
                              Kembali
                            </Button>
                          )}
                          {item.rental_status === "returned" && (
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={isBusy}
                              onClick={() =>
                                setRentalStatus(item, "reserved")
                              }
                            >
                              Batalkan
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
