"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Item, ProductCostSource } from "@/lib/types";
import { Card, formatRupiah } from "./ui";
import ConfirmModal from "./ConfirmModal";
import { PencilIcon, PlusIcon, TrashIcon } from "./icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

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

type RecipePayload = {
  item_variant_id: string;
  quantity: number;
  is_included: boolean;
  is_show_public: boolean;
  parent_id: string | null;
};

function variantLabel(
  itemName: string | undefined,
  color: string | null | undefined,
  size: string | null | undefined,
) {
  const details = [color, size].filter(Boolean).join(", ");
  return details ? `${itemName} (${details})` : (itemName ?? "Varian");
}

// ---------- Add/edit form ----------

function RecipeForm({
  catalog,
  parentOptions,
  initialParentId,
  fixedParentId,
  initial,
  title,
  submitLabel,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  catalog: RecipeCatalogItem[];
  parentOptions: { id: string; label: string }[];
  initialParentId: string | null;
  /** When set (a sub-item composer), the parent is fixed and hidden. */
  fixedParentId?: string | null;
  initial?: RecipePayload | null;
  title?: string;
  submitLabel: string;
  busy: boolean;
  error: string | null;
  onSubmit: (payload: RecipePayload) => void;
  onCancel: () => void;
}) {
  const [variantId, setVariantId] = useState(initial?.item_variant_id ?? "");
  const [parentId, setParentId] = useState(
    initial?.parent_id ?? initialParentId ?? "",
  );
  const [quantity, setQuantity] = useState(
    initial ? String(initial.quantity) : "1",
  );
  const [isIncluded, setIsIncluded] = useState(
    initial?.is_included ?? true,
  );
  const [isShowPublic, setIsShowPublic] = useState(
    initial?.is_show_public ?? true,
  );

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

  const parentIsFixed = fixedParentId !== undefined;
  const effectiveParentId = parentIsFixed
    ? fixedParentId || null
    : parentId || null;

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
          parent_id: effectiveParentId,
        });
      }}
      className="space-y-3 rounded-lg border border-border bg-muted/40 p-3 sm:p-4"
    >
      {title && (
        <p className="text-sm font-medium text-foreground">{title}</p>
      )}
      <FieldGroup className="grid gap-3 sm:grid-cols-[1fr_120px]">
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

      {!parentIsFixed && parentOptions.length > 0 && (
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

      <FieldGroup className="flex flex-wrap gap-4">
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
          {busy ? "Menyimpan…" : submitLabel}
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
  // One modal at a time: add a top-level item, add a sub-item under a
  // parent, or edit an existing row. Keeping the form in a dialog means a
  // long package never pushes the row list down or forces scrolling.
  type Composer =
    | { mode: "create"; parentId: string | null }
    | { mode: "edit"; row: RecipeRow };
  const [composer, setComposer] = useState<Composer | null>(
    defaultOpen ? { mode: "create", parentId: null } : null,
  );
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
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

  function closeForms() {
    setComposer(null);
    setFormError(null);
  }

  function openTopForm() {
    setFormError(null);
    setComposer({ mode: "create", parentId: null });
  }

  function openSubItemForm(parentId: string) {
    setFormError(null);
    setComposer({ mode: "create", parentId });
  }

  function openEditForm(row: RecipeRow) {
    setFormError(null);
    setComposer({ mode: "edit", row });
  }

  async function handleCreate(payload: RecipePayload) {
    setBusy(true);
    setFormError(null);

    const res = await fetch("/api/admin/product-items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ product_id: productId, ...payload }),
    });
    setBusy(false);

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setFormError(body.error ?? "Gagal menambah item");
      return;
    }

    closeForms();
    router.refresh();
  }

  async function handleUpdate(row: RecipeRow, payload: RecipePayload) {
    setBusy(true);
    setFormError(null);

    const res = await fetch("/api/admin/product-items", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: row.id, ...payload }),
    });
    setBusy(false);

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setFormError(body.error ?? "Gagal menyimpan item");
      return;
    }

    closeForms();
    router.refresh();
  }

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
      const body = await res.json().catch(() => ({}));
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
      const body = await res.json().catch(() => ({}));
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
  const editingId = composer?.mode === "edit" ? composer.row.id : null;
  const parentOptions = productItems
    .filter((row) => !row.parent_id && row.id !== editingId)
    .map((row) => ({ id: row.id, label: rowLabel(row) }));

  const orderedRows = orderRecipeRows(productItems);

  function initialPayload(row: RecipeRow): RecipePayload {
    return {
      item_variant_id: row.item_variant_id,
      quantity: row.quantity,
      is_included: row.is_included,
      is_show_public: row.is_show_public,
      parent_id: row.parent_id,
    };
  }

  const composerRow = composer?.mode === "edit" ? composer.row : null;
  const composerParentId =
    composer?.mode === "create" ? composer.parentId : null;
  const composerTitle = composerRow
    ? composerRow.parent_id
      ? "Ubah sub-item"
      : "Ubah item paket"
    : composerParentId
      ? "Tambah sub-item"
      : "Tambah item paket";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Isi Paket</h2>
          <p className="text-sm text-muted-foreground">
            {costSource === "vendor"
              ? "Isi paket untuk tampilan & checklist. Biaya bahan tidak dihitung di margin karena produk ini bersumber dari vendor."
              : "Item yang termasuk dalam paket ini (tampil di halaman publik dan menjadi isi otomatis setiap booking)."}
          </p>
        </div>
        <Button type="button" onClick={openTopForm}>
          <PlusIcon className="h-4 w-4" />
          Tambah Item
        </Button>
      </div>

      {rowError && (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {rowError}
        </p>
      )}

      {productItems.length === 0 ? (
        <Card>
          <div className="px-4 py-10 text-center text-sm text-muted-foreground">
            Belum ada item dalam paket. Ketuk Tambah Item untuk mulai.
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="border-b border-border bg-muted/40 px-4 py-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {productItems.length} baris · ketuk ikon untuk ubah atau hapus
            </p>
          </div>
          <ul className="divide-y divide-border">
            {orderedRows.map(({ row, depth }) => {
              const meta = catalogById.get(row.item_variant_id);
              const name = rowLabel(row);
              const price =
                row.item_variants?.current_price ??
                meta?.variant.current_price ??
                0;
              const isRentable = meta?.type === "rentable";
              const unit =
                meta?.base_unit ??
                row.item_variants?.items?.base_unit ??
                "unit";

              return (
                <li
                  key={row.id}
                  className={
                    depth > 0
                      ? "flex items-center justify-between gap-3 border-l-2 border-pink-200 bg-muted/20 px-4 py-2.5 pl-6"
                      : "flex items-center justify-between gap-3 px-4 py-2.5"
                  }
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      {depth > 0 && (
                        <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                          Sub-item
                        </span>
                      )}
                      <p className="truncate text-sm font-medium text-foreground">
                        {name}
                      </p>
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {row.quantity} {unit}
                      </span>
                    </div>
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
                  <div className="flex shrink-0 items-center gap-0.5">
                    {depth === 0 && (
                      <button
                        type="button"
                        onClick={() => openSubItemForm(row.id)}
                        disabled={busy}
                        title="Tambah sub-item di bawah item ini"
                        aria-label={`Tambah sub-item untuk ${name}`}
                        className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-50"
                      >
                        <PlusIcon className="h-4 w-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditForm(row)}
                      disabled={busy}
                      title="Ubah baris"
                      aria-label={`Ubah ${name}`}
                      className="rounded-lg p-2 text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-50"
                    >
                      <PencilIcon className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteClick(row)}
                      disabled={busy}
                      title="Hapus baris"
                      aria-label={`Hapus ${name}`}
                      className="rounded-lg p-2 text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Dialog
        open={composer !== null}
        onOpenChange={(open) => {
          if (!open && !busy) closeForms();
        }}
      >
        <DialogContent showCloseButton={false} className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{composerTitle}</DialogTitle>
            <DialogDescription>
              {composerRow
                ? "Perubahan langsung dipakai untuk booking berikutnya."
                : "Pilih varian dan jumlah. Varian yang sama akan memperbarui baris yang sudah ada."}
            </DialogDescription>
          </DialogHeader>
          {composer && (
            <RecipeForm
              key={
                composerRow
                  ? `edit-${composerRow.id}`
                  : `create-${composerParentId ?? "top"}`
              }
              catalog={catalog}
              parentOptions={parentOptions}
              initialParentId={
                composerRow ? composerRow.parent_id : composerParentId
              }
              fixedParentId={
                composerParentId ? composerParentId : undefined
              }
              initial={composerRow ? initialPayload(composerRow) : undefined}
              submitLabel={
                composerRow
                  ? "Simpan Perubahan"
                  : composerParentId
                    ? "Simpan Sub-item"
                    : "Tambah ke Paket"
              }
              busy={busy}
              error={formError}
              onSubmit={
                composerRow
                  ? (payload) => handleUpdate(composerRow, payload)
                  : handleCreate
              }
              onCancel={closeForms}
            />
          )}
        </DialogContent>
      </Dialog>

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
