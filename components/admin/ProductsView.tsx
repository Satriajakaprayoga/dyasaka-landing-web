"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { Category } from "@/lib/types";
import { supabase } from "@/lib/supabase";
import ProductsTable from "./ProductsTable";
import ProductCardList from "./ProductCardList";
import {
  useInfiniteProducts,
  useDebouncedValue,
  type ProductRow,
} from "./useInfiniteProducts";
import { useSnackbar } from "./Snackbar";
import { useAdminViewMode, useInfiniteSentinel } from "./useInfiniteList";
import { usePersistentFilters } from "./usePersistentFilters";
import ConfirmModal, {
  ImpactBookingList,
  type ImpactBookingRef,
} from "./ConfirmModal";
import { Card, EmptyState } from "./ui";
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

type Impact = {
  blocked: boolean;
  lines: { text: string; danger: boolean }[];
  bookings: ImpactBookingRef[];
};

const statusFilterOptions = [
  { value: "all", label: "Semua Status" },
  { value: "active", label: "Aktif" },
  { value: "inactive", label: "Nonaktif" },
] as const;

const VIEW_MODE_KEY = "productViewMode";

/**
 * Products list container: owns filter state, the infinite-scroll data
 * source, view switching (phone = cards, larger screens = persisted
 * table/card preference) and the shared add/edit/delete flows. The
 * table and card views are presentation-only.
 */
