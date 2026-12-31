"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { BookingItem, Item } from "@/lib/types";
import {
  Card,
  RentalStatusBadge,
  formatDateTime,
  formatRupiah,
} from "./ui";
import { supabase } from "@/lib/supabase";
import ConfirmModal from "./ConfirmModal";
import BookingItemPicker, {
  type BookingItemBatchRow,
  type BookingItemBulkProgress,
} from "./BookingItemPicker";
import { PackageIcon, PencilIcon, PlusIcon, TrashIcon } from "./icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Impact = { blocked: boolean; lines: { text: string; danger: boolean }[] };

export type BookingItemVariant = {
  color: string | null;
  size: string | null;
  // What one unit costs the business — margin fallback when the
  // booking item has no frozen unit_cost (older rows).
  cost_price: number | null;
  items: {
    name: string;
    type: string;
    quantity_owned: number;
    base_unit: string;
  } | null;
};

export type BookingItemRow = BookingItem & {
  item_variants: BookingItemVariant | null;
};

export type BookingCatalogVariant = {
  id: string;
  color: string | null;
  size: string | null;
  image_url?: string | null;
  current_price: number;
  /** Internal cost per unit, used as the invoice line's cost snapshot. */
  cost_price: number | null;
};

export type BookingCatalogItem = Item & {
  item_variants: BookingCatalogVariant[];
};

function variantTitle(
  itemName: string | undefined,
  color: string | null | undefined,
  size: string | null | undefined,
) {
  const details = [color, size].filter(Boolean).join(", ");
  return details ? `${itemName} (${details})` : (itemName ?? "Varian");
}

// ---------- Add-item form ----------

