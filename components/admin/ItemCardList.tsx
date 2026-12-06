"use client";

import Link from "next/link";
import { lowStockCount, type ItemRow } from "./ItemsTable";
import { formatStockWithUnit } from "@/lib/units";
import { Badge, Card, Skeleton } from "./ui";
import { LayersIcon, PackageIcon, PencilIcon, TrashIcon } from "./icons";
import { Button } from "@/components/ui/button";

type Props = {
  items: ItemRow[];
  deletingId: string | null;
  /** True while the next infinite-scroll batch is being fetched. */
  loadingMore?: boolean;
  onDelete: (item: ItemRow) => void;
};

// Card view — the phone default (1 column) and the desktop/tablet
// alternative via the view toggle (2–3 columns). Presentation only:
// data, filters and the delete flow live in ItemsView.
export default function ItemCardList({
  items,
  deletingId,
  loadingMore = false,
  onDelete,
}: Props) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => {
        const low = lowStockCount(item.item_variants);
        return (
          <Card
            key={item.id}
            className="flex flex-col p-4 transition hover:shadow-md"
          >
            <div className="flex items-center gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                {item.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.image_url}
                    alt=""
                    className="h-9 w-9 shrink-0 rounded-lg border border-border object-cover"
                  />
                ) : (
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <PackageIcon className="h-3.5 w-3.5" />
                  </span>
                )}
                <Link
                  href={`/admin/items/${item.id}`}
                  className="min-w-0 flex-1 truncate text-sm font-medium text-foreground hover:underline underline-offset-2"
                >
                  {item.name}
                </Link>
              </div>
              <Badge tone={item.type === "rentable" ? "amber" : "blue"}>
                {item.type === "rentable" ? "Sewa" : "Habis Pakai"}
              </Badge>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Badge tone="gray">
                {item.item_category}
              </Badge>
              <Badge tone="gray">
                {item.item_variants.length} varian
              </Badge>
              {low > 0 && <Badge tone="red">{low} stok rendah</Badge>}
            </div>

            <p className="mt-2 text-xs text-muted-foreground">
              Satuan: {item.base_unit}
              {item.purchase_unit
                ? ` · Beli: ${item.purchase_unit} (${item.units_per_purchase} ${item.base_unit})`
                : ""}
            </p>
            {item.type === "rentable" && (
              <p className="mt-2 text-xs text-muted-foreground">
                Dimiliki:{" "}
                {formatStockWithUnit(
                  item.quantity_owned,
                  item.base_unit,
                  item.purchase_unit,
                  item.units_per_purchase,
                )}
              </p>
            )}

            {/* mt-auto pins actions to the bottom so grid rows stretch
                to equal heights. */}
            <div className="mt-auto pt-3">
              <div className="flex gap-2 border-t border-border pt-3 md:justify-end">
                <Button
                  asChild
                  variant="outline"
                  className="min-h-11 flex-1 md:min-h-8 md:flex-none"
                >
                  <Link href={`/admin/items/${item.id}`}>
                    <LayersIcon className="h-3.5 w-3.5" />
                    Varian
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  className="min-h-11 flex-1 md:min-h-8 md:flex-none"
                >
                  <Link href={`/admin/items/${item.id}/edit`}>
                    <PencilIcon className="h-3.5 w-3.5" />
                    Ubah
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => onDelete(item)}
                  disabled={deletingId === item.id}
                  className="min-h-11 flex-1 md:min-h-8 md:flex-none"
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                  {deletingId === item.id ? "…" : "Hapus"}
                </Button>
              </div>
            </div>
          </Card>
        );
      })}
      {loadingMore &&
        Array.from({ length: 3 }).map((_, i) => (
          <ItemCardSkeleton key={`loading-${i}`} />
        ))}
    </div>
  );
}

function ItemCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex flex-col rounded-xl border border-border bg-card p-4 shadow-xs"
    >
      <div className="flex items-center gap-2">
        <Skeleton className="h-4 min-w-0 flex-1" />
        <Skeleton className="h-5 w-20 shrink-0 rounded-full" />
      </div>
      <div className="mt-2 flex gap-1.5">
        <Skeleton className="h-5 w-20 rounded-full" />
        <Skeleton className="h-5 w-16 rounded-full" />
        <Skeleton className="h-5 w-24 rounded-full" />
      </div>
      <div className="mt-3 flex gap-2 border-t border-border pt-3 md:justify-end">
        <Skeleton className="h-11 flex-1 rounded-lg md:h-9 md:w-24" />
        <Skeleton className="h-11 flex-1 rounded-lg md:h-9 md:w-24" />
        <Skeleton className="h-11 flex-1 rounded-lg md:h-9 md:w-24" />
      </div>
    </div>
  );
}