export default function ProductsView() {
  const router = useRouter();
  const { showSnackbar } = useSnackbar();

  // ---------- filters (persisted across navigation, shared by both views) ----------
  const [filters, setFilter, resetFilters] = usePersistentFilters<{
    q: string;
    cat: string;
    status: string;
  }>("admin-products-filters", { q: "", cat: "all", status: "all" });

  const debouncedQ = useDebouncedValue(filters.q, 350);
  const status =
    filters.status === "active" || filters.status === "inactive"
      ? filters.status
      : "all";

  const list = useInfiniteProducts({
    search: debouncedQ,
    category: filters.cat,
    status,
  });

  // ---------- categories for the dropdown (server filter needs ids) ----------
  const [categories, setCategories] = useState<Category[]>([]);
  useEffect(() => {
    let cancelled = false;
    supabase
      .from("categories")
      .select("id, name")
      .order("name")
      .then(({ data }) => {
        if (!cancelled) setCategories((data ?? []) as Category[]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // `cat` held a category NAME before server-side filtering existed —
  // reset stale persisted values so the select never shows a blank option.
  useEffect(() => {
    if (
      categories.length > 0 &&
      filters.cat !== "all" &&
      !categories.some((c) => c.id === filters.cat)
    ) {
      setFilter({ cat: "all" });
    }
  }, [categories, filters.cat, setFilter]);

  // ---------- view mode ----------
  // Phones always get cards; larger screens use the persisted preference
  // (localStorage "productViewMode"), falling back to the table.
  // Phones always get cards; tablets (with the sidebar open) get cards by
  // default too; larger screens use the persisted preference
  // (localStorage "productViewMode"), falling back to the table.
  const { viewMode, switchView, showCards } = useAdminViewMode(
    VIEW_MODE_KEY,
    1024,
  );

  // Filter changes restart from batch 1 — scroll back to the top
  // (skipped on the initial mount).
  const firstFilterRun = useRef(true);
  useEffect(() => {
    if (firstFilterRun.current) {
      firstFilterRun.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
  }, [debouncedQ, filters.cat, filters.status]);

  // ---------- shared delete flow (with impact check) ----------
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmRow, setConfirmRow] = useState<ProductRow | null>(null);
  const [impact, setImpact] = useState<Impact | null>(null);

  function closeConfirm() {
    setConfirmRow(null);
    setImpact(null);
  }

  // bookings.product_id keeps its RESTRICT FK, but the BEFORE DELETE
  // trigger (20261020140000) cancels active bookings and unlinks the
  // rest before the constraint is checked — so deletion proceeds and
  // the modal lists the affected bookings as links to inspect first.
  // Photos + recipe rows cascade (storage files removed by the API).
  async function computeImpact(p: ProductRow): Promise<Impact> {
    const [bookingsRes, images, recipe] = await Promise.all([
      supabase
        .from("bookings")
        .select("id, customer_name, event_date, status")
        .eq("product_id", p.id)
        .order("event_date"),
      supabase
        .from("product_images")
        .select("id", { count: "exact", head: true })
        .eq("product_id", p.id),
      supabase
        .from("product_items")
        .select("id", { count: "exact", head: true })
        .eq("product_id", p.id),
    ]);

    const bookings = (bookingsRes.data ?? []) as unknown as ImpactBookingRef[];
    const activeFirst = [...bookings].sort((a, b) => {
      const aActive = a.status === "pending" || a.status === "confirmed" ? 0 : 1;
      const bActive = b.status === "pending" || b.status === "confirmed" ? 0 : 1;
      return aActive - bActive;
    });

    const activeCount = bookings.filter(
      (b) => b.status === "pending" || b.status === "confirmed",
    ).length;
    const finishedCount = bookings.length - activeCount;

    const lines: Impact["lines"] = [];
    if (activeCount > 0) {
      lines.push({
        text: `${activeCount} booking aktif (pending/confirmed) akan dibatalkan.`,
        danger: true,
      });
    }
    if (finishedCount > 0) {
      lines.push({
        text: `${finishedCount} booking selesai/batal tetap tersimpan, hanya lepas dari produk ini.`,
        danger: false,
      });
    }
    if ((images.count ?? 0) > 0) {
      lines.push({
        text: `${images.count} foto produk (beserta filenya di storage) akan ikut terhapus.`,
        danger: false,
      });
    }
    if ((recipe.count ?? 0) > 0) {
      lines.push({
        text: `${recipe.count} baris Isi Paket (resep) akan ikut terhapus.`,
        danger: false,
      });
    }
    if (lines.length === 0) {
      lines.push({
        text: "Tidak ada data terkait — aman untuk dihapus.",
        danger: false,
      });
    }
    return { blocked: false, lines, bookings: activeFirst };
  }

  async function handleDeleteClick(p: ProductRow) {
    setConfirmRow(p);
    setImpact(null);
    setImpact(await computeImpact(p));
  }

  async function performDelete() {
    if (!confirmRow) return;

    setDeletingId(confirmRow.id);
    setDeleteError(null);

    const res = await fetch(`/api/admin/products?id=${confirmRow.id}`, {
      method: "DELETE",
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      closeConfirm();
      setDeletingId(null);
      setDeleteError(body.error ?? "Gagal menghapus produk");
      return;
    }

    // Local removal keeps the scroll position; if the remaining items
    // can't fill the screen, the sentinel effect below fetches the next
    // batch automatically.
    list.removeLocal(confirmRow.id);
    closeConfirm();
    setDeletingId(null);
  }

  const onEdit = useCallback(
    (p: ProductRow) => router.push(`/admin/products/${p.id}/edit`),
    [router],
  );

  // ---------- copy public product link ----------
  // Same link as "Salin Tautan Booking" in the edit form:
  // `${origin}/product/${id}`. The icon flips to a check for 2 seconds.
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );
  const onCopyLink = useCallback(
    async (p: ProductRow) => {
      try {
        await navigator.clipboard.writeText(
          `${window.location.origin}/product/${p.id}`,
        );
        setCopiedId(p.id);
        if (copyTimer.current) clearTimeout(copyTimer.current);
        copyTimer.current = setTimeout(() => setCopiedId(null), 2000);
      } catch {
        showSnackbar(
          "Tautan tidak dapat disalin. Salin alamat halaman produk secara manual.",
          "error",
        );
      }
    },
    [showSnackbar],
  );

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
    filters.q.trim() !== "" || filters.cat !== "all" || filters.status !== "all";

  return (
    <div className="space-y-4">
      {deleteError && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {deleteError}
        </p>
      )}

      {/* Toolbar (shared by both views). Phones: search + counter on one row,
          filters on the next; the filter reset sits inside the search box. */}
      <div className="sticky top-12 z-20 -mx-4 -mt-2 flex flex-wrap items-center gap-2 bg-muted px-4 py-2 md:static md:mx-0 md:mt-0 md:bg-transparent md:p-0">
        <InputGroup className="min-w-0 flex-1 md:min-w-56 md:max-w-sm">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            placeholder="Cari produk…"
            value={filters.q}
            onChange={(e) => setFilter({ q: e.target.value })}
            aria-label="Cari produk"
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
        <span
          aria-live="polite"
          className="shrink-0 text-xs tabular-nums text-muted-foreground md:hidden"
        >
          {list.loading
            ? "Memuat…"
            : `${list.items.length} dari ${list.total} produk`}
        </span>
        <div className="grid w-full grid-cols-2 items-center gap-2 md:contents">
          <Select
            value={filters.cat}
            onValueChange={(value) => setFilter({ cat: value })}
          >
            <SelectTrigger className="w-full md:w-44" aria-label="Filter kategori">
              <SelectValue placeholder="Semua Kategori" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua Kategori</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={filters.status}
            onValueChange={(value) => setFilter({ status: value })}
          >
            <SelectTrigger className="w-full md:w-36" aria-label="Filter status">
              <SelectValue placeholder="Semua Status" />
            </SelectTrigger>
            <SelectContent>
              {statusFilterOptions.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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
            {list.loading
              ? "Memuat…"
              : `${list.items.length} dari ${list.total} produk`}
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
              title="Produk tidak ditemukan"
              subtitle="Coba ubah kata kunci atau reset filter."
            >
              <Button type="button" variant="outline" onClick={resetFilters}>
                <XIcon className="h-4 w-4" />
                Reset Filter
              </Button>
            </EmptyState>
          ) : (
            <EmptyState
              title="Belum ada produk"
              subtitle="Tambahkan produk pertama untuk melengkapi katalog."
            >
              <Button asChild>
                <Link href="/admin/products/new">
                  <PlusIcon className="h-4 w-4" />
                  Tambah Produk
                </Link>
              </Button>
            </EmptyState>
          )}
        </Card>
      ) : showCards ? (
        <ProductCardList
          items={list.items}
          deletingId={deletingId}
          loadingMore={list.loadingMore}
          onEdit={onEdit}
          onDelete={handleDeleteClick}
          onCopyLink={onCopyLink}
          copiedId={copiedId}
        />
      ) : (
        <ProductsTable
          items={list.items}
          deletingId={deletingId}
          loadingMore={list.loadingMore}
          onEdit={onEdit}
          onDelete={handleDeleteClick}
          onCopyLink={onCopyLink}
          copiedId={copiedId}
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
          Semua produk sudah ditampilkan
        </p>
      )}

      <ConfirmModal
        open={confirmRow !== null}
        title={confirmRow ? `Hapus produk “${confirmRow.name}”?` : ""}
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
            {impact.bookings.length > 0 && (
              <>
                <p className="pt-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Booking terkait — klik untuk memeriksa
                </p>
                <ImpactBookingList bookings={impact.bookings} />
              </>
            )}
          </>
        )}
      </ConfirmModal>
    </div>
  );
}
