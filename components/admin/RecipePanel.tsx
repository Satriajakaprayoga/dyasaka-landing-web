"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Item, ProductCostSource } from "@/lib/types";
import { Card, formatRupiah } from "./ui";
import ConfirmModal from "./ConfirmModal";
import { PlusIcon, TrashIcon } from "./icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";

export type RecipeVariant = {
  color: string | null;
  size: string | null;
  current_price: number;
  items: { name: string; base_unit: string } | null;
};

export type RecipeRow = {
  id: string;
  item_variant_id: string;
  /** Optional parent row; sub-items are shown indented. */
  parent_id: string | null;
  quantity: number;
  is_included: boolean;
  is_show_public: boolean;
  item_variants: RecipeVariant | null;
};

export type RecipeCatalogVariant = {
  id: string;
  color: string | null;
  size: string | null;
  current_price: number;
};

export type RecipeCatalogItem = Item & {
  item_variants: RecipeCatalogVariant[];
};

function variantLabel(
  itemName: string | undefined,
  color: string | null | undefined,
  size: string | null | undefined,
) {
  const details = [color, size].filter(Boolean).join(", ");
  return details ? `${itemName} (${details})` : (itemName ?? "Varian");
}

// ---------- Add-to-package form ----------

function AddRecipeForm({
  catalog,
  parentOptions,
  initialParentId,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  catalog: RecipeCatalogItem[];
  parentOptions: { id: string; label: string }[];
  initialParentId: string | null;
  busy: boolean;
  error: string | null;
  onSubmit: (payload: {
    item_variant_id: string;
    quantity: number;
    is_included: boolean;
    is_show_public: boolean;
    parent_id: string | null;
  }) => void;
  onCancel: () => void;
}) {
  const [variantId, setVariantId] = useState("");
  const [parentId, setParentId] = useState(initialParentId ?? "");
  const [quantity, setQuantity] = useState("1");
  const [isIncluded, setIsIncluded] = useState(true);
  const [isShowPublic, setIsShowPublic] = useState(true);

  // Quantities are always base units (recipe rows, bookings, stock).
  const selectedBaseUnit =
    catalog
      .flatMap((item) => item.item_variants.map((v) => ({ item, v })))
      .find(({ v }) => v.id === variantId)?.item.base_unit ?? "unit";

  // Group variants by item_category for the optgroup picker.
  const groups = new Map<string, { id: string; label: string }[]>();
  for (const item of catalog) {
    for (const v of item.item_variants) {
      const list = groups.get(item.item_category) ?? [];
      list.push({
        id: v.id,
        label: `${variantLabel(item.name, v.color, v.size)} — ${formatRupiah(v.current_price)}`,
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
          item_variant_id: variantId,
          quantity: Number(quantity),
          is_included: isIncluded,
          is_show_public: isShowPublic,
          parent_id: parentId || null,
        });
      }}
      className="space-y-4 rounded-lg border border-border bg-muted/40 p-4"
    >
      <FieldGroup className="grid gap-4 sm:grid-cols-[1fr_120px]">
        <Field>
          <FieldLabel htmlFor="varian">Varian</FieldLabel>
          <select
            value={variantId}
            onChange={(e) => setVariantId(e.target.value)}
            className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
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
          <p className="mt-1 text-xs text-muted-foreground">
            Varian yang sama ditambahkan dua kali akan memperbarui jumlah.
          </p>
        </Field>
        <Field>
          <FieldLabel htmlFor="jumlah">Jumlah ({selectedBaseUnit})</FieldLabel>
          <Input
            type="number"
            required
            min={1}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            id="jumlah"
          />
        </Field>
      </FieldGroup>

      {parentOptions.length > 0 && (
        <Field>
          <FieldLabel htmlFor="parent-item">Induk (opsional)</FieldLabel>
          <select
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
            className="h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            id="parent-item"
          >
            <option value="">Item utama (tanpa induk)</option>
            {parentOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted-foreground">
            Pilih induk untuk menjadikan item ini sub-item.
          </p>
        </Field>
      )}

      <FieldGroup className="flex flex-wrap gap-6">
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            checked={isIncluded}
            onChange={(e) => setIsIncluded(e.target.checked)}
            className="size-4 rounded-sm border-input"
          />
          Termasuk dalam paket
          <span className="text-xs text-muted-foreground">
            (harga booking otomatis Rp 0)
          </span>
        </label>
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            checked={isShowPublic}
            onChange={(e) => setIsShowPublic(e.target.checked)}
            className="size-4 rounded-sm border-input"
          />
          Tampil di halaman produk
        </label>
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
          {busy ? "Menyimpan…" : "Tambah ke Paket"}
        </Button>
      </div>
    </form>
  );
}

