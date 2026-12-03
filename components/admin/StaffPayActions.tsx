"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  BaseSalaryPeriod,
  StaffMember,
  StaffPayroll,
  TransactionCategory,
} from "@/lib/types";
import type { StaffPayrollStatus } from "@/lib/staff-pay";
import { todayKey } from "@/lib/date";
import {
  Badge,
  Card,
  btnPrimary,
  btnSecondary,
  formatDate,
  formatRupiah,
  inputClass,
  labelClass,
} from "./ui";

export type StaffAssignmentPayRow = {
  id: string;
  staff_id: string;
  role: string | null;
  note: string | null;
  planned_pay: number;
  status: string;
  booking: {
    id: string;
    customer_name: string;
    event_date: string;
    status: string;
    theme: string | null;
  } | null;
  paid: number;
  remaining: number;
  due: boolean;
};

export type StaffPayrollRow = StaffPayroll & {
  paid: number;
  remaining: number;
  status: StaffPayrollStatus;
};

type PayTarget =
  | { kind: "assignment"; id: string; label: string; remaining: number }
  | { kind: "payroll"; id: string; label: string; remaining: number };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Calendar ranges from the Jakarta business date, never UTC "now". */
function defaultRange(period: BaseSalaryPeriod): { start: string; end: string } {
  const today = todayKey();
  const [y, m, d] = today.split("-").map(Number);

  if (period === "monthly") {
    return {
      start: `${today.slice(0, 7)}-01`,
      end: iso(new Date(Date.UTC(y, m, 0))),
    };
  }

  const offset = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return {
    start: iso(new Date(Date.UTC(y, m - 1, d - offset))),
    end: iso(new Date(Date.UTC(y, m - 1, d - offset + 6))),
  };
}

function assignmentBadge(a: StaffAssignmentPayRow): {
  label: string;
  tone: "green" | "amber" | "gray" | "red";
} {
  if (a.status === "cancelled" || a.booking?.status === "cancelled") {
    return { label: "Dibatalkan", tone: "gray" };
  }
  if (a.remaining <= 0 && a.planned_pay > 0) {
    return { label: "Lunas", tone: "green" };
  }
  if (a.paid > 0) return { label: "Sebagian", tone: "amber" };
  if (!a.due) return { label: "Akan datang", tone: "gray" };
  return { label: "Belum dibayar", tone: "red" };
}

const payrollBadge: Record<
  StaffPayrollStatus,
  { label: string; tone: "green" | "amber" | "red" }
> = {
  unpaid: { label: "Belum dibayar", tone: "red" },
  partial: { label: "Sebagian", tone: "amber" },
  paid: { label: "Lunas", tone: "green" },
};

