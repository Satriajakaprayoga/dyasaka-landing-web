"use client";

import type { ProductRow } from "./useInfiniteProducts";
import { Badge, Card, Skeleton, formatRupiah } from "./ui";
import { PackageIcon, PencilIcon, TrashIcon } from "./icons";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { MoreHorizontalIcon } from "lucide-react";

type Props = {
  items: ProductRow[];
  deletingId: string | null;
  /** True while the next infinite-scroll batch is being fetched. */
  loadingMore?: boolean;
  onEdit: (p: ProductRow) => void;
  onDelete: (p: ProductRow) => void;
};

// Desktop/tablet table view — presentation only. Data, filters and the
// delete flow live in ProductsView (useInfiniteProducts + ConfirmModal).
export default function ProductsTable({
  items,
  deletingId,
  loadingMore = false,
  onEdit,
  onDelete,
}: Props) {
  return (
    <Card className="overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="sticky top-0 z-10 h-10 bg-muted/95 px-4 text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
              Produk
            </TableHead>
            <TableHead className="sticky top-0 z-10 h-10 bg-muted/95 px-4 text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
              Kategori
            </TableHead>
            <TableHead className="sticky top-0 z-10 h-10 bg-muted/95 px-4 text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
              Harga
            </TableHead>
            <TableHead className="sticky top-0 z-10 h-10 bg-muted/95 px-4 text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
              Status
            </TableHead>
            <TableHead className="sticky top-0 z-10 h-10 min-w-24 bg-muted/95 px-4 text-right text-xs uppercase tracking-wide text-muted-foreground backdrop-blur">
              Aksi
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((p) => {
            const cover = [...(p.product_images ?? [])].sort(
              (a, b) => a.sort_order - b.sort_order,
            )[0];
            return (
              <TableRow key={p.id}>
                <TableCell className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    {cover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={cover.image_url}
                        alt={p.name}
                        className="h-10 w-10 shrink-0 rounded-lg border border-border object-cover"
                      />
                    ) : (
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                        <PackageIcon className="h-4 w-4" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate font-medium text-foreground">
                        {p.name}
                        {p.cost_source === "vendor" && (
                          <Badge tone="blue">Vendor</Badge>
                        )}
                      </p>
                      {p.description && (
                        <p className="max-w-xs truncate text-xs text-muted-foreground">
                          {p.description}
                        </p>
                      )}
                    </div>
                  </div>
                </TableCell>
                <TableCell className="px-4 py-3 text-muted-foreground">
                  {p.categories?.name ?? "—"}
                </TableCell>
                <TableCell className="whitespace-nowrap px-4 py-3 font-medium tabular-nums text-foreground">
                  {formatRupiah(p.price)}
                  {p.vendor_price != null && (
                    <span className="block text-xs font-normal text-muted-foreground">
                      vendor {formatRupiah(Number(p.vendor_price))} · margin{" "}
                      {formatRupiah(p.price - Number(p.vendor_price))}
                    </span>
                  )}
                </TableCell>
                <TableCell className="px-4 py-3">
                  <Badge tone={p.is_active ? "green" : "gray"}>
                    {p.is_active ? "Aktif" : "Nonaktif"}
                  </Badge>
                </TableCell>
                <TableCell className="whitespace-nowrap px-4 py-3 text-right">
                  <div className="flex justify-end">
                    {deletingId === p.id ? (
                      <span className="px-2 text-xs text-muted-foreground">
                        Menghapus…
                      </span>
                    ) : (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Aksi untuk ${p.name}`}
                          >
                            <MoreHorizontalIcon />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => onEdit(p)}>
                            <PencilIcon />
                            Ubah
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => onDelete(p)}
                          >
                            <TrashIcon />
                            Hapus
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
          {loadingMore &&
            Array.from({ length: 3 }).map((_, i) => (
              <TableRow key={`loading-${i}`} aria-hidden="true">
                <TableCell colSpan={5} className="p-4">
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-10 w-10 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Skeleton className="h-4 w-1/3" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                    <Skeleton className="hidden h-4 w-24 sm:block" />
                    <Skeleton className="hidden h-4 w-16 md:block" />
                  </div>
                </TableCell>
              </TableRow>
            ))}
        </TableBody>
      </Table>
    </Card>
  );
}
