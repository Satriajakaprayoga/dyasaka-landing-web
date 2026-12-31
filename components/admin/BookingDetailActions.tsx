"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { BookingStatus, InvoiceStatus, InvoiceType } from "@/lib/types";
import { formatRupiah } from "./ui";
import ConfirmModal from "./ConfirmModal";
import { EllipsisVerticalIcon } from "./icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type InvoiceRef = {
  id: string;
  status: InvoiceStatus;
  invoice_type: InvoiceType;
};

type Props = {
  bookingId: string;
  bookingStatus: BookingStatus;
  dpReceivedAt: string | null;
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
  const [dpReceivedOpen, setDpReceivedOpen] = useState(false);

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

  async function markDpReceived() {
    await patch({ dp_received_at: new Date().toISOString() });
    setDpReceivedOpen(false);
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
      : "Klik Konfirmasi Booking dulu sebelum membuat invoice";
  // Preparation may only start on a confirmed booking. A project in
  // /admin/projects is always a confirmed (or done) booking.
  const canStartPrep = canInvoice;
  const prepLockHint =
    bookingStatus === "cancelled"
      ? "Booking dibatalkan — persiapan tidak bisa dimulai"
      : "Klik Konfirmasi Booking dulu sebelum memulai persiapan";
  const remaining = Math.max(total - paid, 0);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Aksi pembayaran"
            title="Aksi pembayaran"
            className="-mr-1.5 h-8 w-8 shrink-0"
          >
            <EllipsisVerticalIcon className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          {error && (
            <p className="px-2 py-1.5 text-xs text-destructive">{error}</p>
          )}
          {dpReceivedAt ? (
            <DropdownMenuItem disabled>Persiapan Sudah Dimulai</DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              disabled={busy || !canStartPrep}
              title={canStartPrep ? undefined : prepLockHint}
              onSelect={() => {
                setError(null);
                setDpReceivedOpen(true);
              }}
            >
              Mulai Persiapan
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          {liveByType.dp ? (
            <DropdownMenuItem asChild>
              <Link href={`/admin/bookings/${bookingId}/invoice/${liveByType.dp.id}`}>
                Invoice DP
              </Link>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              disabled={busy || !canInvoice}
              title={
                canInvoice
                  ? "Invoice DP menampilkan rincian biaya acara dan menagih uang muka"
                  : invoiceLockHint
              }
              onSelect={() => {
                openDpInvoice();
              }}
            >
              + Invoice DP
            </DropdownMenuItem>
          )}
          {liveByType.final ? (
            <DropdownMenuItem asChild>
              <Link href={`/admin/bookings/${bookingId}/invoice/${liveByType.final.id}`}>
                Invoice Final
              </Link>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              disabled={busy || !canInvoice}
              title={
                canInvoice
                  ? "Invoice final menagih seluruh paket, tambahan, dan ongkir"
                  : invoiceLockHint
              }
              onSelect={(e) => {
                e.preventDefault();
                setError(null);
                void createInvoice("final");
              }}
            >
              {hasVoided ? "Terbitkan Ulang Invoice Final" : "Buat Invoice Final"}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmModal
        open={dpReceivedOpen}
        title="Mulai Persiapan"
        description="Mulai persiapan acara ini. Checklist 5 fase (desain, persiapan, muat barang, instalasi, bongkar) akan dibuat otomatis. Tindakan ini tidak membuat invoice."
        confirmLabel="Mulai Persiapan"
        busyLabel="Menyimpan…"
        tone="primary"
        busy={busy}
        onConfirm={() => {
          void markDpReceived();
        }}
        onClose={() => {
          if (!busy) setDpReceivedOpen(false);
        }}
      >
        {error && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </ConfirmModal>

      <ConfirmModal
        open={dpOpen}
        title="Buat Invoice DP"
        description="Rincian biaya acara (paket, item, ongkir) otomatis masuk ke invoice; nominal DP menjadi yang ditagih sekarang. Invoice dibuat sebagai draft — pilih rekening lalu terbitkan."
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
            <MoneyInput
              id="dp-amount"
              min={1}
              value={dpAmount}
              onValueChange={setDpAmount}
              placeholder="mis. 500.000"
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
    </>
  );
}
