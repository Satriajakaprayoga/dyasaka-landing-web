"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import type { Category } from "@/lib/types";
import { Input } from "@/components/ui/input";
import {
  useDebouncedValue,
  useInfiniteList,
  useInfiniteSentinel,
} from "./useInfiniteList";
import {
  Card,
  EmptyState,
  Skeleton,
  btnPrimary,
} from "./ui";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  PencilIcon,
  PlusIcon,
  TagIcon,
  TrashIcon,
} from "./icons";
import ConfirmModal from "./ConfirmModal";

type Impact = { blocked: boolean; lines: { text: string; danger: boolean }[] };

/**
 * Categories screen: search + infinite-scroll list with the create
 * form, inline rename and the impact-checked delete. Creates and
 * renames refetch (name-sorted); deletes patch the list locally.
 */
export default function CategoriesView() {
  const router = useRouter();

  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 350);

  const list = useInfiniteList<Category>("/api/admin/categories", { search: debouncedQ }, 12);

  // Filter changes restart from batch 1 — scroll back to the top
  // (skipped on the initial mount).
  const firstFilterRun = useRef(true);
  useEffect(() => {
    if (firstFilterRun.current) {
      firstFilterRun.current = false;
      return;
    }
    window.scrollTo({ top: 0 });
  }, [debouncedQ]);

  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [confirmRow, setConfirmRow] = useState<Category | null>(null);
  const [impact, setImpact] = useState<Impact | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [featuredCategories, setFeaturedCategories] = useState<Category[]>([]);
  const featuredInitialized = useRef(false);

  useEffect(() => {
    if (list.loading || featuredInitialized.current) return;
    featuredInitialized.current = true;

    const configured = list.items
      .filter((category) => category.featured_order != null)
      .sort((a, b) => a.featured_order! - b.featured_order!);
    const initial = configured.length > 0 ? configured : list.items.slice(0, 6);
    setFeaturedCategories(
      initial.map((category, index) => ({ ...category, featured_order: index + 1 })),
    );
  }, [list.items, list.loading]);

  function updateFeaturedCategories(next: Category[]) {
    setFeaturedCategories(
      next.map((category, index) => ({ ...category, featured_order: index + 1 })),
    );
  }

  function moveFeatured(index: number, offset: -1 | 1) {
    const target = index + offset;
    if (target < 0 || target >= featuredCategories.length) return;
    const next = [...featuredCategories];
    [next[index], next[target]] = [next[target], next[index]];
    updateFeaturedCategories(next);
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const res = await fetch("/api/admin/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });

    setSubmitting(false);

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? "Gagal menambah kategori");
      return;
    }

    setName("");
    list.reload();
  }

  function startEdit(c: Category) {
    setEditingId(c.id);
    setEditName(c.name);
    setError(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditName("");
  }

  async function handleRename(e: React.FormEvent) {
    e.preventDefault();
    if (!editingId) return;

    setBusyId(editingId);
    setError(null);

    const res = await fetch("/api/admin/categories", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: editingId, name: editName }),
    });
    setBusyId(null);

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? "Gagal mengubah kategori");
      return;
    }

    setFeaturedCategories((current) =>
      current.map((category) =>
        category.id === editingId
          ? { ...category, name: editName.trim() }
          : category,
      ),
    );
    cancelEdit();
    list.reload();
    router.refresh();
  }

  // categories is RESTRICT-referenced by products AND items — either
  // one blocks the delete.
  async function computeImpact(c: Category): Promise<Impact> {
    const [products, items] = await Promise.all([
      supabase
        .from("products")
        .select("id", { count: "exact", head: true })
        .eq("category_id", c.id),
      supabase
        .from("items")
        .select("id", { count: "exact", head: true })
        .eq("category_id", c.id),
    ]);

    const lines: Impact["lines"] = [];
    const blocked = (products.count ?? 0) > 0 || (items.count ?? 0) > 0;

    if ((products.count ?? 0) > 0) {
      lines.push({
        text: `Masih dipakai ${products.count} produk — pindahkan produk ke kategori lain terlebih dahulu.`,
        danger: true,
      });
    }
    if ((items.count ?? 0) > 0) {
      lines.push({
        text: `Masih dipakai ${items.count} item inventori — pindahkan item ke kategori lain terlebih dahulu.`,
        danger: true,
      });
    }
    if (lines.length === 0) {
      lines.push({ text: "Tidak ada data terkait — aman untuk dihapus.", danger: false });
    }
    return { blocked, lines };
  }

  function closeConfirm() {
    setConfirmRow(null);
    setImpact(null);
  }

  async function handleDeleteClick(c: Category) {
    setConfirmRow(c);
    setImpact(null);
    setImpact(await computeImpact(c));
  }

  async function performDelete() {
    if (!confirmRow) return;

    setDeleting(true);
    setError(null);

    const res = await fetch(`/api/admin/categories?id=${confirmRow.id}`, {
      method: "DELETE",
    });

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      closeConfirm();
      setDeleting(false);
      setError(body.error ?? "Gagal menghapus kategori");
      return;
    }

    closeConfirm();
    setDeleting(false);
    setFeaturedCategories((current) =>
      current
        .filter((category) => category.id !== confirmRow.id)
        .map((category, index) => ({ ...category, featured_order: index + 1 })),
    );
    list.removeLocal(confirmRow.id);
    router.refresh();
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
  const hasFilters = q.trim() !== "";

  const counter = list.loading
    ? "Memuat…"
    : `${list.items.length} dari ${list.total} kategori`;

  return (
    <>
      <Card className="mb-4 overflow-hidden">
        <div className="border-b border-border bg-muted/30 px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">Kategori unggulan beranda</h2>
              <p className="mt-1 max-w-lg text-sm leading-relaxed text-muted-foreground">
                Pilih sampai 6 kategori, lalu atur urutannya. Pilihan ini belum tersimpan.
              </p>
            </div>
            <span className="rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground">
              {featuredCategories.length} dari 6
            </span>
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <div className="grid gap-4 md:grid-cols-[minmax(0,1.15fr)_minmax(240px,0.85fr)]">
            <div>
              <h3 className="text-sm font-semibold text-foreground">Tampil di beranda</h3>
              {featuredCategories.length === 0 ? (
                <p className="mt-3 rounded-lg border border-dashed border-border px-3 py-4 text-sm text-muted-foreground">
                  Belum ada pilihan kategori.
                </p>
              ) : (
                <ol className="mt-2 divide-y divide-border rounded-xl border border-border bg-background">
                  {featuredCategories.map((category, index) => (
                    <li key={category.id} className="flex min-w-0 items-center gap-2 px-3 py-2.5">
                      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-pink-50 text-xs font-semibold text-pink-700">
                        {index + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                        {category.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => moveFeatured(index, -1)}
                        disabled={index === 0}
                        aria-label={`Naikkan ${category.name}`}
                        className="rounded-md p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink-600 disabled:opacity-35"
                      >
                        <ChevronUpIcon className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveFeatured(index, 1)}
                        disabled={index === featuredCategories.length - 1}
                        aria-label={`Turunkan ${category.name}`}
                        className="rounded-md p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink-600 disabled:opacity-35"
                      >
                        <ChevronDownIcon className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateFeaturedCategories(featuredCategories.filter((item) => item.id !== category.id))}
                        aria-label={`Hapus ${category.name} dari kategori unggulan`}
                        className="rounded-md px-2 py-1 text-xs font-medium text-destructive transition hover:bg-destructive/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink-600"
                      >
                        Hapus
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
            <div>
              <h3 className="text-sm font-semibold text-foreground">Tambah kategori</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Gunakan tombol “Unggulkan” pada daftar di bawah. Pilihan dapat diubah kapan saja.
              </p>
              <div className="mt-3 rounded-xl border border-pink-100 bg-pink-50/60 p-3">
                <p className="text-sm font-medium text-gray-900">Pratinjau sementara</p>
                <p className="mt-1 text-xs leading-relaxed text-gray-600">
                  Urutan ini hanya berlaku selama halaman terbuka. Pengaturan akan bisa disimpan setelah pembaruan basis data.
                </p>
              </div>
            </div>
          </div>
        </div>
      </Card>

      <Card className="mb-4 p-4">
        <form onSubmit={handleCreate} className="flex gap-2">
          <Input
            type="text"
            placeholder="Nama kategori baru"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            type="submit"
            disabled={submitting}
            className={btnPrimary + " shrink-0"}
          >
            <PlusIcon className="h-4 w-4" />
            Tambah
          </button>
        </form>
        {error && (
          <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </Card>

      {/* Toolbar */}
      <div className="mb-3 flex items-center gap-2">
        <div className="w-full md:w-64">
          <Input
            type="search"
            placeholder="Cari nama kategori…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Cari kategori"
          />
        </div>
        <span className="ml-auto text-xs text-muted-foreground">{counter}</span>
      </div>

      <Card>
        {list.loading ? (
          <div className="space-y-4 p-4" aria-busy="true">
            {Array.from({ length: 4 }).map((_, i) => (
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
            title={hasFilters ? "Tidak ada kategori yang cocok" : "Belum ada kategori"}
            subtitle={
              hasFilters
                ? "Coba ubah kata kunci."
                : "Tambahkan kategori pertama untuk mengelompokkan produk."
            }
          >
            {hasFilters && (
              <button
                type="button"
                onClick={() => setQ("")}
                className="text-sm font-medium text-foreground underline underline-offset-4"
              >
                Reset Filter
              </button>
            )}
          </EmptyState>
        ) : (
          <>
            <ul className="divide-y divide-border">
              {list.items.map((c) => (
                <li
                  key={c.id}
                  className="flex items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      <TagIcon className="h-4 w-4" />
                    </span>
                    {editingId === c.id ? (
                      <form onSubmit={handleRename} className="flex flex-1 gap-2">
                        <Input
                          type="text"
                          required
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className=" py-1.5"
                          autoFocus
                        />
                        <button
                          type="submit"
                          disabled={busyId === c.id}
                          className="shrink-0 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50"
                        >
                          {busyId === c.id ? "…" : "Simpan"}
                        </button>
                        <button
                          type="button"
                          onClick={cancelEdit}
                          className="shrink-0 rounded-lg px-3 py-1.5 text-sm font-medium text-muted-foreground transition hover:bg-muted"
                        >
                          Batal
                        </button>
                      </form>
                    ) : (
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {c.name}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">{c.slug}</p>
                      </div>
                    )}
                  </div>
                  {editingId !== c.id && (
                    <div className="flex shrink-0 gap-1">
                      {!featuredCategories.some((item) => item.id === c.id) && (
                        <button
                          type="button"
                          onClick={() => updateFeaturedCategories([...featuredCategories, c])}
                          disabled={featuredCategories.length >= 6}
                          title={featuredCategories.length >= 6 ? "Maksimal 6 kategori unggulan" : "Tampilkan di beranda"}
                          className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-pink-700 transition hover:bg-pink-50 disabled:opacity-40"
                        >
                          Tampilkan
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startEdit(c)}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
                      >
                        <PencilIcon className="h-3.5 w-3.5" />
                        Ubah
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteClick(c)}
                        disabled={busyId === c.id}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                        {busyId === c.id ? "…" : "Hapus"}
                      </button>
                    </div>
                  )}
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
                  Semua kategori sudah ditampilkan
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">{counter}</p>
              )}
            </div>
          </>
        )}
      </Card>

      {/* Single sentinel after the list card */}
      <div ref={sentinelRef} className="h-px w-full" aria-hidden="true" />

      <ConfirmModal
        open={confirmRow !== null}
        title={confirmRow ? `Hapus kategori "${confirmRow.name}"?` : ""}
        description="Tindakan ini tidak dapat dibatalkan."
        busy={deleting}
        disabled={impact?.blocked ?? false}
        onConfirm={performDelete}
        onClose={closeConfirm}
      >
        {!impact ? (
          <p className="text-muted-foreground">Memeriksa relasi data…</p>
        ) : (
          impact.lines.map((line, i) => (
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
          ))
        )}
      </ConfirmModal>
    </>
  );
}
