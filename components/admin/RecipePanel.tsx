"use client";

import { Fragment, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { Item, ProductCostSource } from "@/lib/types";
import { Card, formatRupiah, selectClass } from "./ui";
import ConfirmModal from "./ConfirmModal";
import {
  CheckIcon,
  ChevronDownIcon,
  PencilIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
} from "./icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import { Package as PackageIcon } from "lucide-react";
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

// ---------- Variant picker (category first, then searchable variant) ----------

type VariantOption = {
  id: string;
  category: string;
  label: string;
  keyword: string;
  price: number;
};

function VariantPicker({
  catalog,
  variantId,
  onSelect,
}: {
  catalog: RecipeCatalogItem[];
  variantId: string;
  onSelect: (id: string) => void;
}) {
  const options: VariantOption[] = catalog.flatMap((item) =>
    item.item_variants.map((v) => ({
      id: v.id,
      category: item.item_category,
      label: `${variantLabel(item.name, v.color, v.size)} — ${formatRupiah(v.current_price)}`,
      keyword: [item.name, item.item_category, v.color ?? "", v.size ?? ""]
        .join(" ")
        .toLowerCase(),
      price: v.current_price,
    })),
  );

  const categories = new Map<string, VariantOption[]>();
  for (const option of options) {
    const list = categories.get(option.category) ?? [];
    list.push(option);
    categories.set(option.category, list);
  }
  const categoryNames = [...categories.keys()];

  const selected = options.find((option) => option.id === variantId) ?? null;
  const [category, setCategory] = useState(selected?.category ?? "");
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categoryQuery, setCategoryQuery] = useState("");
  const [variantQuery, setVariantQuery] = useState("");

  const categoryNeedle = categoryQuery.trim().toLowerCase();
  const filteredCategories = categoryNeedle
    ? categoryNames.filter((name) => name.toLowerCase().includes(categoryNeedle))
    : categoryNames;
  const categoryList = filteredCategories.slice(0, 50);
  const categoryOptions = categories.get(category) ?? [];
  const variantNeedle = variantQuery.trim().toLowerCase();
  const filteredVariants = variantNeedle
    ? categoryOptions.filter((o) => o.keyword.includes(variantNeedle))
    : categoryOptions;

  function chooseCategory(name: string) {
    setCategory(name);
    setCategoryOpen(false);
    setCategoryQuery("");
    setVariantQuery("");
    if (selected?.category && selected.category !== name) {
      onSelect("");
    }
  }

  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-lg border border-border bg-background">
        {categoryOpen || !category ? (
          <>
            <div className="relative border-b border-border p-2">
              <SearchIcon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                autoFocus={categoryOpen}
                value={categoryQuery}
                onChange={(e) => setCategoryQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  if (categoryList[0]) chooseCategory(categoryList[0]);
                }}
                placeholder="Cari kategori…"
                aria-label="Cari kategori"
                className="h-9 pl-8"
              />
            </div>
            <ul className="max-h-48 overflow-y-auto p-1.5">
              {categoryList.length === 0 ? (
                <li className="px-3 py-4 text-center text-sm text-muted-foreground">
                  Tidak ada kategori yang cocok dengan “{categoryQuery.trim()}”.
                </li>
              ) : (
                categoryList.map((name) => {
                  const isCurrent = name === category;
                  return (
                    <li key={name}>
                      <button
                        type="button"
                        onClick={() => chooseCategory(name)}
                        aria-pressed={isCurrent}
                        className={
                          "flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-sm transition hover:bg-muted/60 " +
                          (isCurrent ? "bg-muted/60 font-medium" : "")
                        }
                      >
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-foreground">{name}</span>
                          {isCurrent && (
                            <CheckIcon className="h-4 w-4 shrink-0 text-primary" />
                          )}
                        </span>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                          {categories.get(name)?.length ?? 0} varian
                        </span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
            {categoryOpen && category && (
              <button
                type="button"
                onClick={() => {
                  setCategoryOpen(false);
                  setCategoryQuery("");
                }}
                className="w-full border-t border-border px-3 py-2 text-left text-xs font-medium text-muted-foreground transition hover:bg-muted/40"
              >
                Tutup tanpa mengganti
              </button>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={() => setCategoryOpen(true)}
            aria-label="Ganti kategori"
            className="flex h-9 w-full items-center justify-between gap-2 px-3 text-left text-sm text-foreground transition hover:bg-muted/40"
          >
            <span className="truncate font-medium">{category}</span>
            <ChevronDownIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        )}
      </div>

      {category && (
        <div className="overflow-hidden rounded-lg border border-border bg-background">
          <div className="border-b border-border p-2">
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={variantQuery}
                onChange={(e) => setVariantQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  // Inside the add-item form — pick a match instead of
                  // submitting the whole form.
                  e.preventDefault();
                  const match = categoryOptions.find((o) =>
                    variantNeedle ? o.keyword.includes(variantNeedle) : true,
                  );
                  if (match) onSelect(match.id);
                }}
                placeholder={`Cari varian di ${category}…`}
                aria-label="Cari varian"
                className="h-9 pl-8"
              />
            </div>
          </div>
          <ul className="max-h-56 overflow-y-auto p-1.5">
            {filteredVariants.length === 0 ? (
              <li className="px-3 py-6 text-center text-sm text-muted-foreground">
                Tidak ada varian yang cocok dengan “{variantQuery.trim()}”.
              </li>
            ) : (
              filteredVariants.slice(0, 50).map((option) => {
                const isSelected = option.id === variantId;
                return (
                  <li key={option.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(option.id)}
                      aria-pressed={isSelected}
                      className={
                        "flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-sm transition hover:bg-muted/60 " +
                        (isSelected ? "bg-muted/60 font-medium" : "")
                      }
                    >
                      <span className="min-w-0 truncate text-foreground">
                        {option.label}
                      </span>
                      {isSelected && (
                        <CheckIcon className="h-4 w-4 shrink-0 text-primary" />
                      )}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
          <p className="border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
            {filteredVariants.length > 50
              ? `Menampilkan 50 dari ${filteredVariants.length} varian — ketik untuk mempersempit`
              : variantNeedle
                ? `${filteredVariants.length} varian cocok`
                : `${filteredVariants.length} varian`}
          </p>
        </div>
      )}
    </div>
  );
}

// ---------- Add/edit form ----------

function RecipeForm({
  catalog,
  parentOptions,
  initialParentId,
  fixedParentId,
  initial,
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
      className="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
        <FormStep step={1} title="Pilih Varian">
          <VariantPicker
            catalog={catalog}
            variantId={variantId}
            onSelect={setVariantId}
          />
          <p className="text-xs leading-relaxed text-muted-foreground">
            Pilih kategori, lalu cari nama varian. Varian yang sama
            ditambahkan lagi akan memperbarui jumlah.
          </p>
        </FormStep>

        <FormStep step={2} title="Atur Jumlah">
          <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
            <Field className="w-[160px]">
              <FieldLabel htmlFor="jumlah">Jumlah</FieldLabel>
              <div className="relative">
                <Input
                  type="number"
                  required
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  id="jumlah"
                  className="pr-12 tabular-nums"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                  {selectedBaseUnit}
                </span>
              </div>
            </Field>
            {!parentIsFixed && parentOptions.length > 0 && (
              <Field className="min-w-[200px] flex-1">
                <FieldLabel htmlFor="parent-item">
                  Induk (opsional)
                </FieldLabel>
                <select
                  value={parentId}
                  onChange={(e) => setParentId(e.target.value)}
                  className={selectClass}
                  id="parent-item"
                >
                  <option value="">Item utama (tanpa induk)</option>
                  {parentOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          {!parentIsFixed && parentOptions.length > 0 && (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Pilih induk bila item ini bagian dari item lain.
            </p>
          )}
        </FormStep>

        <FormStep step={3} title="Atur Status">
          <div className="grid gap-4 sm:grid-cols-2">
            <OptionToggle
              label="Harga di booking"
              value={isIncluded}
              onChange={setIsIncluded}
              options={[
                {
                  value: true,
                  title: "Termasuk",
                  description: "Gratis · Rp 0",
                },
                {
                  value: false,
                  title: "Add-on",
                  description: "Dihitung berbayar",
                },
              ]}
            />
            <OptionToggle
              label="Tampilan publik"
              value={isShowPublic}
              onChange={setIsShowPublic}
              options={[
                {
                  value: true,
                  title: "Tampil",
                  description: "Terlihat pelanggan",
                },
                {
                  value: false,
                  title: "Sembunyi",
                  description: "Hanya admin",
                },
              ]}
            />
          </div>
        </FormStep>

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
          className="sm:min-w-[88px]"
        >
          Batal
        </Button>
        <Button
          type="submit"
          disabled={busy || !variantId}
          className="sm:min-w-[130px]"
        >
          {busy ? "Menyimpan…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** Numbered section header for the item dialog. */
function FormStep({
  step,
  title,
  children,
}: {
  step: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-pink-500/10 text-[11px] font-semibold text-pink-600 dark:text-pink-400">
          {step}
        </span>
        <h3 className="text-sm font-medium text-foreground">{title}</h3>
      </div>
      {children}
    </section>
  );
}

/** Two-option button group: title + short description per option. */
function OptionToggle({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  options: { value: boolean; title: string; description: string }[];
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium text-foreground">{label}</p>
      <div role="group" aria-label={label} className="grid grid-cols-2 gap-2">
        {options.map((option) => {
          const active = value === option.value;
          return (
            <button
              key={String(option.value)}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.value)}
              className={
                "flex items-start gap-2 rounded-lg border p-2.5 text-left transition " +
                (active
                  ? "border-primary bg-primary/5"
                  : "border-border hover:bg-muted/50")
              }
            >
              <span
                aria-hidden
                className={
                  "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border " +
                  (active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-input")
                }
              >
                {active && <CheckIcon className="h-3 w-3" />}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-foreground">
                  {option.title}
                </span>
                <span className="block text-xs leading-snug text-muted-foreground">
                  {option.description}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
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
  const [creatingTop, setCreatingTop] = useState(Boolean(defaultOpen));
  // Only one composer is open at a time: a new sub-item under this parent,
  // or an existing row being edited.
  const [composerParentId, setComposerParentId] = useState<string | null>(null);
  const [editingRow, setEditingRow] = useState<RecipeRow | null>(null);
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

  function closeForms() {
    setCreatingTop(false);
    setComposerParentId(null);
    setEditingRow(null);
    setFormError(null);
  }

  function openTopForm() {
    setComposerParentId(null);
    setEditingRow(null);
    setFormError(null);
    setCreatingTop(true);
  }

  function openSubItemForm(parentId: string) {
    setCreatingTop(false);
    setEditingRow(null);
    setFormError(null);
    setComposerParentId(parentId);
  }

  function openEditForm(row: RecipeRow) {
    setCreatingTop(false);
    setComposerParentId(null);
    setFormError(null);
    setEditingRow(row);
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
      const body = await res.json().catch(() => ({}));
      setRowError(body.error ?? "Gagal menyimpan jumlah");
      return;
    }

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
  const parentOptions = productItems
    .filter((row) => !row.parent_id && row.id !== editingRow?.id)
    .map((row) => ({ id: row.id, label: rowLabel(row) }));

  const orderedRows = orderRecipeRows(productItems);
  const composerParent = composerParentId
    ? productItems.find((row) => row.id === composerParentId)
    : null;
  const formOpen =
    creatingTop || composerParentId !== null || editingRow !== null;
  const dialogTitle = editingRow
    ? `Ubah ${editingRow.parent_id ? "sub-item" : "item"}`
    : composerParentId
      ? "Tambah Sub-item"
      : "Tambah Item";

  function initialPayload(row: RecipeRow): RecipePayload {
    return {
      item_variant_id: row.item_variant_id,
      quantity: row.quantity,
      is_included: row.is_included,
      is_show_public: row.is_show_public,
      parent_id: row.parent_id,
    };
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-pink-500/10 text-pink-600 dark:text-pink-400">
            <PackageIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                Isi Paket
              </h2>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
                {productItems.length} item
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              {costSource === "vendor"
                ? "Isi paket untuk tampilan & checklist. Biaya bahan tidak dihitung di margin karena produk ini bersumber dari vendor."
                : "Item yang termasuk dalam paket ini (tampil di halaman publik dan menjadi isi otomatis setiap booking)."}
            </p>
          </div>
        </div>
        <Button type="button" onClick={openTopForm}>
          <PlusIcon className="h-4 w-4" />
          Tambah Item
        </Button>
      </div>

      {rowError && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {rowError}
        </p>
      )}

      {productItems.length === 0 && !creatingTop ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-muted/20 px-4 py-10 text-center">
          <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <PackageIcon className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-medium text-foreground">
              Belum ada item dalam paket
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Tambahkan item atau bahan yang termasuk dalam paket ini.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={openTopForm}>
            <PlusIcon className="h-4 w-4" />
            Tambah Item Pertama
          </Button>
        </div>
      ) : (
        productItems.length > 0 && (
          <Card className="divide-y divide-border">
            {orderedRows.map(({ row, depth }) => {
              const meta = catalogById.get(row.item_variant_id);
              const name = rowLabel(row);
              const price =
                row.item_variants?.current_price ??
                meta?.variant.current_price ??
                0;
              const isRentable = meta?.type === "rentable";
              const draft = qtyDrafts[row.id];

              return (
                <Fragment key={row.id}>
                  <div
                    className={
                      depth > 0
                        ? "flex flex-col gap-3 border-l-2 border-pink-500/30 bg-muted/20 p-4 pl-6 sm:flex-row sm:items-center sm:justify-between"
                        : "flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                    }
                  >
                    <div className="flex min-w-0 flex-1 items-start justify-between gap-2 sm:block">
                      <div className="min-w-0">
                        {depth > 0 && (
                          <span className="mb-1 inline-block rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                            Sub-item
                          </span>
                        )}
                        <p className="break-words font-medium text-foreground">
                          {name}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Harga ref: {formatRupiah(price)}
                          {isRentable ? " · Sewa" : " · Habis Pakai"}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-row items-center gap-1 sm:mt-2 sm:flex-wrap sm:justify-start sm:gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          aria-pressed={row.is_included}
                          onClick={() => handleToggle(row, "is_included")}
                          title="Termasuk dalam paket — harga booking otomatis Rp 0"
                          className={
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium transition disabled:opacity-50 sm:gap-1.5 sm:px-2.5 sm:text-[11px] " +
                            (row.is_included
                              ? "bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-400"
                              : "bg-muted text-muted-foreground hover:bg-muted/80")
                          }
                        >
                          <span
                            aria-hidden
                            className={
                              "size-1.5 rounded-full " +
                              (row.is_included
                                ? "bg-emerald-500"
                                : "bg-muted-foreground/50")
                            }
                          />
                          {row.is_included ? "Termasuk" : "Add-on"}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          aria-pressed={row.is_show_public}
                          onClick={() => handleToggle(row, "is_show_public")}
                          title="Tampil di halaman produk publik"
                          className={
                            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium transition disabled:opacity-50 sm:gap-1.5 sm:px-2.5 sm:text-[11px] " +
                            (row.is_show_public
                              ? "bg-blue-500/10 text-blue-700 hover:bg-blue-500/20 dark:text-blue-400"
                              : "bg-muted text-muted-foreground hover:bg-muted/80")
                          }
                        >
                          <span
                            aria-hidden
                            className={
                              "size-1.5 rounded-full " +
                              (row.is_show_public
                                ? "bg-blue-500"
                                : "bg-muted-foreground/50")
                            }
                          />
                          {row.is_show_public ? "Tampil" : "Sembunyi"}
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-1 sm:justify-start sm:gap-2">
                      <label className="flex items-center gap-2 text-xs text-muted-foreground sm:text-sm">
                        <span className="whitespace-nowrap">
                          Jumlah (
                          {meta?.base_unit ??
                            row.item_variants?.items?.base_unit ??
                            "unit"}
                          )
                        </span>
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
                          className="w-16 rounded-lg border border-input bg-transparent px-2 py-1.5 text-sm tabular-nums text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50                           sm:w-20"
                        />
                      </label>
                      <div className="flex items-center gap-1 sm:gap-2">
                      {depth === 0 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() => openSubItemForm(row.id)}
                          title="Tambah sub-item di bawah item ini"
                        >
                          <PlusIcon className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Sub-item</span>
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => openEditForm(row)}
                        disabled={busy}
                        title="Ubah baris"
                        aria-label={`Ubah ${name}`}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        <PencilIcon className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => handleDeleteClick(row)}
                        disabled={busy}
                        title="Hapus baris"
                        aria-label={`Hapus ${name}`}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                      </Button>
                      </div>
                    </div>
                  </div>
                </Fragment>
              );
            })}
          </Card>
        )
      )}

      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          if (!open) closeForms();
        }}
      >
        <DialogContent className="max-w-[calc(100%-2rem)] gap-0 p-0 sm:max-w-lg">
          <DialogHeader className="border-b border-border px-5 pb-4 pr-12 pt-5">
            <DialogTitle>{dialogTitle}</DialogTitle>
            <DialogDescription>
              {editingRow
                ? "Ubah varian, jumlah, atau status item ini."
                : composerParent
                  ? `Sub-item di bawah ${rowLabel(composerParent)}.`
                  : "Pilih varian, atur jumlah, lalu tentukan statusnya."}
            </DialogDescription>
          </DialogHeader>

          {creatingTop && (
            <RecipeForm
              key="top"
              catalog={catalog}
              parentOptions={parentOptions}
              initialParentId={null}
              submitLabel="Tambah ke Paket"
              busy={busy}
              error={formError}
              onSubmit={handleCreate}
              onCancel={closeForms}
            />
          )}

          {composerParentId && (
            <RecipeForm
              key={`new-child-${composerParentId}`}
              catalog={catalog}
              parentOptions={parentOptions}
              initialParentId={composerParentId}
              fixedParentId={composerParentId}
              submitLabel="Simpan Sub-item"
              busy={busy}
              error={formError}
              onSubmit={handleCreate}
              onCancel={closeForms}
            />
          )}

          {editingRow && (
            <RecipeForm
              key={`edit-${editingRow.id}`}
              catalog={catalog}
              parentOptions={parentOptions}
              initialParentId={editingRow.parent_id}
              initial={initialPayload(editingRow)}
              submitLabel="Simpan Perubahan"
              busy={busy}
              error={formError}
              onSubmit={(payload) => handleUpdate(editingRow, payload)}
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