/** Display order for saved rows: each top-level row followed by its
 *  sub-items. An orphan child (parent deleted elsewhere) stays visible
 *  as a top-level row. */
function orderRecipeRows(
  rows: RecipeRow[],
): { row: RecipeRow; depth: number }[] {
  const roots = rows.filter(
    (row) =>
      row.parent_id === null || !rows.some((p) => p.id === row.parent_id),
  );
  const ordered: { row: RecipeRow; depth: number }[] = [];
  for (const root of roots) {
    ordered.push({ row: root, depth: 0 });
    for (const child of rows.filter((row) => row.parent_id === root.id)) {
      ordered.push({ row: child, depth: 1 });
    }
  }
  return ordered;
}

// ---------- Main panel ----------

type Props = {
  productId: string;
  productItems: RecipeRow[];
  catalog: RecipeCatalogItem[];
  /** Open the add-item form immediately (used after creating a product). */
  defaultOpen?: boolean;
  /** Header copy only: a vendor recipe is not costed in margin. */
  costSource?: ProductCostSource;
};

export default function RecipePanel({
  productId,
  productItems,
  catalog,
  defaultOpen = false,
  costSource,
}: Props) {
  const router = useRouter();
  const [creating, setCreating] = useState(Boolean(defaultOpen));
  // Which row the add form should nest under; null = a top-level item.
  const [addingParentId, setAddingParentId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  // Local editable quantity per row; persisted on blur when changed.
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [confirmRow, setConfirmRow] = useState<RecipeRow | null>(null);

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

  async function handleAdd(payload: {
    item_variant_id: string;
    quantity: number;
    is_included: boolean;
    is_show_public: boolean;
    parent_id: string | null;
  }) {
    setBusy(true);
    setFormError(null);

    const res = await fetch("/api/admin/product-items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ product_id: productId, ...payload }),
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

  async function handleQuantityCommit(row: RecipeRow) {
    const current = qtyDrafts[row.id];
    if (current === undefined) return;

    const qty = Number(current);
    setQtyDrafts((d) => {
      const next = { ...d };
      delete next[row.id];
      return next;
    });

    if (!Number.isInteger(qty) || qty <= 0 || qty === row.quantity) return;

    setBusy(true);
    setRowError(null);

    const res = await fetch("/api/admin/product-items", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: row.id, quantity: qty }),
    });
    setBusy(false);

    if (!res.ok) {
      const body = await res.json();
      setRowError(body.error ?? "Gagal menyimpan jumlah");
      return;
    }

    router.refresh();
  }

  // product_items has no children — plain confirm, no impact query.
  function handleDeleteClick(row: RecipeRow) {
    setConfirmRow(row);
  }

  async function handleToggle(
    row: RecipeRow,
    key: "is_included" | "is_show_public",
  ) {
    setBusy(true);
    setRowError(null);

    const res = await fetch("/api/admin/product-items", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: row.id, [key]: !row[key] }),
    });
    setBusy(false);

    if (!res.ok) {
      const body = await res.json();
      setRowError(body.error ?? "Gagal menyimpan");
      return;
    }

    router.refresh();
  }

  async function performDelete() {
    if (!confirmRow) return;

    setBusy(true);
    setRowError(null);

    const res = await fetch(`/api/admin/product-items?id=${confirmRow.id}`, {
      method: "DELETE",
    });

    if (!res.ok) {
      const body = await res.json();
      setConfirmRow(null);
      setBusy(false);
      setRowError(body.error ?? "Gagal menghapus item");
      return;
    }

    setConfirmRow(null);
    setBusy(false);
    router.refresh();
  }

  const rowLabel = (row: RecipeRow) => {
    const meta = catalogById.get(row.item_variant_id);
    return variantLabel(
      row.item_variants?.items?.name ?? meta?.name,
      row.item_variants?.color ?? meta?.variant.color ?? null,
      row.item_variants?.size ?? meta?.variant.size ?? null,
    );
  };

  // Only top-level rows can be parents: nesting is one level deep.
  const parentOptions = productItems
    .filter((row) => !row.parent_id)
    .map((row) => ({ id: row.id, label: rowLabel(row) }));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Isi Paket</h2>
          <p className="text-sm text-muted-foreground">
            {costSource === "vendor"
              ? "Isi paket untuk tampilan & checklist. Biaya bahan tidak dihitung di margin karena produk ini bersumber dari vendor."
              : "Item yang termasuk dalam paket ini (tampil di halaman publik dan menjadi isi otomatis setiap booking)."}
          </p>
        </div>
        {!creating && (
          <Button
            type="button"
            onClick={() => {
              setAddingParentId(null);
              setCreating(true);
            }}
          >
            <PlusIcon className="h-4 w-4" />
            Tambah Item
          </Button>
        )}
      </div>

      {creating && (
        <Card className="p-4">
          <AddRecipeForm
            key={addingParentId ?? "root"}
            catalog={catalog}
            parentOptions={parentOptions}
            initialParentId={addingParentId}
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

      {productItems.length === 0 && !creating ? (
        <Card>
          <div className="py-10 text-center text-sm text-muted-foreground">
            Belum ada item dalam paket.
          </div>
        </Card>
      ) : (
        productItems.length > 0 && (
          <Card className="divide-y divide-border">
            {orderRecipeRows(productItems).map(({ row, depth }) => {
              const meta = catalogById.get(row.item_variant_id);
              const name = rowLabel(row);
              const price =
                row.item_variants?.current_price ?? meta?.variant.current_price ?? 0;
              const isRentable = meta?.type === "rentable";
              const draft = qtyDrafts[row.id];

              return (
                <div
                  key={row.id}
                  className={
                    depth > 0
                      ? "flex flex-wrap items-center justify-between gap-3 border-l-2 border-pink-200 bg-muted/20 p-4 pl-6"
                      : "flex flex-wrap items-center justify-between gap-3 p-4"
                  }
                >
                  <div className="min-w-0">
                    {depth > 0 && (
                      <span className="mb-1 inline-block rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                        Sub-item
                      </span>
                    )}
                    <p className="truncate font-medium text-foreground">{name}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Harga ref: {formatRupiah(price)}
                      {isRentable ? " · Sewa" : " · Habis Pakai"}
                    </p>
                    <div className="mt-1.5 flex gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleToggle(row, "is_included")}
                        title="Termasuk dalam paket — harga booking otomatis Rp 0"
                        className={
                          "rounded-full px-2 py-0.5 text-[11px] font-medium transition disabled:opacity-50 " +
                          (row.is_included
                            ? "bg-green-100 text-emerald-700 hover:bg-green-200"
                            : "bg-muted text-muted-foreground hover:bg-muted")
                        }
                      >
                        {row.is_included ? "Termasuk" : "Add-on"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleToggle(row, "is_show_public")}
                        title="Tampil di halaman produk publik"
                        className={
                          "rounded-full px-2 py-0.5 text-[11px] font-medium transition disabled:opacity-50 " +
                          (row.is_show_public
                            ? "bg-blue-100 text-blue-700 hover:bg-blue-200"
                            : "bg-muted text-muted-foreground hover:bg-muted")
                        }
                      >
                        {row.is_show_public ? "Tampil" : "Sembunyi"}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-2 text-sm text-muted-foreground">
                      Jumlah ({meta?.base_unit ?? row.item_variants?.items?.base_unit ?? "unit"})
                      <input
                        type="number"
                        min={1}
                        value={draft ?? String(row.quantity)}
                        onChange={(e) =>
                          setQtyDrafts((d) => ({
                            ...d,
                            [row.id]: e.target.value,
                          }))
                        }
                        onBlur={() => handleQuantityCommit(row)}
                        className="w-20 rounded-lg border border-input px-2 py-1.5 text-sm tabular-nums text-foreground focus:outline-hidden focus:ring-2 focus-visible:ring-ring"
                      />
                    </label>
                    {depth === 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          setAddingParentId(row.id);
                          setCreating(true);
                        }}
                        title="Tambah sub-item di bawah item ini"
                      >
                        <PlusIcon className="h-3.5 w-3.5" />
                        Sub-item
                      </Button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteClick(row)}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </Card>
        )
      )}

      <ConfirmModal
        open={confirmRow !== null}
        title={
          confirmRow ? `Hapus "${rowLabel(confirmRow)}" dari paket?` : ""
        }
        description={
          confirmRow &&
          productItems.some((row) => row.parent_id === confirmRow.id)
            ? "Baris resep beserta sub-item-nya dihapus dari paket ini. Booking yang sudah ada tidak berubah."
            : "Baris resep dihapus dari paket ini. Booking yang sudah ada tidak berubah."
        }
        busy={busy}
        onConfirm={performDelete}
        onClose={() => setConfirmRow(null)}
      />
    </div>
  );
}
