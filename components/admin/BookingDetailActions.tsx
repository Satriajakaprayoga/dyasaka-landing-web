"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { InvoiceStatus, InvoiceType, ProjectStatus } from "@/lib/types";
import ConfirmModal from "./ConfirmModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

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
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground">Status Proyek</span>
        <Select
          value={projectStatus}
          disabled={busy}
          onValueChange={(value) =>
            patch({ project_status: value as ProjectStatus })
          }
        >
          <SelectTrigger className="w-44" aria-label="Status proyek">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {projectStatusOptions.map((s) => (
              <SelectItem key={s.value} value={s.value}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {dpReceivedAt ? (
        <Badge variant="secondary" className="h-9 px-3">
          DP Diterima
        </Badge>
      ) : (
        <Button type="button" onClick={markDpReceived} disabled={busy}>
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
          onClick={openDpInvoice}
          disabled={busy}
          title={
            dpReceivedAt
              ? undefined
              : "Biasanya dibuat saat meminta deposit dari pelanggan"
          }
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
          onClick={() => createInvoice("final")}
          disabled={busy}
        >
          {hasVoided ? "Terbitkan Ulang Invoice Final" : "Buat Invoice Final"}
        </Button>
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
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <Field>
            <FieldLabel htmlFor="dp-amount">Nominal DP (Rp)</FieldLabel>
            <Input
              id="dp-amount"
              type="number"
              min={1}
              step={1}
              value={dpAmount}
              onChange={(e) => setDpAmount(e.target.value)}
              placeholder="mis. 500000"
            />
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
