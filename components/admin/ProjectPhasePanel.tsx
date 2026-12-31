"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  ChecklistItem,
  ChecklistPhase,
  ChecklistStatus,
  InvoiceStatus,
} from "@/lib/types";
import { phaseTitles } from "@/lib/checklist-phases";
import { Card, PanelHeader, formatDateTime } from "./ui";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { CheckIcon, PlusIcon, XIcon } from "./icons";

const btnPrimarySm =
  "inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90 disabled:opacity-50";
const btnSecondarySm =
  "inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground shadow-xs transition hover:bg-muted disabled:opacity-50";
const btnGhostSm =
  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-50";

const phaseHint: Record<ChecklistPhase, string> = {
  design: "Pilih desain produk atau unggah model sendiri.",
  stock_check:
    "Baris persiapan ditulis di halaman Checklist Persiapan. Status tiap baris terlihat di sini.",
  pickup: "Angkut barang dan cek alat menuju lokasi acara.",
  installation: "Pasang dekorasi di lokasi acara.",
  return:
    "Bongkar, periksa kerusakan, lalu catat pelunasan bila perlu.",
};

const prepStatusLabel: Partial<Record<ChecklistStatus, string>> = {
  pending: "Menunggu",
  in_stock: "Disiapkan",
  printed: "Sudah dicetak",
  need_order: "Perlu pesan",
  done: "Selesai",
};

type Patch = {
  id: string;
  status?: ChecklistStatus;
  note?: string;
  damaged?: boolean;
  charge_customer?: boolean;
};

