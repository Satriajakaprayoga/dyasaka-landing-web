"use client";

import Link from "next/link";
import type { ProductRow } from "./useInfiniteProducts";
import { Badge, Card, Skeleton, formatRupiah } from "./ui";
import {
  CheckIcon,
  PackageIcon,
  ShareIcon,
  PencilIcon,
  TrashIcon,
} from "./icons";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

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

// Desktop/tablet table view — presentation only. Data, filters and the
// delete flow live in ProductsView (useInfiniteProducts + ConfirmModal).
export default function ProductsTable({
  items,
  deletingId,
  loadingMore = false,
  onEdit,
  onDelete,
  onCopyLink,
  copiedId,
}: Props) {
  return (
    <Card className="overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50 hover:bg-transparent">
            <TableHead className="h-10 px-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Produk
            </TableHead>
            <TableHead className="hidden h-10 px-4 text-xs font-medium uppercase tracking-wide text-muted-foreground xl:table-cell">
              Kategori
            </TableHead>
            <TableHead className="h-10 px-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Harga
            </TableHead>
            <TableHead className="h-10 px-4 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Status
            </TableHead>
            <TableHead className="h-10 min-w-36 px-4 text-right text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Aksi
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((p) => {
            const cover = [...(p.product_images ?? [])].sort(
              (a, b) => a.sort_order - b.sort_order,
            )[0];
            const itemCount = p.product_items?.[0]?.count ?? 0;
            return (
              <TableRow key={p.id}>
                <TableCell className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    {cover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={cover.image_url}
                        alt=""
                        className="h-11 w-11 shrink-0 rounded-lg border border-border object-cover"
                      />
                    ) : (
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                        <PackageIcon className="h-4 w-4" />
                      </span>
                    )}
                    <div className="min-w-0 max-w-[180px] xl:max-w-xs">
                      <p className="flex min-w-0 items-center gap-1.5">
                        <Link
                          href={`/admin/products/${p.id}/edit`}
                          className="truncate font-medium text-foreground underline-offset-4 hover:underline"
                        >
                          {p.name}
                        </Link>
                        {p.cost_source === "vendor" && (
                          <Badge tone="blue">Vendor</Badge>
                        )}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {p.description
                          ? p.description
                          : itemCount > 0
                            ? `${itemCount} item di paket`
                            : "Belum ada deskripsi"}
                      </p>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden px-4 py-3 text-muted-foreground xl:table-cell">
                  <span className="block max-w-36 truncate">
                    {p.categories?.name ?? "—"}
                  </span>
                </TableCell>
                <TableCell className="whitespace-nowrap px-4 py-3 tabular-nums">
                  <span className="font-medium text-foreground">
                    {formatRupiah(p.price)}
                  </span>
                  {p.vendor_price != null && (
                    <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                      Margin {formatRupiah(p.price - Number(p.vendor_price))}
                    </span>
                  )}
                </TableCell>
                <TableCell className="px-4 py-3">
                  <Badge tone={p.is_active ? "green" : "gray"}>
                    {p.is_active ? "Aktif" : "Nonaktif"}
                  </Badge>
                </TableCell>
                <TableCell className="whitespace-nowrap px-4 py-3 text-right">
                  <div className="flex justify-end gap-1">
                    {deletingId === p.id ? (
                      <span className="px-2 py-1.5 text-xs text-muted-foreground">
                        Menghapus…
                      </span>
                    ) : (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => onEdit(p)}
                        >
                          <PencilIcon className="h-3.5 w-3.5" />
                          Ubah
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => onCopyLink(p)}
                          aria-label={`Salin tautan produk ${p.name}`}
                          title={
                            copiedId === p.id
                              ? "Tautan disalin"
                              : "Salin tautan"
                          }
                          className="px-2"
                        >
                          {copiedId === p.id ? (
                            <CheckIcon className="h-3.5 w-3.5 text-green-600" />
                          ) : (
                            <ShareIcon className="h-3.5 w-3.5" />
                          )}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => onDelete(p)}
                          disabled={deletingId === p.id}
                          className="text-destructive hover:text-destructive"
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                          Hapus
                        </Button>
                      </>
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
                    <Skeleton className="h-11 w-11 shrink-0 rounded-lg" />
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