export default function StaffPayActions({
  staff,
  assignments,
  payrolls,
  categories,
}: {
  staff: StaffMember;
  assignments: StaffAssignmentPayRow[];
  payrolls: StaffPayrollRow[];
  categories: TransactionCategory[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Payroll creation form.
  const [creatingPayroll, setCreatingPayroll] = useState(false);
  const initialPeriod = staff.base_salary_period ?? "monthly";
  const initialRange = defaultRange(initialPeriod);
  const [periodType, setPeriodType] = useState<BaseSalaryPeriod>(initialPeriod);
  const [periodStart, setPeriodStart] = useState(initialRange.start);
  const [periodEnd, setPeriodEnd] = useState(initialRange.end);
  const [adjustment, setAdjustment] = useState("0");
  const [payrollNote, setPayrollNote] = useState("");

  // Shared payment form.
  const [payTarget, setPayTarget] = useState<PayTarget | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState(() => todayKey());
  const [payAccount, setPayAccount] = useState("");
  const [payCategory, setPayCategory] = useState("");
  const [payDescription, setPayDescription] = useState("");

  function categoryFor(kind: "assignment" | "payroll"): string {
    const preferredName = kind === "payroll" ? "Salary" : "Helper pay";
    return (
      categories.find((c) => c.name === preferredName)?.id ??
      categories[0]?.id ??
      ""
    );
  }

  function startPayment(target: PayTarget) {
    setError(null);
    setPayTarget(target);
    setPayAmount(target.remaining > 0 ? String(target.remaining) : "");
    setPayDate(todayKey());
    setPayAccount("");
    setPayCategory(categoryFor(target.kind));
    setPayDescription(target.label);
  }

  function changePeriod(next: BaseSalaryPeriod) {
    const range = defaultRange(next);
    setPeriodType(next);
    setPeriodStart(range.start);
    setPeriodEnd(range.end);
  }

  const adjustmentNum = Number(adjustment === "" ? 0 : adjustment);
  const previewAmount = Math.max(
    Number(staff.base_salary ?? 0) +
      (Number.isFinite(adjustmentNum) ? adjustmentNum : 0),
    0,
  );

  async function post(url: string, method: string, body: unknown) {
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

  async function handleCreatePayroll(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post("/api/admin/staff-payrolls", "POST", {
        staff_id: staff.id,
        period_type: periodType,
        period_start: periodStart,
        period_end: periodEnd,
        adjustment: adjustment === "" ? 0 : Number(adjustment),
        note: payrollNote,
      });
      setCreatingPayroll(false);
      setAdjustment("0");
      setPayrollNote("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membuat tagihan gaji");
    } finally {
      setBusy(false);
    }
  }

  async function handlePay(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!payTarget) return;
    const assignment = assignments.find((a) => a.id === payTarget.id);

    setBusy(true);
    setError(null);
    try {
      await post("/api/admin/transactions", "POST", {
        direction: "out",
        amount: Number(payAmount),
        transaction_date: payDate,
        category_id: payCategory,
        account: payAccount,
        description: payDescription,
        staff_id: staff.id,
        ...(payTarget.kind === "assignment"
          ? {
              booking_staff_id: payTarget.id,
              booking_id: assignment?.booking?.id ?? null,
            }
          : { staff_payroll_id: payTarget.id }),
      });
      setPayTarget(null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mencatat pembayaran");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeletePayroll(id: string) {
    if (!confirm("Hapus tagihan gaji ini? Tagihan yang sudah dibayar tidak bisa dihapus."))
      return;
    setBusy(true);
    setError(null);
    try {
      await post(`/api/admin/staff-payrolls?id=${id}`, "DELETE", undefined);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus tagihan gaji");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {error && (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      {payTarget && (
        <Card className="p-4">
          <form onSubmit={handlePay} className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-foreground">
                Catat pembayaran
              </p>
              <p className="text-xs text-muted-foreground">{payTarget.label}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="bayar-nominal" className={labelClass}>
                  Nominal
                </label>
                <input
                  id="bayar-nominal"
                  type="number"
                  min={1}
                  max={payTarget.remaining}
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className={inputClass}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Sisa {formatRupiah(payTarget.remaining)}
                </p>
              </div>
              <div>
                <label htmlFor="bayar-tanggal" className={labelClass}>
                  Tanggal
                </label>
                <input
                  id="bayar-tanggal"
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="bayar-kategori" className={labelClass}>
                  Kategori
                </label>
                <select
                  id="bayar-kategori"
                  required
                  value={payCategory}
                  onChange={(e) => setPayCategory(e.target.value)}
                  className={inputClass}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="bayar-akun" className={labelClass}>
                  Akun (opsional)
                </label>
                <input
                  id="bayar-akun"
                  type="text"
                  value={payAccount}
                  onChange={(e) => setPayAccount(e.target.value)}
                  placeholder="mis. Cash, BCA"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="bayar-deskripsi" className={labelClass}>
                  Deskripsi
                </label>
                <input
                  id="bayar-deskripsi"
                  type="text"
                  value={payDescription}
                  onChange={(e) => setPayDescription(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className={btnSecondary}
              >
                Tutup
              </button>
              <button type="submit" disabled={busy || !payCategory} className={btnPrimary}>
                {busy ? "Menyimpan…" : "Catat Pembayaran"}
              </button>
            </div>
          </form>
        </Card>
      )}

      <Card>
        <div className="border-b border-border px-4 py-3">
          <p className="text-sm font-semibold text-foreground">Riwayat event</p>
          <p className="text-xs text-muted-foreground">
            Bayar event mengurangi margin booking; gaji pokok tidak.
          </p>
        </div>
        {assignments.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            Belum ada penugasan event.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Tanggal</th>
                  <th className="px-4 py-2 font-medium">Booking</th>
                  <th className="px-4 py-2 font-medium">Peran</th>
                  <th className="px-4 py-2 text-right font-medium">Rencana</th>
                  <th className="px-4 py-2 text-right font-medium">Dibayar</th>
                  <th className="px-4 py-2 text-right font-medium">Sisa</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2" aria-label="aksi" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {assignments.map((a) => {
                  const badge = assignmentBadge(a);
                  const canPay =
                    a.status !== "cancelled" &&
                    a.booking?.status !== "cancelled" &&
                    a.remaining > 0 &&
                    a.due;
                  return (
                    <tr key={a.id}>
                      <td className="px-4 py-2.5 text-foreground">
                        {a.booking ? formatDate(a.booking.event_date) : "—"}
                      </td>
                      <td className="px-4 py-2.5 text-foreground">
                        {a.booking ? (
                          <Link
                            href={`/admin/bookings/${a.booking.id}`}
                            className="underline decoration-gray-300 hover:decoration-gray-900"
                          >
                            {a.booking.customer_name}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {a.role ?? "—"}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                        {formatRupiah(a.planned_pay)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                        {formatRupiah(a.paid)}
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-foreground">
                        {formatRupiah(a.remaining)}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={badge.tone}>{badge.label}</Badge>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {canPay && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              startPayment({
                                kind: "assignment",
                                id: a.id,
                                label: `Bayar ${staff.name} — ${
                                  a.booking?.customer_name ?? "event"
                                }`,
                                remaining: a.remaining,
                              })
                            }
                            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
                          >
                            Bayar
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-foreground">Tagihan gaji</p>
            <p className="text-xs text-muted-foreground">
              Gaji pokok adalah biaya operasional; tidak masuk margin booking.
            </p>
          </div>
          {staff.base_salary != null && !creatingPayroll && (
            <button
              type="button"
              onClick={() => setCreatingPayroll(true)}
              className={btnPrimary}
            >
              Buat tagihan gaji
            </button>
          )}
        </div>

        {creatingPayroll && staff.base_salary != null && (
          <form
            onSubmit={handleCreatePayroll}
            className="space-y-3 border-b border-border bg-muted/40 px-4 py-3"
          >
            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label htmlFor="payroll-periode" className={labelClass}>
                  Periode
                </label>
                <select
                  id="payroll-periode"
                  value={periodType}
                  onChange={(e) =>
                    changePeriod(e.target.value as BaseSalaryPeriod)
                  }
                  className={inputClass}
                >
                  <option value="weekly">Mingguan</option>
                  <option value="monthly">Bulanan</option>
                </select>
              </div>
              <div>
                <label htmlFor="payroll-mulai" className={labelClass}>
                  Mulai
                </label>
                <input
                  id="payroll-mulai"
                  type="date"
                  required
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="payroll-akhir" className={labelClass}>
                  Akhir
                </label>
                <input
                  id="payroll-akhir"
                  type="date"
                  required
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="payroll-adjust" className={labelClass}>
                  Penyesuaian (Rp)
                </label>
                <input
                  id="payroll-adjust"
                  type="number"
                  value={adjustment}
                  onChange={(e) => setAdjustment(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
            <input
              type="text"
              value={payrollNote}
              onChange={(e) => setPayrollNote(e.target.value)}
              placeholder="Catatan (opsional) — mis. potongan absen"
              className={inputClass}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground">
                Nominal:{" "}
                <span className="font-medium text-foreground">
                  {formatRupiah(previewAmount)}
                </span>
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCreatingPayroll(false)}
                  className={btnSecondary}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={
                    busy ||
                    !ISO_DATE.test(periodStart) ||
                    !ISO_DATE.test(periodEnd) ||
                    periodEnd < periodStart
                  }
                  className={btnPrimary}
                >
                  {busy ? "Menyimpan…" : "Simpan Tagihan"}
                </button>
              </div>
            </div>
          </form>
        )}

        {payrolls.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            {staff.base_salary == null
              ? "Staff ini tidak punya gaji pokok."
              : "Belum ada tagihan gaji."}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {payrolls.map((p) => {
              const badge = payrollBadge[p.status];
              return (
                <li key={p.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">
                        {formatDate(p.period_start)} – {formatDate(p.period_end)}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Nominal {formatRupiah(p.amount)} · Dibayar{" "}
                        {formatRupiah(p.paid)} · Sisa {formatRupiah(p.remaining)}
                        {p.adjustment !== 0
                          ? ` · Penyesuaian ${formatRupiah(p.adjustment)}`
                          : ""}
                        {p.note ? ` · ${p.note}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                      {p.status !== "paid" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            startPayment({
                              kind: "payroll",
                              id: p.id,
                              label: `Gaji ${staff.name} — ${formatDate(
                                p.period_start,
                              )} s/d ${formatDate(p.period_end)}`,
                              remaining: p.remaining,
                            })
                          }
                          className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
                        >
                          Bayar
                        </button>
                      )}
                      {p.paid === 0 && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeletePayroll(p.id)}
                          className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-destructive transition hover:bg-destructive/10"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
