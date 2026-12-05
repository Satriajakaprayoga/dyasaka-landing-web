"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type {
  BookingStaff,
  BookingStatus,
  StaffMember,
  TransactionCategory,
} from "@/lib/types";
import { todayKey } from "@/lib/date";
import {
  Badge,
  Card,
  EmptyState,
  formatRupiah,
} from "@/components/admin/ui";
import { PlusIcon, TrashIcon, UserIcon, WalletIcon } from "@/components/admin/icons";
import ConfirmModal from "@/components/admin/ConfirmModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

export type StaffAssignmentRow = BookingStaff & {
  staff: { name: string } | null;
};

const statusBadge: Record<BookingStaff["status"], { label: string; tone: "amber" | "green" | "gray" }> = {
  planned: { label: "Rencana", tone: "amber" },
  confirmed: { label: "Dikonfirmasi", tone: "green" },
  cancelled: { label: "Dibatalkan", tone: "gray" },
};

export default function BookingStaffPanel({
  bookingId,
  bookingLabel,
  bookingStatus,
  staff,
  assignments,
  paidByAssignment,
  doubleBooked,
  categories,
}: {
  bookingId: string;
  bookingLabel: string;
  bookingStatus: BookingStatus;
  staff: StaffMember[];
  assignments: StaffAssignmentRow[];
  paidByAssignment: Record<string, number>;
  doubleBooked: Record<string, string[]>;
  categories: TransactionCategory[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payFormFor, setPayFormFor] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<StaffAssignmentRow | null>(null);
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [payValue, setPayValue] = useState("");
  // Controlled so the submit button can enforce the same cap as the API.
  const [payAmount, setPayAmount] = useState("");

  const activeStaff = staff.filter((s) => s.is_active);
  const expectedTotal = assignments
    .filter((a) => a.status !== "cancelled")
    .reduce((sum, a) => sum + Number(a.planned_pay), 0);

  async function api(url: string, method: string, body?: unknown) {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      let message = `Gagal (HTTP ${res.status})`;
      try {
        const b = await res.json();
        if (b.error) message = b.error;
      } catch {
        // HTML error page — keep the generic message.
      }
      throw new Error(message);
    }
    return res.json();
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setBusy(false);
    }
  }

  async function handleAdd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = form.elements;
    await run(async () => {
      await api("/api/admin/booking-staff", "POST", {
        booking_id: bookingId,
        staff_id: selectedStaffId,
        role: (f.namedItem("role") as HTMLInputElement).value,
        // Empty falls back to the API's event_rate prefill; a typed 0
        // stays 0 and is respected.
        planned_pay: payValue,
      });
      form.reset();
      setSelectedStaffId("");
      setPayValue("");
    });
  }

  async function handlePay(e: React.FormEvent<HTMLFormElement>, a: StaffAssignmentRow) {
    e.preventDefault();
    const f = e.currentTarget.elements;
    const categoryId = (f.namedItem("category_id") as HTMLSelectElement).value;
    if (!categoryId) {
      setError("Kategori pengeluaran tidak tersedia");
      return;
    }

    // Mirror POST /api/admin/transactions before sending, so an invalid
    // amount never becomes a server round trip.
    const paid = paidByAssignment[a.id] ?? 0;
    const remaining = Math.max(Number(a.planned_pay) - paid, 0);
    const amount = Number(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Nominal pembayaran harus lebih dari 0");
      return;
    }
    if (amount > remaining) {
      setError("Nominal melebihi sisa bayar penugasan");
      return;
    }

    await run(async () => {
      // Paying implies the assignment is confirmed; avoid asking for two
      // separate actions. The explicit Konfirmasi button stays available.
      if (a.status === "planned") {
        await api("/api/admin/booking-staff", "PATCH", {
          id: a.id,
          status: "confirmed",
        });
      }
      await api("/api/admin/transactions", "POST", {
        direction: "out",
        amount: amount,
        transaction_date: (f.namedItem("transaction_date") as HTMLInputElement).value,
        category_id: categoryId,
        description: (f.namedItem("description") as HTMLInputElement).value,
        booking_id: bookingId,
        booking_staff_id: a.id,
        staff_id: a.staff_id,
      });
      setPayFormFor(null);
    });
  }

  const defaultCategory =
    categories.find((c) => c.name === "Helper pay") ?? categories[0] ?? null;

  return (
    <Card>
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-foreground">Staff &amp; Helper</p>
          <p className="text-xs text-muted-foreground">
            Rencana bayar {formatRupiah(expectedTotal)} ·{" "}
            {assignments.filter((a) => a.status !== "cancelled").length} orang
          </p>
        </div>
      </div>

      <form onSubmit={handleAdd} className="border-b border-border px-4 py-3">
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_110px_auto]">
          <select
            name="staff_id"
            required
            className={selectClass}
            value={selectedStaffId}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedStaffId(id);
              const chosen = activeStaff.find((s) => s.id === id);
              setPayValue(
                chosen?.event_rate != null ? String(chosen.event_rate) : "",
              );
            }}
          >
            <option value="" disabled>
              Pilih staff…
            </option>
            {activeStaff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.event_rate != null
                  ? ` — ${formatRupiah(Number(s.event_rate))}`
                  : ""}
              </option>
            ))}
          </select>
          <Input
            name="role"
            type="text"
            placeholder="Tugas di acara ini"
          />
          <Input
            name="planned_pay"
            type="number"
            min="0"
            step="1000"
            placeholder="Bayar"
            value={payValue}
            onChange={(e) => setPayValue(e.target.value)}
          />
          <Button type="submit" size="icon" disabled={busy}>
            <PlusIcon className="h-4 w-4" />
            <span className="sr-only">Tambah penugasan</span>
          </Button>
        </div>
      </form>

      {error && (
        <p className="mx-4 mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      {assignments.length === 0 ? (
        <EmptyState
          title="Belum ada staff yang ditugaskan"
          subtitle="Tugaskan helper dan rencanakan bayarannya di sini."
        />
      ) : (
        <ul className="divide-y divide-border">
          {assignments.map((a) => {
            const paid = paidByAssignment[a.id] ?? 0;
            const remaining = Math.max(Number(a.planned_pay) - paid, 0);
            const warnings = doubleBooked[a.staff_id] ?? [];
            const badge = statusBadge[a.status];
            return (
              <li key={a.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      <UserIcon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-medium text-foreground">
                          {a.staff?.name ?? "Staff terhapus"}
                        </p>
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {[
                          a.role,
                          `Rencana ${formatRupiah(Number(a.planned_pay))}`,
                          paid > 0
                            ? `Terbayar ${formatRupiah(paid)}`
                            : "Belum dibayar",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {warnings.length > 0 && a.status !== "cancelled" && (
                        <p className="mt-1 rounded-lg bg-amber-500/100/10 px-2 py-1 text-xs text-amber-700">
                          Juga ditugaskan di: {warnings.join(", ")} pada tanggal
                          yang sama
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                    {a.status !== "cancelled" && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          run(() =>
                            api("/api/admin/booking-staff", "PATCH", {
                              id: a.id,
                              status: "cancelled",
                            }).then(() => undefined),
                          )
                        }
                      >
                        Batal
                      </Button>
                    )}
                    {remaining > 0 &&
                      a.status !== "cancelled" &&
                      bookingStatus !== "cancelled" && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => {
                            setError(null);
                            setPayAmount(String(remaining));
                            setPayFormFor(payFormFor === a.id ? null : a.id);
                          }}
                        >
                          <WalletIcon className="h-3.5 w-3.5" />
                          Bayar
                        </Button>
                      )}
                    {a.status === "planned" && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        className="text-emerald-600 hover:text-emerald-700"
                        onClick={() =>
                          run(() =>
                            api("/api/admin/booking-staff", "PATCH", {
                              id: a.id,
                              status: "confirmed",
                            }).then(() => undefined),
                          )
                        }
                      >
                        Konfirmasi
                      </Button>
                    )}
                    {paid === 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Hapus penugasan"
                        disabled={busy}
                        onClick={() => setConfirmDelete(a)}
                        className="text-destructive hover:text-destructive"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>

                {payFormFor === a.id &&
                  a.status !== "cancelled" &&
                  bookingStatus !== "cancelled" && (
                  <form
                    onSubmit={(e) => handlePay(e, a)}
                    className="mt-3 space-y-2 rounded-lg bg-muted/40 p-3"
                  >
                    <div className="grid gap-2 sm:grid-cols-[130px_130px_1fr]">
                      <div>
                        <label
                          htmlFor="jumlah"
                          className="mb-1 block text-xs font-medium text-muted-foreground"
                        >
                          Jumlah
                        </label>
                        <Input
                          name="amount"
                          type="number"
                          min="1"
                          max={remaining}
                          step="1"
                          required
                          value={payAmount}
                          onChange={(e) => setPayAmount(e.target.value)}
                          aria-invalid={
                            payAmount !== "" &&
                            (Number(payAmount) <= 0 ||
                              Number(payAmount) > remaining)
                          }
                          id="jumlah"
                        />
                        <p className="mt-1 text-xs text-muted-foreground">
                          Sisa {formatRupiah(remaining)}
                        </p>
                      </div>
                      <div>
                        <label
                          htmlFor="tanggal"
                          className="mb-1 block text-xs font-medium text-muted-foreground"
                        >
                          Tanggal
                        </label>
                        <Input
                          name="transaction_date"
                          type="date"
                          defaultValue={todayKey()}
                          id="tanggal"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="kategori"
                          className="mb-1 block text-xs font-medium text-muted-foreground"
                        >
                          Kategori
                        </label>
                        <select
                          name="category_id"
                          defaultValue={defaultCategory?.id ?? ""}
                          className={selectClass}
                          id="kategori"
                        >
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <Input
                      name="description"
                      type="text"
                      defaultValue={`Bayar helper ${a.staff?.name ?? ""} — ${bookingLabel}`}
                    />
                                          <div className="flex items-center justify-end gap-2">
                        {payAmount !== "" &&
                          (Number(payAmount) <= 0 ||
                            Number(payAmount) > remaining) && (
                            <p className="mr-auto text-xs text-destructive">
                              Nominal harus antara Rp 1 dan sisa{" "}
                              {formatRupiah(remaining)}.
                            </p>
                          )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setPayFormFor(null)}
                        >
                          Tutup
                        </Button>
                        <Button
                          type="submit"
                          size="sm"
                          disabled={
                            busy ||
                            !Number.isFinite(Number(payAmount)) ||
                            Number(payAmount) <= 0 ||
                            Number(payAmount) > remaining
                          }
                        >
                          {busy ? "…" : "Catat Pembayaran"}
                        </Button>
                      </div>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmModal
        open={confirmDelete !== null}
        title={
          confirmDelete
            ? `Hapus penugasan ${confirmDelete.staff?.name ?? ""}?`
            : ""
        }
        description="Tindakan ini tidak dapat dibatalkan."
        busy={busy}
        onConfirm={() => {
          const target = confirmDelete;
          setConfirmDelete(null);
          if (target) {
            return run(async () => {
              await api(`/api/admin/booking-staff?id=${target.id}`, "DELETE");
            });
          }
        }}
        onClose={() => setConfirmDelete(null)}
      >
        <p className="text-muted-foreground">
          Untuk membatalkan tanpa menghapus, gunakan tombol Batal. Tindakan ini
          tidak dapat dibatalkan.
        </p>
      </ConfirmModal>
    </Card>
  );
}
