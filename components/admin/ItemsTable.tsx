"use client";

import Link from "next/link";
import type { Item, ItemVariant } from "@/lib/types";
import { formatStockWithUnit } from "@/lib/units";
import { Badge, Card, Skeleton } from "./ui";
import { LayersIcon, PackageIcon, PencilIcon, TrashIcon } from "./icons";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export type ItemRow = Item & {
  item_variants: ItemVariant[];
};

export function lowStockCount(variants: ItemVariant[]) {
  return variants.filter(
    (v) => v.reorder_point != null && v.stock_quantity <= v.reorder_point,
  ).length;
}

type Props = {
  items: ItemRow[];
  deletingId: string | null;
  /** True while the next infinite-scroll batch is being fetched. */
  loadingMore?: boolean;
  onDelete: (item: ItemRow) => void;
};

// Desktop/tablet table view — presentation only. Data, filters and the
// delete flow live in ItemsView.
export default function ItemsTable({
  items,
  deletingId,
  loadingMore = false,
  onDelete,
}: Props) {
  return (
    <Card className="overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="sticky top-0 z-10 h-10 bg-muted/95 px-4 text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
              Item
            </TableHead>
            <TableHead className="sticky top-0 z-10 h-10 bg-muted/95 px-4 text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
              Kategori
            </TableHead>
            <TableHead className="sticky top-0 z-10 h-10 bg-muted/95 px-4 text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
              Tipe
            </TableHead>
            <TableHead className="sticky top-0 z-10 h-10 bg-muted/95 px-4 text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
              Varian
            </TableHead>
            <TableHead className="sticky top-0 z-10 h-10 min-w-56 bg-muted/95 px-4 text-right text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
              Aksi
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => {
            const low = lowStockCount(item.item_variants);
            return (
              <TableRow key={item.id}>
                <TableCell className="px-4 py-3">
                  <div className="flex items-start gap-3">
                    {item.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.image_url}
                        alt=""
                        className="h-10 w-10 shrink-0 rounded-lg border border-border object-cover"
                      />
                    ) : (
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                        <PackageIcon className="h-4 w-4" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <Link
                        href={`/admin/items/${item.id}`}
                        className="font-medium text-foreground hover:underline underline-offset-4"
                      >
                        {item.name}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        Satuan: {item.base_unit}
                        {item.purchase_unit
                          ? ` · Beli: ${item.purchase_unit} (${item.units_per_purchase} ${item.base_unit})`
                          : ""}
                      </p>
                      {item.type === "rentable" && (
                        <p className="text-xs text-muted-foreground">
                          Dimiliki:{" "}
                          {formatStockWithUnit(
                            item.quantity_owned,
                            item.base_unit,
                            item.purchase_unit,
                            item.units_per_purchase,
                          )}
                        </p>
                      )}
                    </div>
                  </div>
                </TableCell>
                <TableCell className="px-4 py-3 text-muted-foreground">
                  {item.item_category}
                </TableCell>
                <TableCell className="px-4 py-3">
                  <Badge tone={item.type === "rentable" ? "amber" : "blue"}>
                    {item.type === "rentable" ? "Sewa" : "Habis Pakai"}
                  </Badge>
                </TableCell>
                <TableCell className="px-4 py-3">
                  <span className="text-muted-foreground">
                    {item.item_variants.length} varian
                  </span>
                  {low > 0 && (
                    <span className="ml-2">
                      <Badge tone="red">{low} stok rendah</Badge>
                    </span>
                  )}
                </TableCell>
                <TableCell className="whitespace-nowrap px-4 py-3 text-right">
                  <div className="flex justify-end gap-1">
                    <Button asChild variant="ghost" size="sm">
                      <Link href={`/admin/items/${item.id}`}>
                        <LayersIcon className="h-3.5 w-3.5" />
                        Varian
                      </Link>
                    </Button>
                    <Button asChild variant="ghost" size="sm">
                      <Link href={`/admin/items/${item.id}/edit`}>
                        <PencilIcon className="h-3.5 w-3.5" />
                        Ubah
                      </Link>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => onDelete(item)}
                      disabled={deletingId === item.id}
                      className="text-destructive hover:text-destructive"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                      {deletingId === item.id ? "…" : "Hapus"}
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
          {loadingMore &&
            Array.from({ length: 3 }).map((_, i) => (
              <TableRow key={`loading-${i}`} aria-hidden="true">
                <TableCell colSpan={5} className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Skeleton className="h-4 w-1/3" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                    <Skeleton className="hidden h-5 w-16 rounded-full sm:block" />
                    <Skeleton className="hidden h-4 w-20 md:block" />
                  </div>
                </TableCell>
              </TableRow>
            ))}
        </TableBody>
      </Table>
    </Card>
  );
}
