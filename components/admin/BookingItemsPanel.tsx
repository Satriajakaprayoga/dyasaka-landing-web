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
import { PlusIcon, TrashIcon } from "./icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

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
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  bookingId: string;
  catalog: BookingCatalogItem[];
  /** Variants that are part of the booking's product package — they default to Rp 0. */
  includedVariantIds: Set<string>;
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

  const baseUnit =
    variantById.get(variantId)?.item.base_unit ?? "unit";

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

  const groups = new Map<string, { id: string; label: string }[]>();
  for (const item of catalog) {
    for (const v of item.item_variants) {
      const list = groups.get(item.item_category) ?? [];
      list.push({
        id: v.id,
        label: `${variantTitle(item.name, v.color, v.size)} — ${formatRupiah(v.current_price)}`,
      });
      groups.set(item.item_category, list);
    }
  }

  return (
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
      className="space-y-4 rounded-lg border border-border bg-muted/40 p-4"
    >
      <FieldGroup className="grid gap-4 sm:grid-cols-[1fr_100px_140px]">
        <Field>
          <FieldLabel htmlFor="varian">Varian</FieldLabel>
          <select
            value={variantId}
            onChange={(e) => selectVariant(e.target.value)}
            className={selectClass}
            id="varian"
          >
            <option value="">Pilih varian…</option>
            {[...groups.entries()].map(([category, variants]) => (
              <optgroup key={category} label={category}>
                {variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>
        <Field>
          <FieldLabel htmlFor="jumlah">Jumlah ({baseUnit})</FieldLabel>
          <Input
            type="number"
            required
            min={1}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            id="jumlah"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="harga-satuan-rp">Harga Satuan (Rp)</FieldLabel>
          <Input
            type="number"
            min={0}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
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
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Batal
        </Button>
        <Button type="submit" disabled={busy || !variantId}>
          {busy ? "Menyimpan…" : "Tambah Item"}
        </Button>
      </div>
    </form>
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
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  // Per-row editable drafts (qty/price), persisted on blur when changed.
  const [drafts, setDrafts] = useState<
    Record<string, { quantity?: string; unit_price?: string }>
  >({});
  const [confirmRow, setConfirmRow] = useState<BookingItemRow | null>(null);
  const [impact, setImpact] = useState<Impact | null>(null);

  const catalogById = new Map(
    catalog.flatMap((item) =>
      item.item_variants.map((v) => [
        v.id,
        { item, variant: v },
      ]),
    ),
  );

  function setDraft(id: string, key: "quantity" | "unit_price", value: string) {
    setDrafts((d) => ({
      ...d,
      [id]: { ...d[id], [key]: value },
    }));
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

  async function handleBlurCommit(
    row: BookingItemRow,
    key: "quantity" | "unit_price",
  ) {
    const raw = drafts[row.id]?.[key];
    if (raw === undefined) return;

    setDrafts((d) => {
      const next = { ...d };
      const entry = { ...next[row.id] };
      delete entry[key];
      if (Object.keys(entry).length === 0) delete next[row.id];
      next[row.id] = entry;
      return next;
    });

    const value = Number(raw);
    if (key === "quantity") {
      if (!Number.isInteger(value) || value <= 0 || value === row.quantity)
        return;
    } else {
      if (Number.isNaN(value) || value < 0 || value === row.unit_price) return;
    }

    setBusy(true);
    setRowError(null);

    const res = await fetch("/api/admin/booking-items", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: row.id, [key]: value }),
    });
    setBusy(false);

    if (!res.ok) {
      const body = await res.json();
      setRowError(body.error ?? "Gagal menyimpan perubahan");
      return;
    }

    router.refresh();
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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Item Booking</h2>
        {!creating && (
          <Button type="button" onClick={() => setCreating(true)}>
            <PlusIcon className="h-4 w-4" />
            Tambah Item
          </Button>
        )}
      </div>

      {creating && (
        <Card className="p-4">
          <AddBookingItemForm
            bookingId={bookingId}
            catalog={catalog}
            includedVariantIds={includedVariantIds}
            busy={busy}
            error={formError}
            onSubmit={handleAdd}
            onCancel={() => setCreating(false)}
          />
        </Card>
      )}

      {rowError && (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {rowError}
        </p>
      )}

      {items.length === 0 && !creating ? (
        <Card>
          <div className="py-10 text-center text-sm text-muted-foreground">
            Belum ada item. Tambahkan item manual untuk booking custom.
          </div>
        </Card>
      ) : (
        items.length > 0 && (
          <Card className="divide-y divide-border">
            {items.map((row) => {
              const v = row.item_variants;
              const isRentable = v?.items?.type === "rentable";
              const owned = v?.items?.quantity_owned ?? 0;
              const otherDemand = demand[row.item_variant_id] ?? 0;
              const available = owned - otherDemand;
              const overDemanded = isRentable && row.quantity > available;
              const qtyDraft = drafts[row.id]?.quantity;
              const priceDraft = drafts[row.id]?.unit_price;

              return (
                <div key={row.id} className="space-y-2 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium text-foreground">
                          {variantTitle(v?.items?.name, v?.color, v?.size)}
                        </p>
                        {isRentable && row.rental_status && (
                          <RentalStatusBadge status={row.rental_status} />
                        )}
                      </div>
                      {isRentable && (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {row.checked_out_at &&
                            `Keluar: ${formatDateTime(row.checked_out_at)} · `}
                          {row.returned_at &&
                            `Kembali: ${formatDateTime(row.returned_at)}`}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right text-sm tabular-nums">
                        <p className="font-semibold text-foreground">
                          {formatRupiah(row.quantity * row.unit_price)}
                        </p>
                        <p className="text-xs text-muted-foreground">subtotal</p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Hapus item"
                        onClick={() => handleDeleteClick(row)}
                        disabled={busy}
                        className="text-destructive hover:text-destructive"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                    <label className="flex items-center gap-2">
                      Jumlah ({v?.items?.base_unit ?? "unit"})
                      <input
                        type="number"
                        min={1}
                        value={qtyDraft ?? String(row.quantity)}
                        onChange={(e) =>
                          setDraft(row.id, "quantity", e.target.value)
                        }
                        onBlur={() => handleBlurCommit(row, "quantity")}
                        className="h-8 w-20 rounded-md border border-input bg-background px-2 text-sm tabular-nums text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                      />
                    </label>
                    <label className="flex items-center gap-2">
                      Harga
                      <input
                        type="number"
                        min={0}
                        value={priceDraft ?? String(row.unit_price)}
                        onChange={(e) =>
                          setDraft(row.id, "unit_price", e.target.value)
                        }
                        onBlur={() => handleBlurCommit(row, "unit_price")}
                        className="h-8 w-28 rounded-md border border-input bg-background px-2 text-sm tabular-nums text-foreground shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                      />
                    </label>
                  </div>

                  {overDemanded && (
                    <p className="rounded-lg bg-amber-500/100/10 px-3 py-2 text-xs text-amber-700">
                      Melebihi ketersediaan: butuh {row.quantity}, tersedia{" "}
                      {available} di tanggal ini ({owned} dimiliki,{" "}
                      {otherDemand} dipakai booking lain). Tidak diblokir —
                      tinjau stok atau sewa tambahan.
                    </p>
                  )}
                </div>
              );
            })}
          </Card>
        )
      )}

      <ConfirmModal
        open={confirmRow !== null}
        title={
          confirmRow
            ? `Hapus "${variantTitle(
                confirmRow.item_variants?.items?.name,
                confirmRow.item_variants?.color,
                confirmRow.item_variants?.size,
              )}" dari booking ini?`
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
                line.danger ? "font-medium text-destructive" : "text-muted-foreground"
              }
            >
              {line.text}
            </p>
          ))
        )}
      </ConfirmModal>
    </div>
  );
}
