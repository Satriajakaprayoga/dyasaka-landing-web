"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type {
  BookingStatus,
  InvoiceStatus,
  InvoiceType,
  ProjectStatus,
} from "@/lib/types";
import { formatRupiah } from "./ui";
import ConfirmModal from "./ConfirmModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Field, FieldLabel } from "@/components/ui/field";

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
  bookingStatus: BookingStatus;
  dpReceivedAt: string | null;
  projectStatus: ProjectStatus;
  invoices: InvoiceRef[];
  /** Billed total mirroring the final-invoice builder. */
  total: number;
  /** Net payments already recorded in the ledger. */
  paid: number;
};

export default function BookingDetailActions({
  bookingId,
  bookingStatus,
  dpReceivedAt,
  projectStatus,
  invoices,
  total,
  paid,
}: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // DP invoices need a typed amount (the API stores it as the single
  // line), so the button opens a small form instead of creating blind.
  const [dpOpen, setDpOpen] = useState(false);
  const [dpAmount, setDpAmount] = useState("");
  const [dpNote, setDpNote] = useState("");
  // window.confirm is suppressed in some phone in-app browsers, which made
  // this button look dead on mobile. Use the in-page dialog instead.
  const [dpConfirmOpen, setDpConfirmOpen] = useState(false);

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
    setDpConfirmOpen(false);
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
  // Issuing an invoice is only possible once the booking is confirmed
  // (the API enforces it on issue); gate creation here too so the button
  // does not lead into a dead end.
  const canInvoice = bookingStatus === "confirmed" || bookingStatus === "done";
  const invoiceLockHint =
    bookingStatus === "cancelled"
      ? "Booking dibatalkan — invoice tidak bisa dibuat"
      : "Konfirmasi booking lewat Ubah sebelum membuat invoice";
  const remaining = Math.max(total - paid, 0);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {error && (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <Button asChild variant="outline">
        <a href={`/admin/bookings/${bookingId}/edit`}>Ubah</a>
      </Button>

      {/* Status is derived from checklist progress by a database trigger;
          the admin no longer sets it by hand here. */}
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground">Status Proyek</span>
        <Badge variant="secondary" className="h-9 px-3">
          {projectStatusOptions.find((s) => s.value === projectStatus)
            ?.label ?? projectStatus}
        </Badge>
      </div>

      {dpReceivedAt ? (
        <Badge variant="secondary" className="h-9 px-3">
          DP Diterima
        </Badge>
      ) : (
        <Button
          type="button"
          onClick={() => setDpConfirmOpen(true)}
          disabled={busy}
        >
          Tandai DP Diterima
        </Button>
      )}

      {liveByType.dp ? (
        <Button asChild variant="outline">
          <a href={`/admin/bookings/${bookingId}/invoice/${liveByType.dp.id}`}>
            Invoice DP
          </a>
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            if (!canInvoice) {
              setError(invoiceLockHint);
              return;
            }
            openDpInvoice();
          }}
          disabled={busy}
          aria-disabled={!canInvoice || undefined}
          title={canInvoice ? "Invoice DP hanya menagih uang muka" : invoiceLockHint}
          className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        >
          + Invoice DP
        </Button>
      )}

      {liveByType.final ? (
        <Button asChild>
          <a href={`/admin/bookings/${bookingId}/invoice/${liveByType.final.id}`}>
            Invoice Final
          </a>
        </Button>
      ) : (
        <Button
          type="button"
          onClick={() => {
            if (!canInvoice) {
              setError(invoiceLockHint);
              return;
            }
            void createInvoice("final");
          }}
          disabled={busy}
          aria-disabled={!canInvoice || undefined}
          title={
            canInvoice
              ? "Invoice final menagih seluruh paket, add-on, dan ongkir"
              : invoiceLockHint
          }
          className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        >
          {hasVoided ? "Terbitkan Ulang Invoice Final" : "Buat Invoice Final"}
        </Button>
      )}

      {!canInvoice && (
        <p className="w-full text-xs text-muted-foreground">
          {invoiceLockHint}. Tombol invoice tetap terlihat agar alurnya jelas,
          tetapi baru bisa dipakai setelah status booking sesuai.
        </p>
      )}

      <ConfirmModal
        open={dpConfirmOpen}
        title="Tandai DP diterima?"
        description="Checklist 5 fase (desain, persiapan, loading, instalasi, bongkar) akan dibuat otomatis."
        confirmLabel="Tandai DP Diterima"
        busyLabel="Menyimpan…"
        tone="primary"
        busy={busy}
        onConfirm={markDpReceived}
        onClose={() => {
          if (!busy) setDpConfirmOpen(false);
        }}
      >
        <p className="text-muted-foreground">
          Setelah ditandai, checklist persiapan langsung dibuat dan tim bisa
          mulai bekerja.
        </p>
      </ConfirmModal>

      <ConfirmModal
        open={dpOpen}
        title="Buat Invoice DP"
        description="Invoice DP hanya menagih uang muka. Invoice final nanti menagih seluruh paket, add-on, dan ongkir. Invoice dibuat sebagai draft — pilih rekening lalu terbitkan."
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
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <Field>
            <div className="flex items-end justify-between gap-2">
              <FieldLabel htmlFor="dp-amount">Nominal DP (Rp)</FieldLabel>
              {remaining > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setDpAmount(String(remaining));
                    if (!dpNote.trim()) setDpNote("Pelunasan");
                  }}
                  className="text-xs font-medium text-foreground underline underline-offset-2 hover:no-underline"
                >
                  Bayar lunas ({formatRupiah(remaining)})
                </button>
              )}
            </div>
            <Input
              id="dp-amount"
              type="number"
              min={1}
              step={1}
              value={dpAmount}
              onChange={(e) => setDpAmount(e.target.value)}
              placeholder="mis. 500000"
            />
            <p className="text-xs text-muted-foreground">
              Sisa tagihan saat ini {formatRupiah(remaining)} dari total{" "}
              {formatRupiah(total)}. Tombol &ldquo;Bayar lunas&rdquo; mengisi
              nominal sisa tersebut.
            </p>
          </Field>
          <Field>
            <FieldLabel htmlFor="dp-note">Keterangan (opsional)</FieldLabel>
            <Input
              id="dp-note"
              type="text"
              maxLength={200}
              value={dpNote}
              onChange={(e) => setDpNote(e.target.value)}
              placeholder="Deposit (DP)"
            />
          </Field>
        </div>
      </ConfirmModal>
    </div>
  );
}
