"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import type { Transaction, TransactionCategory } from "@/lib/types";
import {
  useInfiniteList,
  useInfiniteSentinel,
  type ListDataExtras,
} from "./useInfiniteList";
import {
  Badge,
  Card,
  EmptyState,
  Skeleton,
  btnPrimary,
  formatDate,
  formatRupiah,
  inputClass,
  labelClass,
} from "./ui";
import { PencilIcon, PlusIcon, WalletIcon } from "./icons";
import ConfirmModal from "./ConfirmModal";

type ListRow = Transaction & { category: { name: string } | null };
type Totals = { masuk: number; keluar: number; net: number };

const ZERO_TOTALS: Totals = { masuk: 0, keluar: 0, net: 0 };

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

/**
 * Ledger screen: append-only money list with server-side filters,
 * totals and reverse markers (all delivered by the GET response via
 * onData), the create/reverse flows and the transaction-category
 * settings section. The list itself is append-only — no delete.
 */
export default function LedgerView() {
  const router = useRouter();

  // Filters default to the current month — the ledger is mostly
  // browsed "this month so far".
  const [month, setMonth] = useState(currentMonth());
  const [directionFilter, setDirectionFilter] = useState<"" | "in" | "out">("");
  const [categoryFilter, setCategoryFilter] = useState("");

  const [totals, setTotals] = useState<Totals>(ZERO_TOTALS);
  const [reversedIds, setReversedIds] = useState<Set<string>>(new Set());

  // Totals + reversal markers arrive with every page response and cover
  // the whole filtered set — they refresh through the same channel.
  const onData = useCallback((body: ListDataExtras) => {
    if (body.totals) setTotals(body.totals as Totals);
    if (body.reversedIds)
      setReversedIds(new Set(body.reversedIds as string[]));
  }, []);

  const list = useInfiniteList<ListRow>(
    "/api/admin/transactions",
    { month, direction: directionFilter, category: categoryFilter },
    15,
    { onData },
  );

  // Categories feed three places (filter select, create form, settings)
  // and are tiny — loaded as one full list.
  const [categories, setCategories] = useState<TransactionCategory[]>([]);

  async function loadCategories() {
    const { data } = await supabase
      .from("transaction_categories")
      .select("*")
      .order("sort_order")
      .order("name");
    setCategories((data ?? []) as TransactionCategory[]);
  }

  useEffect(() => {
    loadCategories();
  }, []);

  // Create form.
  const [formDirection, setFormDirection] = useState<"in" | "out">("out");
  const [submitting, setSubmitting] = useState(false);

  // Reverse flow.
  const [confirmRow, setConfirmRow] = useState<ListRow | null>(null);
  const [reversing, setReversing] = useState(false);

  // Category settings.
  const [newCategory, setNewCategory] = useState("");
  const [newCategoryDirection, setNewCategoryDirection] = useState<"in" | "out">("out");
  const [categoryBusy, setCategoryBusy] = useState(false);

  const [error, setError] = useState<string | null>(null);

  // Create form categories: active ones matching the chosen direction.
  const formCategories = categories.filter(
    (c) => c.is_active && c.direction === formDirection,
  );

  async function handleCreate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = e.currentTarget.elements;
    const payload: Record<string, unknown> = {
      direction: formDirection,
      amount: (f.namedItem("amount") as HTMLInputElement).value,
      transaction_date: (f.namedItem("transaction_date") as HTMLInputElement).value,
      category_id: (f.namedItem("category_id") as HTMLSelectElement).value,
      account: (f.namedItem("account") as HTMLInputElement).value,
      description: (f.namedItem("description") as HTMLInputElement).value,
    };
    const periodStart = (f.namedItem("period_start") as HTMLInputElement).value;
    const periodEnd = (f.namedItem("period_end") as HTMLInputElement).value;
    if (periodStart) payload.period_start = periodStart;
    if (periodEnd) payload.period_end = periodEnd;

    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/admin/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        // Routes return JSON errors; a crashed server returns an HTML
        // page that .json() cannot parse — fall back to the status.
        let message = `Gagal mencatat transaksi (HTTP ${res.status})`;
        try {
          const body = await res.json();
          if (body.error) message = body.error;
        } catch {
          // HTML error page — keep the generic message.
        }
        setError(message);
        return;
      }

      (e.target as HTMLFormElement).reset();
      list.reload();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mencatat transaksi");
    } finally {
      setSubmitting(false);
    }
  }

  async function performReverse() {
    if (!confirmRow) return;

    setReversing(true);
    setError(null);

    try {
      const res = await fetch("/api/admin/transactions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: confirmRow.id, action: "reverse" }),
      });

      if (!res.ok) {
        let message = `Gagal membalikkan transaksi (HTTP ${res.status})`;
        try {
          const body = await res.json();
          if (body.error) message = body.error;
        } catch {
          // HTML error page — keep the generic message.
        }
        setError(message);
        return;
      }

      // The reversal row lands today and flips the markers — refetch.
      list.reload();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal membalikkan transaksi");
    } finally {
      setConfirmRow(null);
      setReversing(false);
    }
  }

  async function handleAddCategory(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!newCategory.trim()) return;

    setCategoryBusy(true);
    setError(null);

    try {
      const res = await fetch("/api/admin/transaction-categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newCategory,
          direction: newCategoryDirection,
          sort_order: categories.length * 10 + 10,
        }),
      });

      if (!res.ok) {
        let message = `Gagal menambah kategori (HTTP ${res.status})`;
        try {
          const body = await res.json();
          if (body.error) message = body.error;
        } catch {
          // HTML error page — keep the generic message.
        }
        setError(message);
        return;
      }

      setNewCategory("");
      loadCategories();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menambah kategori");
    } finally {
      setCategoryBusy(false);
    }
  }

  async function toggleCategory(c: TransactionCategory) {
    setCategoryBusy(true);
    setError(null);

    try {
      const res = await fetch("/api/admin/transaction-categories", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: c.id, is_active: !c.is_active }),
      });

      if (!res.ok) {
        let message = `Gagal mengubah kategori (HTTP ${res.status})`;
        try {
          const body = await res.json();
          if (body.error) message = body.error;
        } catch {
          // HTML error page — keep the generic message.
        }
        setError(message);
        return;
      }

      loadCategories();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengubah kategori");
    } finally {
      setCategoryBusy(false);
    }
  }

  // ---------- infinite scroll sentinel ----------
  const sentinelRef = useInfiniteSentinel({
    items: list.items,
    loading: list.loading,
    loadingMore: list.loadingMore,
    error: list.error,
    hasMore: list.hasMore,
    loadMore: list.loadMore,
  });

  // ---------- render ----------
  const hasFilters =
    directionFilter !== "" || categoryFilter !== "" || month !== currentMonth();

  const counter = list.loading
    ? "Memuat…"
    : `${list.items.length} dari ${list.total} transaksi`;

  return (
    <>
      {/* Filters + totals */}
      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="filter-month" className={labelClass}>
              Bulan
            </label>
            <input
              id="filter-month"
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="filter-direction" className={labelClass}>
              Arah
            </label>
            <select
              id="filter-direction"
              value={directionFilter}
              onChange={(e) =>
                setDirectionFilter(e.target.value as "" | "in" | "out")
              }
              className={inputClass}
            >
              <option value="">Semua</option>
              <option value="in">Masuk</option>
              <option value="out">Keluar</option>
            </select>
          </div>
          <div>
            <label htmlFor="filter-category" className={labelClass}>
              Kategori
            </label>
            <select
              id="filter-category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className={inputClass}
            >
              <option value="">Semua</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3 border-t border-border pt-4 text-center">
          <div>
            <p className="text-xs text-muted-foreground">Masuk</p>
            <p className="text-sm font-semibold text-emerald-700">
              {formatRupiah(totals.masuk)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Keluar</p>
            <p className="text-sm font-semibold text-destructive">
              {formatRupiah(totals.keluar)}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Selisih</p>
            <p
              className={`text-sm font-semibold ${
                totals.net < 0 ? "text-destructive" : "text-foreground"
              }`}
            >
              {formatRupiah(totals.net)}
            </p>
          </div>
        </div>
      </Card>

      {/* Create */}
      <Card className="mb-4 p-4">
        <form onSubmit={handleCreate} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <span id="arah-label" className={labelClass}>
                Arah
              </span>
              <div
                role="group"
                aria-labelledby="arah-label"
                className="grid grid-cols-2 gap-2"
              >
                {(["in", "out"] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setFormDirection(d)}
                    className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                      formDirection === d
                        ? d === "in"
                          ? "border-green-600 bg-green-50 text-emerald-700"
                          : "border-red-600 bg-destructive/10 text-destructive"
                        : "border-input bg-background text-muted-foreground hover:bg-muted/40"
                    }`}
                  >
                    {d === "in" ? "Masuk" : "Keluar"}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label htmlFor="tx-amount" className={labelClass}>
                Nominal
              </label>
              <input
                id="tx-amount"
                name="amount"
                type="number"
                min="1"
                step="any"
                required
                placeholder="50000"
                className={inputClass}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="tx-date" className={labelClass}>
                Tanggal
              </label>
              <input
                id="tx-date"
                name="transaction_date"
                type="date"
                defaultValue={new Date().toISOString().slice(0, 10)}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="tx-category" className={labelClass}>
                Kategori
              </label>
              <select
                id="tx-category"
                name="category_id"
                required
                key={formDirection}
                className={inputClass}
              >
                {formCategories.length === 0 && (
                  <option value="">
                    {formDirection === "in"
                      ? "Belum ada kategori masuk"
                      : "Belum ada kategori keluar"}
                  </option>
                )}
                {formCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="tx-account" className={labelClass}>
                Akun (opsional)
              </label>
              <input
                id="tx-account"
                name="account"
                type="text"
                placeholder="mis. Cash, BCA"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="tx-description" className={labelClass}>
                Keterangan (opsional)
              </label>
              <input
                id="tx-description"
                name="description"
                type="text"
                placeholder="mis. Isi angin balon"
                className={inputClass}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="tx-period-start" className={labelClass}>
                Periode gaji mulai (opsional)
              </label>
              <input
                id="tx-period-start"
                name="period_start"
                type="date"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="tx-period-end" className={labelClass}>
                Periode gaji akhir (opsional)
              </label>
              <input
                id="tx-period-end"
                name="period_end"
                type="date"
                className={inputClass}
              />
            </div>
          </div>
          <button type="submit" disabled={submitting} className={btnPrimary}>
            <PlusIcon className="h-4 w-4" />
            Catat
          </button>
        </form>
        {error && (
          <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </Card>

      {/* Transactions */}
      <Card className="mb-4">
        {list.loading ? (
          <div className="space-y-4 p-4" aria-busy="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <Skeleton className="h-8 w-8 shrink-0 rounded-lg" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
            ))}
          </div>
        ) : list.error && list.items.length === 0 ? (
          <EmptyState
            title="Gagal memuat"
            subtitle="Periksa koneksi internet Anda lalu coba lagi."
          >
            <button type="button" onClick={list.retry} className={btnPrimary}>
              Coba Lagi
            </button>
          </EmptyState>
        ) : list.items.length === 0 ? (
          <EmptyState
            title={hasFilters ? "Tidak ada transaksi yang cocok" : "Belum ada transaksi"}
            subtitle={
              hasFilters
                ? "Coba ubah filter atau reset ke bulan ini."
                : "Catat uang masuk/keluar pertama pada bulan ini."
            }
          >
            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setMonth(currentMonth());
                  setDirectionFilter("");
                  setCategoryFilter("");
                }}
                className="text-sm font-medium text-foreground underline underline-offset-4"
              >
                Reset Filter
              </button>
            )}
          </EmptyState>
        ) : (
          <>
            <ul className="divide-y divide-border">
              {list.items.map((r) => (
                <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-semibold ${
                      r.direction === "in"
                        ? "bg-green-100 text-emerald-700"
                        : "bg-red-100 text-destructive"
                    }`}
                  >
                    {r.direction === "in" ? "+" : "−"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-medium text-foreground">
                        {r.description || r.category?.name || "Transaksi"}
                      </p>
                      {reversedIds.has(r.id) && (
                        <Badge tone="red">Dibalikkan</Badge>
                      )}
                      {r.reverses_transaction_id && (
                        <Badge tone="gray">Pembalikan</Badge>
                      )}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {[
                        formatDate(r.transaction_date),
                        r.category?.name,
                        r.account,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`text-sm font-semibold ${
                        r.direction === "in" ? "text-emerald-700" : "text-destructive"
                      }`}
                    >
                      {r.direction === "in" ? "+" : "−"}
                      {formatRupiah(Number(r.amount))}
                    </span>
                    {!r.reverses_transaction_id && !reversedIds.has(r.id) && (
                      <button
                        type="button"
                        onClick={() => setConfirmRow(r)}
                        className="rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
                      >
                        Balikkan
                      </button>
                    )}
                  </div>
                </li>
              ))}
              {list.loadingMore &&
                Array.from({ length: 3 }).map((_, i) => (
                  <li
                    key={`loading-${i}`}
                    aria-hidden="true"
                    className="flex items-center gap-3 px-4 py-3"
                  >
                    <Skeleton className="h-8 w-8 shrink-0 rounded-lg" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="h-3 w-24" />
                    </div>
                  </li>
                ))}
            </ul>
            <div className="border-t border-border px-4 py-2.5 text-center">
              {list.error ? (
                <div className="flex items-center justify-center gap-3">
                  <p className="text-sm text-destructive">Gagal memuat. Coba lagi</p>
                  <button
                    type="button"
                    onClick={list.retry}
                    className="rounded-lg border border-input bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted/40"
                  >
                    Coba Lagi
                  </button>
                </div>
              ) : !list.hasMore ? (
                <p className="text-xs text-muted-foreground">
                  Semua transaksi sudah ditampilkan
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">{counter}</p>
              )}
            </div>
          </>
        )}
      </Card>

      {/* Sentinel stays after the card so it re-triggers while the
          viewport refills. */}
      <div ref={sentinelRef} className="h-px w-full" aria-hidden="true" />

      {/* Category settings */}
      <Card className="p-4">
        <div className="mb-3 flex items-center gap-2">
          <WalletIcon className="h-4 w-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold text-foreground">
            Kategori Transaksi
          </h2>
        </div>
        <form
          onSubmit={handleAddCategory}
          className="mb-3 grid gap-2 sm:grid-cols-[1fr_130px_auto]"
        >
          <input
            type="text"
            required
            placeholder="Kategori baru — mis. Sewa Gudang"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value)}
            className={inputClass}
          />
          <select
            value={newCategoryDirection}
            onChange={(e) =>
              setNewCategoryDirection(e.target.value as "in" | "out")
            }
            className={inputClass}
            aria-label="Arah kategori"
          >
            <option value="out">Keluar</option>
            <option value="in">Masuk</option>
          </select>
          <button
            type="submit"
            disabled={categoryBusy}
            className={btnPrimary + " sm:w-auto"}
          >
            <PlusIcon className="h-4 w-4" />
            Tambah
          </button>
        </form>
        <ul className="divide-y divide-border">
          {categories.map((c) => (
            <li
              key={c.id}
              className="flex items-center justify-between gap-3 py-2"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-sm text-foreground">{c.name}</span>
                <Badge tone={c.direction === "in" ? "green" : "red"}>
                  {c.direction === "in" ? "Masuk" : "Keluar"}
                </Badge>
                {!c.is_active && <Badge tone="gray">Nonaktif</Badge>}
              </div>
              <button
                type="button"
                disabled={categoryBusy}
                onClick={() => toggleCategory(c)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-50"
              >
                <PencilIcon className="h-3.5 w-3.5" />
                {c.is_active ? "Nonaktifkan" : "Aktifkan"}
              </button>
            </li>
          ))}
        </ul>
      </Card>

      <ConfirmModal
        open={confirmRow !== null}
        title="Balikkan transaksi ini?"
        description="Baris pembalikan akan dicatat otomatis."
        busy={reversing}
        onConfirm={performReverse}
        onClose={() => setConfirmRow(null)}
      >
        <p className="text-muted-foreground">
          Buku kas bersifat append-only: transaksi tidak pernah dihapus
          atau diedit. Salah catat dibalikkan dengan baris pembalikan,
          lalu catat yang benar.
        </p>
      </ConfirmModal>
    </>
  );
}