function AddBookingItemForm({
  bookingId,
  catalog,
  includedVariantIds,
  existingVariantIds,
  onAddAll,
  bulkProgress,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  bookingId: string;
  catalog: BookingCatalogItem[];
  /** Variants that are part of the booking's product package — they default to Rp 0. */
  includedVariantIds: Set<string>;
  existingVariantIds: Set<string>;
  onAddAll: (rows: BookingItemBatchRow[]) => void;
  bulkProgress: BookingItemBulkProgress | null;
  busy: boolean;
  error: string | null;
  onSubmit: (payload: {
    booking_id: string;
    item_variant_id: string;
    quantity: number;
    unit_price?: number;
  }) => void;
  onCancel: () => void;
}) {
  const [variantId, setVariantId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [price, setPrice] = useState("");
  const variantById = new Map(
    catalog.flatMap((item) =>
      item.item_variants.map((v) => [
        v.id,
        { item, variant: v },
      ]),
    ),
  );

  const baseUnit = variantById.get(variantId)?.item.base_unit ?? "unit";

  function selectVariant(id: string) {
    setVariantId(id);
    const found = variantById.get(id);
    // Included-in-package variants default to Rp 0 — their cost is
    // already inside the package price. Everything else defaults to
    // the variant's current price. Both stay editable.
    setPrice(
      found
        ? includedVariantIds.has(id)
          ? "0"
          : String(found.variant.current_price)
        : "",
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onCancel();
      }}
    >
      <DialogContent className="max-w-[calc(100%-2rem)] gap-0 p-0 sm:max-w-lg">
        <DialogHeader className="border-b border-border px-5 pb-4 pr-12 pt-5">
          <DialogTitle>Tambah Item</DialogTitle>
          <DialogDescription>
            Pilih item dari inventori atau produk, lalu atur jumlah dan harga
            satuannya.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!variantId) return;
            onSubmit({
              booking_id: bookingId,
              item_variant_id: variantId,
              quantity: Number(quantity),
              ...(price !== "" ? { unit_price: Number(price) } : {}),
            });
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <Field>
              <FieldLabel>Item</FieldLabel>
              <BookingItemPicker
                catalog={catalog}
                includedVariantIds={includedVariantIds}
                existingVariantIds={existingVariantIds}
                variantId={variantId}
                onSelect={selectVariant}
                onAddAll={onAddAll}
                bulkProgress={bulkProgress}
                busy={busy}
              />
            </Field>

            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="jumlah">Jumlah ({baseUnit})</FieldLabel>
                <Input
                  type="number"
                  required
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  id="jumlah"
                  className="tabular-nums"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="harga-satuan-rp">
                  Harga Satuan (Rp)
                </FieldLabel>
                <MoneyInput
                  min={0}
                  value={price}
                  onValueChange={setPrice}
                  id="harga-satuan-rp"
                />
                {includedVariantIds.has(variantId) && (
                  <p className="text-xs text-muted-foreground">
                    Termasuk paket — default gratis, bisa diubah.
                  </p>
                )}
              </Field>
            </FieldGroup>

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {error}
              </p>
            )}
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-border bg-muted/50 px-5 py-3 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
              disabled={busy}
              className="sm:min-w-[88px]"
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={busy || !variantId}
              className="sm:min-w-[130px]"
            >
              {busy ? "Menyimpan…" : "Tambah Item"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Edit-item form ----------

function EditBookingItemForm({
  row,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  row: BookingItemRow;
  busy: boolean;
  error: string | null;
  onSubmit: (payload: { quantity: number; unit_price: number }) => void;
  onCancel: () => void;
}) {
  const [quantity, setQuantity] = useState(String(row.quantity));
  const [price, setPrice] = useState(String(row.unit_price));
  const baseUnit = row.item_variants?.items?.base_unit ?? "unit";
  const name = variantTitle(
    row.item_variants?.items?.name,
    row.item_variants?.color,
    row.item_variants?.size,
  );

  return (
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !busy) onCancel();
      }}
    >
      <DialogContent className="max-w-[calc(100%-2rem)] gap-0 p-0 sm:max-w-lg">
        <DialogHeader className="border-b border-border px-5 pb-4 pr-12 pt-5">
          <DialogTitle>Ubah Item</DialogTitle>
          <DialogDescription>
            Ubah jumlah atau harga satuan untuk {name}.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit({
              quantity: Number(quantity),
              unit_price: Number(price),
            });
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="edit-jumlah">
                  Jumlah ({baseUnit})
                </FieldLabel>
                <Input
                  type="number"
                  required
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  id="edit-jumlah"
                  className="tabular-nums"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="edit-harga-satuan-rp">
                  Harga Satuan (Rp)
                </FieldLabel>
                <MoneyInput
                  min={0}
                  value={price}
                  onValueChange={setPrice}
                  id="edit-harga-satuan-rp"
                />
              </Field>
            </FieldGroup>

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {error}
              </p>
            )}
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-border bg-muted/50 px-5 py-3 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={onCancel}
              disabled={busy}
              className="sm:min-w-[88px]"
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={busy || Number(quantity) <= 0}
              className="sm:min-w-[130px]"
            >
              {busy ? "Menyimpan…" : "Simpan Perubahan"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Main panel ----------

type Props = {
  bookingId: string;
  items: BookingItemRow[];
  catalog: BookingCatalogItem[];
  /** Confirmed same-date demand per variant (excluding this booking). */
  demand: Record<string, number>;
  /** Variants of this booking's product recipe flagged is_included. */
  includedVariantIds: Set<string>;
};

export default function BookingItemsPanel({
  bookingId,
  items,
  catalog,
  demand,
  includedVariantIds,
}: Props) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [editingRow, setEditingRow] = useState<BookingItemRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [bulkProgress, setBulkProgress] =
    useState<BookingItemBulkProgress | null>(null);
  const [confirmRow, setConfirmRow] = useState<BookingItemRow | null>(null);
  const [impact, setImpact] = useState<Impact | null>(null);

  const catalogById = new Map(
    catalog.flatMap((item) =>
      item.item_variants.map((v) => [
        v.id,
        {
          name: item.name,
          type: item.type,
          base_unit: item.base_unit,
          variant: v,
        },
      ]),
    ),
  );

  function openCreate() {
    setFormError(null);
    setEditingRow(null);
    setCreating(true);
  }

  function openEdit(row: BookingItemRow) {
    setEditError(null);
    setCreating(false);
    setEditingRow(row);
  }

  async function handleAdd(payload: Record<string, unknown>) {
    setBusy(true);
    setFormError(null);

    const res = await fetch("/api/admin/booking-items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setBusy(false);

    if (!res.ok) {
      const body = await res.json();
      setFormError(body.error ?? "Gagal menambah item");
      return;
    }

    setCreating(false);
    router.refresh();
  }

  async function handleEdit(payload: { quantity: number; unit_price: number }) {
    if (!editingRow) return;

    setBusy(true);
    setEditError(null);

    const res = await fetch("/api/admin/booking-items", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: editingRow.id, ...payload }),
    });
    setBusy(false);

    if (!res.ok) {
      const body = await res.json();
      setEditError(body.error ?? "Gagal menyimpan perubahan");
      return;
    }

    setEditingRow(null);
    router.refresh();
  }

  async function handleAddAll(rows: BookingItemBatchRow[]) {
    if (rows.length === 0) return;

    setBusy(true);
    setFormError(null);
    setRowError(null);

    let added = 0;
    const failures: string[] = [];
    const labels = new Map(
      catalog.flatMap((item) =>
        item.item_variants.map((variant) => [
          variant.id,
          variantTitle(item.name, variant.color, variant.size),
        ]),
      ),
    );

    // Sequential on purpose: each POST also does the stock guard and the
    // checklist catch-up in the same order the single-add path uses.
    for (const [index, row] of rows.entries()) {
      const label = labels.get(row.item_variant_id) ?? "Item";
      setBulkProgress({ done: index, total: rows.length, current: label });
      try {
        const res = await fetch("/api/admin/booking-items", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            booking_id: bookingId,
            item_variant_id: row.item_variant_id,
            quantity: row.quantity,
          }),
        });

        if (!res.ok) {
          const body = (await res.json().catch(() => null)) as {
            error?: string;
          } | null;
          failures.push(body?.error ?? "Gagal menambah item");
          continue;
        }
        added += 1;
        setBulkProgress({
          done: index + 1,
          total: rows.length,
          current: label,
        });
      } catch {
        failures.push("Koneksi ke server terputus.");
      }
    }

    setBulkProgress(null);
    setBusy(false);

    if (added > 0) {
      setCreating(false);
      router.refresh();
    }

    if (failures.length > 0) {
      const summary = `${failures.length} item gagal ditambahkan${
        added > 0 ? ` (${added} berhasil)` : ""
      }. ${failures[0]}`;
      if (added > 0) setRowError(summary);
      else setFormError(summary);
    }
  }

  // checklist_items.booking_item_id cascades on booking_items delete.
  async function computeImpact(row: BookingItemRow): Promise<Impact> {
    const { count } = await supabase
      .from("checklist_items")
      .select("id", { count: "exact", head: true })
      .eq("booking_item_id", row.id);

    const n = count ?? 0;
    return {
      blocked: false,
      lines:
        n > 0
          ? [{ text: `${n} baris checklist terkait akan ikut terhapus.`, danger: false }]
          : [{ text: "Tidak ada baris checklist terkait.", danger: false }],
    };
  }

  async function handleDeleteClick(row: BookingItemRow) {
    setConfirmRow(row);
    setImpact(null);
    setImpact(await computeImpact(row));
  }

  async function performDelete() {
    if (!confirmRow) return;

    setBusy(true);
    setRowError(null);

    const res = await fetch(`/api/admin/booking-items?id=${confirmRow.id}`, {
      method: "DELETE",
    });

    if (!res.ok) {
      const body = await res.json();
      setConfirmRow(null);
      setImpact(null);
      setBusy(false);
      setRowError(body.error ?? "Gagal menghapus item");
      return;
    }

    setConfirmRow(null);
    setImpact(null);
    setBusy(false);
    router.refresh();
  }

  const rowName = (row: BookingItemRow) => {
    const meta = catalogById.get(row.item_variant_id);
    return variantTitle(
      row.item_variants?.items?.name ?? meta?.name,
      row.item_variants?.color ?? meta?.variant.color ?? null,
      row.item_variants?.size ?? meta?.variant.size ?? null,
    );
  };

  return (
    <Card>
      <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-foreground">
              Item Booking
            </p>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
              {items.length} item
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Item dan bahan untuk booking ini. Harga satuan di luar paket
            dihitung ke total tagihan.
          </p>
        </div>
        <Button type="button" size="sm" onClick={openCreate}>
          <PlusIcon className="h-4 w-4" />
          Tambah Item
        </Button>
      </div>

      {rowError && (
        <p
          role="alert"
          className="mx-4 mt-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {rowError}
        </p>
      )}

      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
          <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <PackageIcon className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-medium text-foreground">
              Belum ada item dalam booking
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Tambahkan item manual untuk booking custom.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={openCreate}>
            <PlusIcon className="h-4 w-4" />
            Tambah Item Pertama
          </Button>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((row) => {
            const v = row.item_variants;
            const meta = catalogById.get(row.item_variant_id);
            const isRentable = v?.items?.type === "rentable";
            const owned = v?.items?.quantity_owned ?? 0;
            const otherDemand = demand[row.item_variant_id] ?? 0;
            const available = owned - otherDemand;
            const overDemanded = isRentable && row.quantity > available;
            const baseUnit = v?.items?.base_unit ?? meta?.base_unit ?? "unit";
            const name = rowName(row);

            return (
              <li key={row.id} className="space-y-2 px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 flex-1 break-words font-medium text-foreground">
                    {name}
                  </p>
                  {isRentable && row.rental_status && (
                    <div className="shrink-0">
                      <RentalStatusBadge status={row.rental_status} />
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-muted-foreground">
                      Harga: {formatRupiah(row.unit_price)} / {baseUnit}
                      {isRentable ? " · Sewa" : " · Habis Pakai"}
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-foreground">
                      Subtotal: {formatRupiah(row.quantity * row.unit_price)}
                    </p>
                    {isRentable &&
                      (row.checked_out_at || row.returned_at) && (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {row.checked_out_at &&
                            `Keluar: ${formatDateTime(row.checked_out_at)} · `}
                          {row.returned_at &&
                            `Kembali: ${formatDateTime(row.returned_at)}`}
                        </p>
                      )}
                  </div>
                  <div className="flex items-center justify-between gap-2 sm:justify-start">
                    <span className="whitespace-nowrap rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm tabular-nums text-foreground">
                      {row.quantity} {baseUnit}
                    </span>
                    <div className="flex items-center gap-1 sm:gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => openEdit(row)}
                        disabled={busy}
                        title="Ubah item"
                        aria-label={`Ubah ${name}`}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        <PencilIcon className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Hapus ${name}`}
                        title="Hapus item"
                        onClick={() => handleDeleteClick(row)}
                        disabled={busy}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>

                {overDemanded && (
                  <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700">
                    Melebihi ketersediaan: butuh {row.quantity}, tersedia{" "}
                    {available} di tanggal ini ({owned} dimiliki,{" "}
                    {otherDemand} dipakai booking lain). Tidak diblokir —
                    tinjau stok atau sewa tambahan.
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {creating && (
        <AddBookingItemForm
          bookingId={bookingId}
          catalog={catalog}
          includedVariantIds={includedVariantIds}
          existingVariantIds={
            new Set(items.map((item) => item.item_variant_id))
          }
          onAddAll={handleAddAll}
          bulkProgress={bulkProgress}
          busy={busy}
          error={formError}
          onSubmit={handleAdd}
          onCancel={() => setCreating(false)}
        />
      )}

      {editingRow && (
        <EditBookingItemForm
          key={editingRow.id}
          row={editingRow}
          busy={busy}
          error={editError}
          onSubmit={handleEdit}
          onCancel={() => setEditingRow(null)}
        />
      )}

      <ConfirmModal
        open={confirmRow !== null}
        title={
          confirmRow
            ? `Hapus "${rowName(confirmRow)}" dari booking ini?`
            : ""
        }
        description="Tindakan ini tidak dapat dibatalkan."
        busy={busy}
        onConfirm={performDelete}
        onClose={() => {
          setConfirmRow(null);
          setImpact(null);
        }}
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
    </Card>
  );
}
