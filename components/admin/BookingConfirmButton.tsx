"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import ConfirmModal from "./ConfirmModal";
import { Button } from "@/components/ui/button";
import { MoneyInput } from "@/components/ui/money-input";
import { Field, FieldLabel } from "@/components/ui/field";

type Props = {
  bookingId: string;
  /** Current transport fee, prefilled into the ongkir input. */
  transportFee: number | null;
};

export default function BookingConfirmButton({ bookingId, transportFee }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fee, setFee] = useState(
    transportFee != null ? String(transportFee) : "",
  );

  function openModal() {
    setFee(transportFee != null ? String(transportFee) : "");
    setError(null);
    setOpen(true);
  }

  async function submit() {
    setBusy(true);
    setError(null);

    try {
      const res = await fetch("/api/admin/bookings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: bookingId,
          status: "confirmed",
          transport_fee: fee.trim() === "" ? null : Number(fee),
        }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body.error ?? "Gagal mengonfirmasi booking");
        return;
      }

      setOpen(false);
      router.refresh();
    } catch {
      setError("Gagal terhubung ke server. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button type="button" onClick={openModal} disabled={busy}>
        Konfirmasi Booking
      </Button>

      <ConfirmModal
        open={open}
        title="Konfirmasi Booking"
        description="Isi ongkir yang ditagihkan ke customer. Setelah disimpan, status booking otomatis menjadi Dikonfirmasi."
        confirmLabel="Simpan & Konfirmasi"
        busyLabel="Menyimpan…"
        tone="primary"
        busy={busy}
        onConfirm={() => {
          void submit();
        }}
        onClose={() => {
          if (!busy) setOpen(false);
        }}
      >
        <div className="space-y-3">
          {error && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}
          <Field>
            <FieldLabel htmlFor="confirm-transport-fee">Ongkir (Rp)</FieldLabel>
            <MoneyInput
              id="confirm-transport-fee"
              min={0}
              value={fee}
              onValueChange={setFee}
              placeholder="mis. 150.000"
            />
            <p className="text-xs text-muted-foreground">
              Ongkir masuk ke tagihan customer. Kosongkan jika tanpa ongkir.
            </p>
          </Field>
        </div>
      </ConfirmModal>
    </>
  );
}
