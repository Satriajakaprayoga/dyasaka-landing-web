"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { BookingStatus } from "@/lib/types";
import { supabase } from "@/lib/supabase";
import BookingsTable, {
  bookingStatusOptions,
  type BookingRow,
} from "./BookingsTable";
import BookingCardList from "./BookingCardList";
import {
  useAdminViewMode,
  useDebouncedValue,
  useInfiniteList,
  useInfiniteSentinel,
} from "./useInfiniteList";
import { usePersistentFilters } from "./usePersistentFilters";
import ConfirmModal, { ModalLinkRow } from "./ConfirmModal";
import { Card, EmptyState, formatDate } from "./ui";
import { ProductCardsSkeleton, ProductTableRowsSkeleton } from "./skeletons";
import { GridViewIcon, PlusIcon, TableIcon, XIcon } from "./icons";
import { Button } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SearchIcon } from "lucide-react";

type Impact = { blocked: boolean; lines: { text: string; danger: boolean }[] };

const statusFilterOptions = [
  { value: "all", label: "Semua Status" },
  ...bookingStatusOptions,
];

const VIEW_MODE_KEY = "bookingViewMode";

/**
 * Bookings list container: owns filter state, the infinite-scroll data
 * source, view switching (phone = cards, larger screens = persisted
 * table/card preference) and the shared status/delete flows. The
 * table and card views are presentation-only.
 */
