"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { InvoiceStatus, InvoiceType, ProjectStatus } from "@/lib/types";
import { btnPrimary, btnSecondary, inputClass, labelClass } from "./ui";
import ConfirmModal from "./ConfirmModal";

const projectStatusOptions: { value: ProjectStatus; label: string }[] = [
  { value: "not_started", label: "Belum Mulai" },
  { value: "preparing", label: "Persiapan" },
  { value: "ready", label: "Siap" },
  { value: "in_progress", label: "Berlangsung" },
  { value: "returning", label: "Pengembalian" },
  { value: "completed", label: "Proyek Selesai" },
];

export type InvoiceRef = {
  id: string;
  status: InvoiceStatus;
  invoice_type: InvoiceType;
};

type Props = {
  bookingId: string;
  dpReceivedAt: string | null;
  projectStatus: ProjectStatus;
  invoices: InvoiceRef[];
};

export default function BookingDetailActions({
  bookingId,
  dpReceivedAt,
  projectStatus,
  invoices,
}: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // DP invoices need a typed amount (the API stores it as the single
  // line), so the button opens a small form instead of creating blind.
  const [dpOpen, setDpOpen] = useState(false);
  const [dpAmount, setDpAmount] = useState("");
  const [dpNote, setDpNote] = useState("");

  async function patch(payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);

    try {
      const res = await fetch("/api/admin/bookings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: bookingId, ...payload }),
      });

      if (!res.ok) {
        const body = await res.json();
        setError(body.error ?? "Gagal menyimpan");
        return;
      }

      router.refresh();
    } catch {
      setError("Gagal terhubung ke server. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  async function createInvoice(
    invoiceType: InvoiceType,
    extra: Record<string, unknown> = {},
  ) {
    setBusy(true);
    setError(null);

    try {
      const res = await fetch("/api/admin/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          booking_id: bookingId,
          invoice_type: invoiceType,
          ...extra,
        }),
      });

      if (!res.ok) {
        const body = await res.json();
        setError(body.error ?? "Gagal membuat invoice");
        return;
      }

      const { invoice } = await res.json();
      router.push(`/admin/bookings/${bookingId}/invoice/${invoice.id}`);
    } catch {
      setError("Gagal terhubung ke server. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  function openDpInvoice() {
    setDpAmount("");
    setDpNote("");
    setError(null);
    setDpOpen(true);
  }

  async function submitDpInvoice() {
    const amount = Number(dpAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Nominal DP harus lebih besar dari 0.");
      return;
    }
    await createInvoice("dp", {
      amount,
      ...(dpNote.trim() ? { description: dpNote.trim() } : {}),
    });
  }

  function markDpReceived() {
    if (
      !confirm(
        "Tandai DP diterima? Checklist 5 fase (desain, persiapan, loading, instalasi, bongkar) akan dibuat otomatis.",
      )
    )
      return;

    void patch({ dp_received_at: new Date().toISOString() });
  }

  // One slot per type: a live (non-void) invoice shows as a link; a
  // voided one frees the slot for a replacement (void + reissue).
  const liveByType: Record<InvoiceType, InvoiceRef | undefined> = {
    dp: invoices.find((i) => i.invoice_type === "dp" && i.status !== "void"),
    final: invoices.find(
      (i) => i.invoice_type === "final" && i.status !== "void",
    ),
  };
  const hasVoided = invoices.some((i) => i.status === "void");

  return (
    <div className="flex flex-wrap items-center gap-2">
      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
          {error}
        </p>
      )}

      <label className="flex items-center gap-2 text-sm text-gray-500">
        Status Proyek
        <select
          value={projectStatus}
          disabled={busy}
          onChange={(e) =>
            patch({ project_status: e.target.value as ProjectStatus })
          }
          className={`${inputClass} w-auto`}
        >
          {projectStatusOptions.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </label>

      {dpReceivedAt ? (
        <span className={btnSecondary + " cursor-default"}>DP Diterima</span>
      ) : (
        <button
          type="button"
          onClick={markDpReceived}
          disabled={busy}
          className={btnPrimary}
        >
          Tandai DP Diterima
        </button>
      )}

      {liveByType.dp ? (
        <a
          href={`/admin/bookings/${bookingId}/invoice/${liveByType.dp.id}`}
          className={btnSecondary}
        >
          Invoice DP
        </a>
      ) : (
        <button
          type="button"
          onClick={openDpInvoice}
          disabled={busy}
          className={btnSecondary}
          title={
            dpReceivedAt
              ? undefined
              : "Biasanya dibuat saat meminta deposit dari pelanggan"
          }
        >
          + Invoice DP
        </button>
      )}

      {liveByType.final ? (
        <a
          href={`/admin/bookings/${bookingId}/invoice/${liveByType.final.id}`}
          className={btnPrimary}
        >
          Invoice Final
        </a>
      ) : (
        <button
          type="button"
          onClick={() => createInvoice("final")}
          disabled={busy}
          className={btnPrimary}
        >
          {hasVoided ? "Terbitkan Ulang Invoice Final" : "Buat Invoice Final"}
        </button>
      )}

      <ConfirmModal
        open={dpOpen}
        title="Buat Invoice DP"
        description="Nominal DP disimpan sebagai satu baris tagihan. Invoice dibuat sebagai draft — pilih rekening lalu terbitkan."
        confirmLabel="Buat Invoice DP"
        busyLabel="Membuat…"
        tone="primary"
        busy={busy}
        disabled={!Number.isFinite(Number(dpAmount)) || Number(dpAmount) <= 0}
        onConfirm={() => {
          void submitDpInvoice();
        }}
        onClose={() => {
          if (!busy) setDpOpen(false);
        }}
      >
        <div className="space-y-3">
          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
              {error}
            </p>
          )}
          <div>
            <label htmlFor="dp-amount" className={labelClass}>
              Nominal DP (Rp)
            </label>
            <input
              id="dp-amount"
              type="number"
              min={1}
              step={1}
              value={dpAmount}
              onChange={(e) => setDpAmount(e.target.value)}
              placeholder="mis. 500000"
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="dp-note" className={labelClass}>
              Keterangan (opsional)
            </label>
            <input
              id="dp-note"
              type="text"
              maxLength={200}
              value={dpNote}
              onChange={(e) => setDpNote(e.target.value)}
              placeholder="Deposit (DP)"
              className={inputClass}
            />
          </div>
        </div>
      </ConfirmModal>
    </div>
  );
}