export default function ProjectPhasePanel({
  bookingId,
  phase,
  rows,
  finalInvoice,
}: {
  bookingId: string;
  phase: ChecklistPhase;
  rows: ChecklistItem[];
  finalInvoice?: { id: string; status: InvoiceStatus } | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [damageRow, setDamageRow] = useState<ChecklistItem | null>(null);
  const [damageReason, setDamageReason] = useState("");
  const [damageCharge, setDamageCharge] = useState(false);

  const sorted = [...rows].sort((a, b) => a.sort_order - b.sort_order);
  const done = sorted.filter((r) => r.status === "done").length;
  const readOnly = phase === "stock_check";

  async function send(payload: Patch): Promise<boolean> {
    setBusy(true);
    setError(null);

    const res = await fetch("/api/admin/checklist-items", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setBusy(false);

    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      setError(body?.error ?? "Gagal mengubah checklist.");
      return false;
    }

    router.refresh();
    return true;
  }

  function changeStatus(row: ChecklistItem, status: ChecklistStatus) {
    if (phase === "return" && status === "pending") {
      void send({
        id: row.id,
        status,
        damaged: false,
        charge_customer: false,
      });
      return;
    }
    void send({ id: row.id, status });
  }

  async function handleNoteBlur(row: ChecklistItem) {
    const draft = noteDrafts[row.id];
    if (draft === undefined) return;

    setNoteDrafts((d) => {
      const next = { ...d };
      delete next[row.id];
      return next;
    });

    const note = draft.trim();
    if (note === (row.note ?? "")) return;

    await send({ id: row.id, note });
  }

  async function handleAddRow(e: React.FormEvent) {
    e.preventDefault();
    if (!newLabel.trim()) return;

    setBusy(true);
    setError(null);

    const res = await fetch("/api/admin/checklist-items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        booking_id: bookingId,
        phase,
        label: newLabel,
      }),
    });
    setBusy(false);

    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      setError(body?.error ?? "Gagal menambah baris.");
      return;
    }

    setNewLabel("");
    setAdding(false);
    router.refresh();
  }

  function openDamage(row: ChecklistItem) {
    setDamageRow(row);
    setDamageReason(row.note ?? "");
    setDamageCharge(row.charge_customer);
  }

  async function saveDamage() {
    if (!damageRow) return;
    const ok = await send({
      id: damageRow.id,
      status: "done",
      note: damageReason.trim(),
      damaged: true,
      charge_customer: damageCharge,
    });
    if (ok) {
      setDamageRow(null);
      setDamageReason("");
      setDamageCharge(false);
    }
  }

  function rowActions(row: ChecklistItem) {
    if (row.status === "done") {
      return (
        <button
          type="button"
          onClick={() => changeStatus(row, "pending")}
          disabled={busy}
          className={btnGhostSm}
        >
          Batalkan
        </button>
      );
    }

    if (readOnly) return null;

    if (phase === "return") {
      return (
        <>
          <button
            type="button"
            onClick={() => changeStatus(row, "done")}
            disabled={busy}
            className={btnPrimarySm}
          >
            Selesai
          </button>
          <button
            type="button"
            onClick={() => openDamage(row)}
            disabled={busy}
            className="inline-flex items-center gap-1 rounded-md border border-destructive/30 bg-background px-2.5 py-1 text-xs font-medium text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
          >
            Ada kerusakan
          </button>
        </>
      );
    }

    return (
      <>
        <button
          type="button"
          onClick={() => changeStatus(row, "done")}
          disabled={busy}
          className={btnPrimarySm}
        >
          Selesai
        </button>
        <button
          type="button"
          onClick={() => changeStatus(row, "pending")}
          disabled={busy}
          className={btnGhostSm}
        >
          Batalkan
        </button>
      </>
    );
  }

  const isDamageOpen = (row: ChecklistItem) => damageRow?.id === row.id;

  return (
    <Card className="lg:col-span-2">
      <PanelHeader
        title={`Kerjakan Fase ${phaseTitles[phase]}`}
        description={phaseHint[phase]}
        actions={
          <span className="text-xs text-muted-foreground tabular-nums">
            {done}/{sorted.length} selesai
          </span>
        }
      />
      <div className="p-4">
        {error && (
          <p
            role="alert"
            className="mb-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        )}

        {readOnly && (
          <div className="mb-3">
            <Link
              href={`/admin/checklists/${bookingId}`}
              className={btnSecondarySm}
            >
              Buka Checklist Persiapan →
            </Link>
          </div>
        )}

        {!readOnly && (
          <div className="mb-3">
            {adding ? (
              <form
                onSubmit={handleAddRow}
                className="flex gap-2 rounded-lg border border-border bg-muted/40 p-3"
              >
                <Input
                  type="text"
                  required
                  maxLength={200}
                  placeholder="mis. Cetak tulisan nama anak"
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                />
                <button
                  type="submit"
                  disabled={busy}
                  className={btnPrimarySm + " shrink-0"}
                >
                  Tambah
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdding(false);
                    setNewLabel("");
                  }}
                  className={btnSecondarySm + " shrink-0"}
                  aria-label="Batal tambah baris"
                >
                  <XIcon className="h-4 w-4" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className={btnSecondarySm}
              >
                <PlusIcon className="h-3.5 w-3.5" />
                Baris bebas
              </button>
            )}
          </div>
        )}

        {sorted.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Belum ada baris untuk fase ini.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {sorted.map((row) => (
              <li key={row.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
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
                      {row.status !== "done" && (
                        <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
                          {phase === "stock_check"
                            ? (prepStatusLabel[row.status] ?? "Menunggu")
                            : "Menunggu"}
                        </span>
                      )}
                      {row.damaged && (
                        <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
                          Rusak
                        </span>
                      )}
                      {row.damaged && row.charge_customer && (
                        <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                          Dibebankan ke customer
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {rowActions(row)}
                  </div>
                </div>

                {!readOnly ? (
                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                    <Input
                      type="text"
                      placeholder="Catatan…"
                      value={noteDrafts[row.id] ?? row.note ?? ""}
                      onChange={(e) =>
                        setNoteDrafts((d) => ({
                          ...d,
                          [row.id]: e.target.value,
                        }))
                      }
                      onBlur={() => handleNoteBlur(row)}
                      className="h-8 flex-1 rounded-md border border-transparent bg-muted/50 px-2 text-xs text-foreground transition hover:border-border focus:border-ring focus:bg-background focus:outline-hidden focus:ring-[3px] focus:ring-ring/50"
                    />
                    {row.completed_at && (
                      <span className="shrink-0">
                        Selesai {formatDateTime(row.completed_at)}
                      </span>
                    )}
                  </div>
                ) : (
                  row.note && (
                    <p className="text-xs text-muted-foreground">{row.note}</p>
                  )
                )}

                {isDamageOpen(row) && (
                  <div className="mt-2 space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                    <p className="text-xs font-medium text-destructive">
                      Catat kerusakan
                    </p>
                    <Textarea
                      rows={2}
                      value={damageReason}
                      onChange={(e) => setDamageReason(e.target.value)}
                      placeholder="Apa yang rusak dan penyebabnya…"
                      maxLength={500}
                    />
                    <Label className="flex items-center gap-2 text-xs text-foreground">
                      <input
                        type="checkbox"
                        checked={damageCharge}
                        onChange={(e) => setDamageCharge(e.target.checked)}
                        className="size-3.5 rounded-sm border-input"
                      />
                      Dibebankan ke customer
                    </Label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void saveDamage()}
                        disabled={busy || !damageReason.trim()}
                        className={btnPrimarySm}
                      >
                        Simpan kerusakan
                      </button>
                      <button
                        type="button"
                        onClick={() => setDamageRow(null)}
                        disabled={busy}
                        className={btnGhostSm}
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {phase === "return" && (
          <div className="mt-3 rounded-lg border border-border bg-muted/40 p-3">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Pelunasan
            </p>
            {finalInvoice ? (
              <Link
                href={`/admin/bookings/${bookingId}/invoice/${finalInvoice.id}`}
                className="mt-1 inline-flex text-sm font-medium text-foreground underline decoration-border underline-offset-2 hover:decoration-foreground"
              >
                Buka invoice pelunasan
                {finalInvoice.status === "paid" ? " · sudah lunas" : ""}
              </Link>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">
                Belum ada invoice pelunasan. Buat dari halaman booking.
              </p>
            )}
          </div>
        )}

        {phase !== "stock_check" &&
          sorted.length > 0 &&
          sorted.every((r) => r.status === "done") && (
            <p className="mt-3 flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400">
              <CheckIcon className="h-4 w-4" />
              Fase ini selesai.
            </p>
          )}
      </div>
    </Card>
  );
}
