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
import { EllipsisVerticalIcon, PlusIcon } from "@/components/admin/icons";
import ConfirmModal from "@/components/admin/ConfirmModal";
import InfoModal from "@/components/admin/InfoModal";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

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
  const [editRow, setEditRow] = useState<StaffAssignmentRow | null>(null);
  const [editRole, setEditRole] = useState("");
  const [editPay, setEditPay] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [payBlockedName, setPayBlockedName] = useState<string | null>(null);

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
      setAddOpen(false);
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
    if (a.status === "planned") {
      setError(
        "Konfirmasi kehadiran staff terlebih dahulu sebelum mencatat pembayaran.",
      );
      return;
    }
    if (amount > remaining) {
      setError("Nominal melebihi sisa bayar penugasan");
      return;
    }

    await run(async () => {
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

  function openEdit(a: StaffAssignmentRow) {
    setEditError(null);
    setEditRole(a.role ?? "");
    setEditPay(String(a.planned_pay));
    setEditRow(a);
  }

  async function handleEditSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editRow) return;
    const pay = Number(editPay);
    if (!Number.isFinite(pay) || pay < 0) {
      setEditError("Rencana bayar tidak boleh negatif");
      return;
    }

    setBusy(true);
    setEditError(null);
    try {
      await api("/api/admin/booking-staff", "PATCH", {
        id: editRow.id,
        role: editRole,
        planned_pay: pay,
      });
      setEditRow(null);
      router.refresh();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Gagal menyimpan");
    } finally {
      setBusy(false);
    }
  }

  const defaultCategory =
    categories.find((c) => c.name === "Helper pay") ?? categories[0] ?? null;

  return (
    <Card>
      <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-foreground">Staff &amp; Helper</p>
          <p className="text-xs text-muted-foreground">
            Rencana bayar {formatRupiah(expectedTotal)} ·{" "}
            {assignments.filter((a) => a.status !== "cancelled").length} orang
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={() => {
            setError(null);
            setAddOpen(true);
          }}
        >
          <PlusIcon className="h-4 w-4" />
          Tambah
        </Button>
      </div>

      {error && (
        <p className="mx-4 mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <Dialog
        open={addOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !busy) {
            setAddOpen(false);
            setError(null);
          }
        }}
      >
        <DialogContent className="max-w-[calc(100%-2rem)] gap-0 p-0 sm:max-w-lg">
          <DialogHeader className="border-b border-border px-5 pb-4 pr-12 pt-5">
            <DialogTitle>Tambah Staff</DialogTitle>
            <DialogDescription>
              Pilih staff, isi tugas di acara ini, lalu tentukan rencana
              bayarnya.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAdd} className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              <Field>
                <FieldLabel htmlFor="tambah-staff">Staff</FieldLabel>
                <select
                  id="tambah-staff"
                  name="staff_id"
                  required
                  className={selectClass}
                  value={selectedStaffId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedStaffId(id);
                    const chosen = activeStaff.find((s) => s.id === id);
                    setPayValue(
                      chosen?.event_rate != null
                        ? String(chosen.event_rate)
                        : "",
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
              </Field>
              <Field>
                <FieldLabel htmlFor="tambah-tugas">Tugas</FieldLabel>
                <Input
                  id="tambah-tugas"
                  name="role"
                  type="text"
                  placeholder="Tugas di acara ini"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="tambah-rencana-bayar">
                  Rencana Bayar (Rp)
                </FieldLabel>
                <MoneyInput
                  id="tambah-rencana-bayar"
                  name="planned_pay"
                  min={0}
                  placeholder="Bayar"
                  value={payValue}
                  onValueChange={setPayValue}
                />
              </Field>
              {error && (
                <p
                  role="alert"
                  className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  {error}
                </p>
              )}
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-border bg-muted/50 px-5 py-3 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setAddOpen(false);
                  setError(null);
                }}
                disabled={busy}
              >
                Batal
              </Button>
              <Button type="submit" disabled={busy || !selectedStaffId}>
                {busy ? "Menyimpan…" : "Tambah"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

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
            const payNow = Number(payAmount);
            const remainingAfterPay = Number.isFinite(payNow)
              ? Math.max(remaining - payNow, 0)
              : remaining;
            const amountInvalid =
              payAmount !== "" &&
              (!Number.isFinite(payNow) || payNow <= 0 || payNow > remaining);
            const warnings = doubleBooked[a.staff_id] ?? [];
            const badge = statusBadge[a.status];
            return (
              <li key={a.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold uppercase text-foreground">
                      {a.staff?.name ?? "Staff terhapus"}
                    </p>
                    <p className="mt-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Status Kehadiran
                    </p>
                    <div className="mt-0.5">
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                    </div>
                    <p className="mt-2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Tugas
                    </p>
                    <p className="mt-0.5 text-sm text-foreground">
                      {a.role || "-"}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Rencana {formatRupiah(Number(a.planned_pay))}
                    </p>
                    {warnings.length > 0 && a.status !== "cancelled" && (
                      <p className="mt-1 rounded-lg bg-amber-500/100/10 px-2 py-1 text-xs text-amber-700">
                        Juga ditugaskan di: {warnings.join(", ")} pada tanggal
                        yang sama
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Aksi ${a.staff?.name ?? "staff"}`}
                          title="Aksi"
                          disabled={busy}
                          className="-mr-1.5 -mt-1 h-8 w-8"
                        >
                          <EllipsisVerticalIcon className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44">
                        <DropdownMenuItem
                          disabled={paid > 0}
                          onSelect={() => openEdit(a)}
                        >
                          Edit
                        </DropdownMenuItem>
                        {remaining > 0 &&
                          a.status !== "cancelled" &&
                          bookingStatus !== "cancelled" && (
                            <DropdownMenuItem
                              onSelect={() => {
                                if (a.status === "planned") {
                                  setPayFormFor(null);
                                  setError(null);
                                  setPayBlockedName(a.staff?.name ?? "Staff");
                                  return;
                                }
                                setError(null);
                                setPayAmount(String(remaining));
                                setPayFormFor(payFormFor === a.id ? null : a.id);
                              }}
                            >
                              Bayar
                            </DropdownMenuItem>
                          )}
                        {a.status === "planned" && (
                          <DropdownMenuItem
                            onSelect={() => {
                              void run(() =>
                                api("/api/admin/booking-staff", "PATCH", {
                                  id: a.id,
                                  status: "confirmed",
                                }).then(() => undefined),
                              );
                            }}
                          >
                            Konfirmasi
                          </DropdownMenuItem>
                        )}
                        {paid === 0 && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant="destructive"
                              onSelect={() => setConfirmDelete(a)}
                            >
                              Hapus
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <p className="text-right text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Sisa bayar
                    </p>
                    <p className="text-right text-sm font-semibold tabular-nums text-foreground">
                      {formatRupiah(remaining)}
                    </p>
                    <p className="mt-2 text-right text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Status Pembayaran
                    </p>
                    <p
                      className={
                        "text-right text-xs font-medium " +
                        (paid > 0
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-muted-foreground")
                      }
                    >
                      {paid > 0
                        ? `Terbayar ${formatRupiah(paid)}`
                        : "Belum dibayar"}
                    </p>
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
                        <MoneyInput
                          name="amount"
                          min={1}
                          max={remaining}
                          required
                          value={payAmount}
                          onValueChange={setPayAmount}
                          aria-invalid={amountInvalid}
                          id="jumlah"
                        />
                        <p
                          className={
                            "mt-1 text-xs " +
                            (amountInvalid
                              ? "text-destructive"
                              : "text-muted-foreground")
                          }
                        >
                          {amountInvalid ? (
                            <>
                              Nominal harus antara Rp 1 dan sisa{" "}
                              {formatRupiah(remaining)}.
                            </>
                          ) : (
                            <>
                              Sisa bayar {formatRupiah(remaining)}
                              {payAmount !== "" && Number.isFinite(payNow) && (
                                <>
                                  {" "}
                                  − bayar {formatRupiah(payNow)} ={" "}
                                  <span className="font-medium text-foreground">
                                    sisa {formatRupiah(remainingAfterPay)}
                                  </span>
                                </>
                              )}
                            </>
                          )}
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
                          disabled={busy || amountInvalid || payAmount === ""}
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

      <InfoModal
        open={payBlockedName !== null}
        title="Konfirmasi Kehadiran Dulu"
        description={`Konfirmasi kehadiran ${payBlockedName ?? "staff"} terlebih dahulu sebelum mencatat pembayaran. Gunakan menu Konfirmasi untuk mengonfirmasi kehadiran.`}
        onClose={() => setPayBlockedName(null)}
      />

      <Dialog
        open={editRow !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !busy) setEditRow(null);
        }}
      >
        <DialogContent className="max-w-[calc(100%-2rem)] gap-0 p-0 sm:max-w-lg">
          <DialogHeader className="border-b border-border px-5 pb-4 pr-12 pt-5">
            <DialogTitle>Edit Penugasan</DialogTitle>
            <DialogDescription>
              Ubah tugas atau rencana bayar untuk {" "}
              {editRow?.staff?.name ?? "staff"}. Tidak bisa diedit setelah ada
              pembayaran.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={handleEditSubmit}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              <Field>
                <FieldLabel htmlFor="edit-tugas">Tugas</FieldLabel>
                <Input
                  id="edit-tugas"
                  type="text"
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value)}
                  placeholder="Tugas di acara ini"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="edit-rencana-bayar">
                  Rencana Bayar (Rp)
                </FieldLabel>
                <MoneyInput
                  id="edit-rencana-bayar"
                  min={0}
                  required
                  value={editPay}
                  onValueChange={setEditPay}
                />
              </Field>
              {editError && (
                <p
                  role="alert"
                  className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  {editError}
                </p>
              )}
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-border bg-muted/50 px-5 py-3 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditRow(null)}
                disabled={busy}
              >
                Batal
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Menyimpan…" : "Simpan Perubahan"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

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
