"use client";

import { useState } from "react";
import Link from "next/link";
import type { ProductRow } from "./useInfiniteProducts";
import { Badge, Card, Skeleton, formatRupiah } from "./ui";
import {
  ChevronDownIcon,
  PackageIcon,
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
                    {r.is_included ? "Termasuk" : "Add-on"}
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

type Props = {
  items: ProductRow[];
  deletingId: string | null;
  /** True while the next infinite-scroll batch is being fetched. */
  loadingMore?: boolean;
  onEdit: (p: ProductRow) => void;
  onDelete: (p: ProductRow) => void;
};

// Card view — the phone default (1 column) and the desktop/tablet
// alternative via the view toggle (2–3 columns). Presentation only:
// data, filters and the delete flow live in ProductsView.
export default function ProductCardList({
  items,
  deletingId,
  loadingMore = false,
  onEdit,
  onDelete,
}: Props) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
      {items.map((p) => {
        const cover = [...(p.product_images ?? [])].sort(
          (a, b) => a.sort_order - b.sort_order,
        )[0];
        return (
          <Card
            key={p.id}
            className="flex flex-col p-4 transition hover:shadow-md"
          >
            <div className="flex justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <Link
                  href={`/admin/products/${p.id}/edit`}
                  tabIndex={-1}
                  aria-hidden="true"
                  className="shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={cover.image_url}
                      alt={p.name}
                      className="h-10 w-10 rounded-lg border border-border object-cover"
                    />
                  ) : (
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                      <PackageIcon className="h-4 w-4" />
                    </span>
                  )}
                </Link>
                <div className="min-w-0">
                  {/* title */}
                  <Link
                    href={`/admin/products/${p.id}/edit`}
                    className="line-clamp-2 text-sm font-semibold leading-snug text-foreground underline-offset-4 hover:underline"
                  >
                    {p.name}
                  </Link>
                  {p.categories?.name && (
                    <div className="mt-2 self-start">
                      <Badge tone="gray">{p.categories.name}</Badge>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <Badge tone={p.is_active ? "green" : "gray"}>
                  {p.is_active ? "Aktif" : "Nonaktif"}
                </Badge>
                {p.cost_source === "vendor" && <Badge tone="blue">Vendor</Badge>}
              </div>
            </div>

            {p.description && (
              <p className="mt-2 line-clamp-1 text-xs text-muted-foreground md:line-clamp-2">
                {p.description}
              </p>
            )}

            <div className="mt-3">
              <p className="text-base font-semibold tabular-nums text-foreground">
                {formatRupiah(p.price)}
              </p>
              {p.vendor_price != null && (
                <p className="mt-1 rounded-md bg-muted/50 px-2 py-1 text-xs text-muted-foreground">
                  Vendor {formatRupiah(Number(p.vendor_price))} · Margin{" "}
                  {formatRupiah(p.price - Number(p.vendor_price))}
                </p>
              )}
            </div>

            {(p.product_items?.[0]?.count ?? 0) > 0 && (
              <ProductRecipeDetails
                productId={p.id}
                count={p.product_items?.[0]?.count ?? 0}
              />
            )}

            {/* mt-auto pins actions to the bottom so grid rows stretch
                to equal heights even when the vendor strip is absent. */}
            <div className="mt-auto pt-3">
              <div className="flex gap-2 border-t border-border pt-3 md:justify-end">
                <Button
                  type="button"
                  onClick={() => onEdit(p)}
                  className="min-h-11 flex-1 md:min-h-8 md:flex-none md:px-4"
                >
                  <PencilIcon className="h-3.5 w-3.5" />
                  Ubah
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onDelete(p)}
                  disabled={deletingId === p.id}
                  aria-label={`Hapus produk ${p.name}`}
                  title="Hapus"
                  className="min-h-11 w-11 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive md:min-h-8 md:w-9"
                >
                  <TrashIcon className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </Card>
        );
      })}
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
      className="flex flex-col rounded-xl border border-border bg-card p-4 shadow-xs"
    >
      <div className="flex items-center gap-3">
        <Skeleton className="h-10 w-10 shrink-0 rounded-lg" />
        <Skeleton className="h-4 min-w-0 flex-1" />
        <Skeleton className="h-5 w-14 shrink-0 rounded-full" />
      </div>
      <Skeleton className="mt-2 h-3 w-4/5" />
      <Skeleton className="mt-2 h-5 w-20 rounded-full" />
      <Skeleton className="mt-3 h-5 w-28" />
      <div className="mt-3 flex gap-2 border-t border-border pt-3 md:justify-end">
        <Skeleton className="h-11 flex-1 rounded-lg md:h-8 md:w-20 md:flex-none" />
        <Skeleton className="h-11 w-11 shrink-0 rounded-lg md:h-8 md:w-9" />
      </div>
    </div>
  );
}