export default function BookingsView() {
  // ---------- filters (persisted across navigation, shared by both views) ----------
  const [filters, setFilter, resetFilters] = usePersistentFilters<{
    q: string;
    status: string;
    period: string;
    dp: string;
  }>("admin-bookings-filters-v2", {
    q: "",
    status: "all",
    // Default to events that have not happened yet, so the queue shows
    // upcoming work instead of every past booking.
    period: "upcoming",
    // The list is the transaction queue: unpaid bookings first.
    dp: "unpaid",
  });

  const debouncedQ = useDebouncedValue(filters.q, 350);
  const status =
    bookingStatusOptions.some((s) => s.value === filters.status)
      ? (filters.status as BookingStatus)
      : "all";
  const period =
    filters.period === "upcoming" || filters.period === "past"
      ? filters.period
      : "all";
  const dp =
    filters.dp === "paid" || filters.dp === "all" ? filters.dp : "unpaid";

  const list = useInfiniteList<BookingRow>(
    "/api/admin/bookings",
    { search: debouncedQ, status, period, dp },
    12,
  );

  // ---------- view mode ----------
  // Phones always get cards; larger screens use the persisted preference
  // (localStorage "bookingViewMode"), falling back to the table.
  const { viewMode, switchView, showCards } = useAdminViewMode(VIEW_MODE_KEY);

  // Filter changes restart from batch 1 — scroll back to the top
  // (skipped on the initial mount).
  const firstFilterRun = useRef(true);
  useEffect(() => {
    if (firstFilterRun.current) {
      firstFilterRun.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
  }, [debouncedQ, filters.status, filters.period, filters.dp]);

  // ---------- inline status editing ----------
  const [statusBusyId, setStatusBusyId] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  async function handleStatusChange(b: BookingRow, next: BookingStatus) {
    setStatusBusyId(b.id);
    setStatusError(null);

    const res = await fetch("/api/admin/bookings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: b.id, status: next }),
    });
    setStatusBusyId(null);

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setStatusError(body.error ?? "Gagal mengubah status");
      return;
    }

    // Update the row in place — the capacity/trigger side effects are
    // date-level and don't change this list's rows.
    list.updateLocal(b.id, { status: next });
  }

  // ---------- shared delete flow (with impact check) ----------
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmRow, setConfirmRow] = useState<BookingRow | null>(null);
  const [impact, setImpact] = useState<Impact | null>(null);

  function closeConfirm() {
    setConfirmRow(null);
    setImpact(null);
  }

  // Deleting a booking cascades to booking_items + checklist_items and
  // the capacity trigger recalculates the event date afterwards.
  async function computeImpact(b: BookingRow): Promise<Impact> {
    const [items, checklist] = await Promise.all([
      supabase
        .from("booking_items")
        .select("id", { count: "exact", head: true })
        .eq("booking_id", b.id),
      supabase
        .from("checklist_items")
        .select("id", { count: "exact", head: true })
        .eq("booking_id", b.id),
    ]);

    const lines: Impact["lines"] = [];
    if ((items.count ?? 0) > 0) {
      lines.push({
        text: `${items.count} item booking akan ikut terhapus.`,
        danger: false,
      });
    }
    if ((checklist.count ?? 0) > 0) {
      lines.push({
        text: `${checklist.count} baris checklist akan ikut terhapus.`,
        danger: false,
      });
    }
    if (b.status === "confirmed") {
      lines.push({
        text: "Booking dikonfirmasi — ketersediaan tanggal acara akan dihitung ulang.",
        danger: false,
      });
    }
    if (lines.length === 0) {
      lines.push({
        text: "Tidak ada data terkait — aman untuk dihapus.",
        danger: false,
      });
    }
    return { blocked: false, lines };
  }

  async function handleDeleteClick(b: BookingRow) {
    setConfirmRow(b);
    setImpact(null);
    setImpact(await computeImpact(b));
  }

  async function performDelete() {
    if (!confirmRow) return;

    setDeletingId(confirmRow.id);
    setDeleteError(null);

    const res = await fetch(`/api/admin/bookings?id=${confirmRow.id}`, {
      method: "DELETE",
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      closeConfirm();
      setDeletingId(null);
      setDeleteError(body.error ?? "Gagal menghapus booking");
      return;
    }

    // Local removal keeps the scroll position; if the remaining items
    // can't fill the screen, the sentinel effect below fetches the next
    // batch automatically.
    list.removeLocal(confirmRow.id);
    closeConfirm();
    setDeletingId(null);
  }

  // ---------- infinite scroll sentinel ----------
  // IntersectionObserver trigger + post-load catch-up (see the hook).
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
    filters.q.trim() !== "" ||
    filters.status !== "all" ||
    filters.period !== "upcoming" ||
    dp !== "unpaid";

  const counter = list.loading
    ? "Memuat…"
    : `${list.items.length} dari ${list.total} booking`;

  return (
    <div className="space-y-4">
      {(deleteError || statusError) && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {deleteError ?? statusError}
        </p>
      )}

      {/* Toolbar (shared by both views). Phones: search on its own row,
          filters on the next; the filter reset sits inside the search box.
          The result counter sits right-aligned above the list card on
          phones (md:hidden row below) and in the toolbar on desktop. */}
      <div className="sticky top-12 z-20 -mx-4 -mt-2 flex flex-wrap items-center gap-2 bg-muted px-4 py-2 md:static md:mx-0 md:mt-0 md:bg-transparent md:p-0">
        <InputGroup className="min-w-0 flex-1 md:min-w-56 md:max-w-sm">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            placeholder="Cari customer, nama yang dirayakan, telepon, tema…"
            value={filters.q}
            onChange={(e) => setFilter({ q: e.target.value })}
            aria-label="Cari booking"
            className="appearance-none [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
          />
          {hasFilters && (
            <InputGroupAddon align="inline-end" className="pr-1 md:hidden">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={resetFilters}
                aria-label="Hapus filter"
                className="size-7 text-muted-foreground hover:text-foreground"
              >
                <XIcon className="h-4 w-4" />
              </Button>
            </InputGroupAddon>
          )}
        </InputGroup>
        <div className="grid w-full grid-cols-2 items-center gap-2 md:contents">
          <Select value={dp} onValueChange={(value) => setFilter({ dp: value })}>
            <SelectTrigger className="w-full md:w-36" aria-label="Filter persiapan">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="unpaid">Belum Disiapkan</SelectItem>
              <SelectItem value="paid">Sudah Disiapkan</SelectItem>
              <SelectItem value="all">Semua Persiapan</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={filters.status}
            onValueChange={(value) => setFilter({ status: value })}
          >
            <SelectTrigger
              className="w-full md:w-40"
              aria-label="Filter status booking"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {statusFilterOptions.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="col-span-2 md:contents">
            <Select
              value={filters.period}
              onValueChange={(value) => setFilter({ period: value })}
            >
              <SelectTrigger
                className="w-full md:w-40"
                aria-label="Filter periode acara"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua Periode</SelectItem>
                <SelectItem value="upcoming">Akan Datang</SelectItem>
                <SelectItem value="past">Sudah Lewat</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="hidden items-center gap-2 md:ml-auto md:flex">
          {hasFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetFilters}
              className="text-muted-foreground hover:text-foreground"
            >
              <XIcon className="h-3.5 w-3.5" />
              Hapus filter
            </Button>
          )}
          <span
            aria-live="polite"
            className="text-xs tabular-nums text-muted-foreground"
          >
            {counter}
          </span>
          <ToggleGroup
            type="single"
            variant="outline"
            spacing={0}
            value={viewMode}
            onValueChange={(value) => {
              if (value === "table" || value === "card") switchView(value);
            }}
            className="hidden md:flex"
            aria-label="Mode tampilan"
          >
            <ToggleGroupItem
              value="table"
              aria-label="Tampilan tabel"
              title="Tampilan tabel"
              className="data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
            >
              <TableIcon className="h-4 w-4" />
            </ToggleGroupItem>
            <ToggleGroupItem
              value="card"
              aria-label="Tampilan kartu"
              title="Tampilan kartu"
              className="data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
            >
              <GridViewIcon className="h-4 w-4" />
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      <div className="-mt-1 flex justify-end md:hidden">
        <span
          aria-live="polite"
          className="text-xs tabular-nums text-muted-foreground"
        >
          {counter}
        </span>
      </div>

      {list.loading ? (
        showCards ? (
          <ProductCardsSkeleton count={6} />
        ) : (
          <ProductTableRowsSkeleton rows={8} />
        )
      ) : list.error && list.items.length === 0 ? (
        <Card className="overflow-hidden">
          <EmptyState
            title="Gagal memuat"
            subtitle="Periksa koneksi internet Anda lalu coba lagi."
          >
            <Button type="button" variant="outline" onClick={list.retry}>
              Coba Lagi
            </Button>
          </EmptyState>
        </Card>
      ) : list.items.length === 0 ? (
        <Card className="overflow-hidden">
          {hasFilters ? (
            <EmptyState
              title="Tidak ada booking yang cocok"
              subtitle="Coba ubah kata kunci atau reset filter."
            >
              <Button type="button" variant="outline" onClick={resetFilters}>
                <XIcon className="h-4 w-4" />
                Reset Filter
              </Button>
            </EmptyState>
          ) : (
            <EmptyState
              title="Tidak ada booking akan datang yang belum disiapkan"
              subtitle="Booking yang sudah disiapkan ada di filter Sudah Disiapkan dan di halaman Proyek. Booking lama bisa dibuka lewat Semua Periode."
            >
              <div className="flex flex-wrap items-center justify-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setFilter({ period: "all", dp: "all" })}
                >
                  Tampilkan semua periode
                </Button>
                <Button asChild>
                  <Link href="/admin/bookings/new">
                    <PlusIcon className="h-4 w-4" />
                    Tambah Booking
                  </Link>
                </Button>
              </div>
            </EmptyState>
          )}
        </Card>
      ) : showCards ? (
        <BookingCardList
          items={list.items}
          deletingId={deletingId}
          statusBusyId={statusBusyId}
          loadingMore={list.loadingMore}
          onStatusChange={handleStatusChange}
          onDelete={handleDeleteClick}
        />
      ) : (
        <BookingsTable
          items={list.items}
          deletingId={deletingId}
          statusBusyId={statusBusyId}
          loadingMore={list.loadingMore}
          onStatusChange={handleStatusChange}
          onDelete={handleDeleteClick}
        />
      )}

      {/* Single sentinel after the active view */}
      <div ref={sentinelRef} className="h-px w-full" aria-hidden="true" />

      {!list.loading && list.error && list.items.length > 0 && (
        <div className="flex items-center justify-center gap-3 py-2">
          <p className="text-sm text-destructive">Gagal memuat. Coba lagi</p>
          <Button type="button" variant="outline" size="sm" onClick={list.retry}>
            Coba Lagi
          </Button>
        </div>
      )}

      {!list.loading && !list.error && !list.hasMore && list.items.length > 0 && (
        <p className="pt-1 text-center text-xs text-muted-foreground">
          Semua booking sudah ditampilkan
        </p>
      )}

      <ConfirmModal
        open={confirmRow !== null}
        title={
          confirmRow
            ? `Hapus booking ${confirmRow.customer_name} (${formatDate(confirmRow.event_date)})?`
            : ""
        }
        description="Tindakan ini tidak dapat dibatalkan."
        busy={deletingId !== null}
        disabled={impact?.blocked ?? false}
        onConfirm={performDelete}
        onClose={closeConfirm}
      >
        {!impact ? (
          <p className="text-muted-foreground">Memeriksa relasi data…</p>
        ) : (
          <>
            {impact.lines.map((line, i) => (
              <p
                key={i}
                className={
                  line.danger
                    ? "font-medium text-destructive"
                    : "text-muted-foreground"
                }
              >
                {line.text}
              </p>
            ))}
            {confirmRow && (
              <ModalLinkRow
                href={`/admin/bookings/${confirmRow.id}`}
                main="Lihat detail booking"
                sub={confirmRow.products?.name ?? "Custom"}
              />
            )}
          </>
        )}
      </ConfirmModal>
    </div>
  );
}
