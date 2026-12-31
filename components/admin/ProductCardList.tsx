"use client";

import { useState } from "react";
import Link from "next/link";
import type { ProductRow } from "./useInfiniteProducts";
import { Badge, Card, Skeleton, formatRupiah } from "./ui";
import {
  CheckIcon,
  ChevronDownIcon,
  PackageIcon,
  ShareIcon,
  PencilIcon,
  TrashIcon,
} from "./icons";
import { Button } from "@/components/ui/button";

type RecipeDetailRow = {
  id: string;
  quantity: number;
  is_included: boolean;
  is_show_public: boolean;
  item_variants: {
    color: string | null;
    size: string | null;
    items: { name: string } | null;
  } | null;
};

function recipeTitle(row: RecipeDetailRow) {
  const v = row.item_variants;
  const name = v?.items?.name ?? "Varian";
  const details = [v?.color, v?.size].filter(Boolean).join(", ");
  return details ? `${name} (${details})` : name;
}

/**
 * Collapsible "Isi Paket" preview inside a product card — same
 * details/summary pattern as the inventory variant history. Lazy:
 * the recipe is fetched from GET /api/admin/product-items the first
 * time the card expands, then cached in state for re-expands (fresh
 * data on the next page render).
 */
function ProductRecipeDetails({
  productId,
  count,
}: {
  productId: string;
  /** Recipe size from the list aggregate, shown before rows load. */
  count?: number;
}) {
  const [rows, setRows] = useState<RecipeDetailRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    if (rows || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/admin/product-items?product_id=${productId}`,
      );
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.error ?? `Gagal memuat isi paket (HTTP ${res.status})`);
      } else {
        const body = await res.json();
        setRows(body.items ?? []);
      }
    } catch {
      setError("Gagal memuat isi paket");
    } finally {
      setLoading(false);
    }
  }

  return (
    <details
      className="group mt-3 border-t border-border pt-1"
      onToggle={(e) => {
        if ((e.target as HTMLDetailsElement).open) load();
      }}
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-xs font-medium text-muted-foreground hover:text-foreground md:min-h-0 md:py-2 [&::-webkit-details-marker]:hidden">
        <span>Isi Paket ({rows ? rows.length : (count ?? 0)} item)</span>
        <ChevronDownIcon className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-2 pb-1">
        {loading && (
          <div className="space-y-2" aria-hidden="true">
            <Skeleton className="h-3 w-4/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
        )}
        {error && <p className="text-xs text-destructive">{error}</p>}
        {rows && rows.length === 0 && (
          <p className="text-xs text-muted-foreground">Belum ada item dalam paket.</p>
        )}
        {rows && rows.length > 0 && (
          <ul className="space-y-1.5">
            {rows.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <span className="min-w-0 truncate text-muted-foreground">
                  <span className="font-medium tabular-nums text-foreground">
                    {r.quantity}&times;
                  </span>{" "}
                  {recipeTitle(r)}
                </span>
                <span className="flex shrink-0 gap-1">
                  <Badge tone={r.is_included ? "green" : "gray"}>
                    {r.is_included ? "Termasuk" : "Tambahan"}
                  </Badge>
                  <Badge tone={r.is_show_public ? "blue" : "gray"}>
                    {r.is_show_public ? "Tampil" : "Sembunyi"}
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

const MAX_PHOTOS = 4;

/**
 * Product photo with up to 4 slides and dot indicators overlaid at the
 * bottom center. When there are no photos a muted placeholder box is
 * shown. The photo still links to the edit page but stays out of the
 * keyboard tab order so each card has one stop (the title).
 */
function ProductPhoto({
  productId,
  name,
  photos,
}: {
  productId: string;
  name: string;
  photos: { image_url: string; sort_order: number }[];
}) {
  const [index, setIndex] = useState(0);
  const slides = [...photos]
    .sort((a, b) => a.sort_order - b.sort_order)
    .slice(0, MAX_PHOTOS);
  const current = slides[Math.min(index, slides.length - 1)];

  return (
    <div className="relative aspect-[5/6] w-20 shrink-0 overflow-hidden rounded-xl border border-border bg-muted sm:w-24 md:w-28">
      <Link
        href={`/admin/products/${productId}/edit`}
        tabIndex={-1}
        aria-hidden="true"
        className="flex h-full w-full items-center justify-center "
      >
        {current ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={current.image_url}
            alt={name}
            className="h-full w-full object-cover"
          />
        ) : (
          <PackageIcon className="h-6 w-6 text-muted-foreground" />
        )}
      </Link>
      {slides.length > 1 && (
        <div className="absolute inset-x-0 bottom-1.5 flex items-center justify-center gap-0.5">
          {slides.map((slide, i) => (
            <button
              key={slide.image_url}
              type="button"
              tabIndex={-1}
              aria-label={`Tampilkan foto ${i + 1} dari ${slides.length}`}
              aria-current={i === index ? "true" : undefined}
              onClick={() => setIndex(i)}
              className="rounded-full p-0.5"
            >
              <span
                aria-hidden="true"
                className={`block h-1.5 rounded-full transition-all ${
                  i === index ? "w-3 bg-white" : "w-1.5 bg-white/50"
                }`}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

type Props = {
  items: ProductRow[];
  deletingId: string | null;
  /** True while the next infinite-scroll batch is being fetched. */
  loadingMore?: boolean;
  onEdit: (p: ProductRow) => void;
  onDelete: (p: ProductRow) => void;
  /** Copies the public product link; `copiedId` drives the brief check icon. */
  onCopyLink: (p: ProductRow) => void;
  copiedId: string | null;
};

function ProductCard({
  product: p,
  deletingId,
  copiedId,
  onEdit,
  onDelete,
  onCopyLink,
}: {
  product: ProductRow;
  deletingId: string | null;
  copiedId: string | null;
  onEdit: (p: ProductRow) => void;
  onDelete: (p: ProductRow) => void;
  onCopyLink: (p: ProductRow) => void;
}) {
  const recipeCount = p.product_items?.[0]?.count ?? 0;

  return (
    <Card className="flex flex-col p-3 transition hover:shadow-md md:p-4">
      <div className="flex gap-3">
        <ProductPhoto
          productId={p.id}
          name={p.name}
          photos={p.product_images ?? []}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          {p.categories?.name && (
            <p className="truncate text-[11px] leading-tight text-muted-foreground">
              {p.categories.name}
            </p>
          )}

          <div className="mt-0.5 flex items-start justify-between gap-2">
            {/* title */}
            <Link
              href={`/admin/products/${p.id}/edit`}
              className="line-clamp-2 min-w-0 text-sm font-semibold leading-snug text-foreground underline-offset-4 hover:underline"
            >
              {p.name}
            </Link>
            <div className="shrink-0 text-right">
              <p className="text-sm font-semibold tabular-nums leading-snug text-foreground">
                {formatRupiah(p.price)}
              </p>
            </div>
          </div>

          {p.description && (
            <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              {p.description}
            </p>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge tone={p.is_active ? "green" : "gray"}>
              {p.is_active ? "Aktif" : "Nonaktif"}
            </Badge>
          </div>

          <div className="mt-auto flex gap-2 pt-3">
            <Button
              type="button"
              onClick={() => onEdit(p)}
              className="min-h-10 flex-1 md:min-h-8 md:px-4"
            >
              <PencilIcon className="h-3.5 w-3.5" />
              Ubah
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onCopyLink(p)}
              aria-label={`Salin tautan produk ${p.name}`}
              title={copiedId === p.id ? "Tautan disalin" : "Salin tautan"}
              className="min-h-10 w-10 shrink-0 md:min-h-8 md:w-9"
            >
              {copiedId === p.id ? (
                <CheckIcon className="h-4 w-4 text-green-600" />
              ) : (
                <ShareIcon className="h-4 w-4" />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onDelete(p)}
              disabled={deletingId === p.id}
              aria-label={`Hapus produk ${p.name}`}
              title="Hapus"
              className="min-h-10 w-10 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive md:min-h-8 md:w-9"
            >
              <TrashIcon className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {recipeCount > 0 && (
        <ProductRecipeDetails productId={p.id} count={recipeCount} />
      )}
    </Card>
  );
}

// Card view — the phone default (1 column) and the desktop/tablet
// alternative via the view toggle (2–3 columns). Presentation only:
// data, filters and the delete flow live in ProductsView.
export default function ProductCardList({
  items,
  deletingId,
  loadingMore = false,
  onEdit,
  onDelete,
  onCopyLink,
  copiedId,
}: Props) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
      {items.map((p) => (
        <ProductCard
          key={p.id}
          product={p}
          deletingId={deletingId}
          copiedId={copiedId}
          onEdit={onEdit}
          onDelete={onDelete}
          onCopyLink={onCopyLink}
        />
      ))}
      {loadingMore &&
        Array.from({ length: 3 }).map((_, i) => (
          <ProductCardSkeleton key={`loading-${i}`} />
        ))}
    </div>
  );
}

function ProductCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex flex-col rounded-xl border border-border bg-card p-3 shadow-xs md:p-4"
    >
      <div className="flex gap-3">
        <Skeleton className="aspect-[5/6] w-20 shrink-0 rounded-xl sm:w-24 md:w-28" />
        <div className="flex min-w-0 flex-1 flex-col">
          <Skeleton className="h-3 w-16" />
          <div className="mt-1.5 flex justify-between gap-2">
            <Skeleton className="h-4 min-w-0 flex-1" />
            <Skeleton className="h-4 w-16 shrink-0" />
          </div>
          <Skeleton className="mt-2 h-3 w-full" />
          <Skeleton className="mt-2 h-5 w-24 rounded-full" />
          <div className="mt-auto flex gap-2 pt-3">
            <Skeleton className="h-10 flex-1 rounded-lg md:h-8" />
            <Skeleton className="h-10 w-10 shrink-0 rounded-lg md:h-8 md:w-9" />
          </div>
        </div>
      </div>
    </div>
  );
}
