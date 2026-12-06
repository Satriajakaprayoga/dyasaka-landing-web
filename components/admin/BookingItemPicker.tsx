"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatRupiah } from "./ui";
import {
  CheckIcon,
  LayersIcon,
  PackageIcon,
  SearchIcon,
} from "./icons";
import type {
  BookingCatalogItem,
  BookingCatalogVariant,
} from "./BookingItemsPanel";

type PickerSource = "inventory" | "product";
type InventoryType = "rentable" | "consumable";

type CatalogEntry = {
  item: BookingCatalogItem;
  variant: BookingCatalogVariant;
};

type PickerProduct = {
  id: string;
  name: string;
  price: number | null;
  is_active: boolean;
  categories: { name: string } | null;
  product_images: { image_url: string; sort_order: number }[] | null;
  product_items: { item_variant_id: string; quantity: number }[] | null;
};

export type BookingItemBatchRow = {
  item_variant_id: string;
  quantity: number;
};

export type BookingItemBulkProgress = {
  done: number;
  total: number;
  current: string;
};

type VariantMedia = { imageUrl: string; productName: string };

const SOURCE_KEY = "dyasaka.booking-item-source";
const TYPE_KEY = "dyasaka.booking-item-type";

function loadSource(): PickerSource {
  if (typeof window === "undefined") return "inventory";
  try {
    const saved = window.localStorage.getItem(SOURCE_KEY);
    return saved === "product" ? "product" : "inventory";
  } catch {
    return "inventory";
  }
}

function loadInventoryType(): InventoryType {
  if (typeof window === "undefined") return "rentable";
  try {
    return window.localStorage.getItem(TYPE_KEY) === "consumable"
      ? "consumable"
      : "rentable";
  } catch {
    return "rentable";
  }
}

function variantTitle(
  itemName: string | undefined,
  color: string | null | undefined,
  size: string | null | undefined,
) {
  const details = [color, size].filter(Boolean).join(", ");
  return details ? `${itemName} (${details})` : (itemName ?? "Varian");
}

function coverOf(product: PickerProduct) {
  return [...(product.product_images ?? [])].sort(
    (a, b) => a.sort_order - b.sort_order,
  )[0];
}

function ProductCover({
  product,
  size = "sm",
}: {
  product: PickerProduct;
  size?: "sm" | "md";
}) {
  const cover = coverOf(product);
  const box = size === "md" ? "h-12 w-12" : "h-10 w-10";
  if (!cover) {
    return (
      <span
        className={`${box} flex shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground`}
      >
        <PackageIcon className="h-4 w-4" />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={cover.image_url}
      alt=""
      className={`${box} shrink-0 rounded-lg border border-border object-cover`}
    />
  );
}

function VariantList({
  entries,
  variantId,
  onSelect,
  media,
  loading,
  includedVariantIds,
  searchPlaceholder,
  emptyLabel,
}: {
  entries: CatalogEntry[];
  variantId: string;
  onSelect: (id: string) => void;
  media: Record<string, VariantMedia>;
  loading: boolean;
  includedVariantIds: Set<string>;
  searchPlaceholder: string;
  emptyLabel: string;
}) {
  const [query, setQuery] = useState("");

  const needle = query.trim().toLowerCase();
  const filtered = needle
    ? entries.filter(({ item, variant }) =>
        [
          item.name,
          item.item_category,
          variant.color ?? "",
          variant.size ?? "",
        ]
          .join(" ")
          .toLowerCase()
          .includes(needle),
      )
    : entries;

  const groups = new Map<string, CatalogEntry[]>();
  for (const entry of filtered) {
    const list = groups.get(entry.item.item_category) ?? [];
    list.push(entry);
    groups.set(entry.item.item_category, list);
  }
  const firstMatch = filtered[0];

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-background">
      <div className="border-b border-border p-2.5">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              // Inside the add-item form — pick a match instead of
              // submitting the whole form from a search keystroke.
              e.preventDefault();
              if (firstMatch) onSelect(firstMatch.variant.id);
            }}
            placeholder={searchPlaceholder}
            aria-label="Cari varian item"
            className="h-9 pl-8"
          />
        </div>
      </div>

      <div className="max-h-64 overflow-y-auto p-1.5">
        {groups.size === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">
            {needle
              ? `Tidak ada varian yang cocok dengan “${query.trim()}”.`
              : emptyLabel}
          </p>
        ) : (
          [...groups.entries()].map(([category, variants]) => (
            <div key={category}>
              <p className="px-2 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {category}
              </p>
              <ul>
                {variants.map(({ item, variant }) => {
                  const isSelected = variant.id === variantId;
                  // Own variant photo > item photo > a product cover.
                  const directPhoto = variant.image_url ?? item.image_url;
                  const photo = directPhoto ?? media[variant.id]?.imageUrl;
                  const photoTitle = directPhoto
                    ? `Foto ${item.name}`
                    : media[variant.id]
                      ? `Foto dari paket ${media[variant.id].productName}`
                      : undefined;
                  return (
                    <li key={variant.id}>
                      <button
                        type="button"
                        onClick={() => onSelect(variant.id)}
                        aria-pressed={isSelected}
                        className={`flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition hover:bg-muted/60 ${
                          isSelected ? "bg-muted/60" : ""
                        }`}
                      >
                        {photo ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={photo}
                            alt=""
                            title={photoTitle}
                            className="h-10 w-10 shrink-0 rounded-lg border border-border object-cover"
                          />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                            <PackageIcon className="h-4 w-4" />
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-medium text-foreground">
                              {variantTitle(
                                item.name,
                                variant.color,
                                variant.size,
                              )}
                            </span>
                            {includedVariantIds.has(variant.id) && (
                              <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                                Termasuk paket
                              </span>
                            )}
                          </span>
                          <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                            <span className="tabular-nums">
                              {formatRupiah(variant.current_price)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Stok {item.quantity_owned} {item.base_unit}
                            </span>
                          </span>
                        </span>
                        {isSelected && (
                          <CheckIcon className="h-4 w-4 shrink-0 text-primary" />
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>

      <p className="border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
        {needle ? `${filtered.length} varian cocok` : `${entries.length} varian`}
        {loading ? " · memuat foto…" : ""}
      </p>
    </div>
  );
}

/**
 * Add-item chooser. The admin first decides where the item comes from:
 * a product's recipe (photo-led, narrowed to that package) or inventory
 * stock (consumables/rentables). Both paths end on one item variant so
 * the existing booking-item API stays untouched.
 */
export default function BookingItemPicker({
  catalog,
  includedVariantIds,
  variantId,
  onSelect,
  existingVariantIds,
  onAddAll,
  bulkProgress,
  busy,
}: {
  catalog: BookingCatalogItem[];
  includedVariantIds: Set<string>;
  variantId: string;
  onSelect: (id: string) => void;
  /** Variants already on this booking — bulk add skips them. */
  existingVariantIds: Set<string>;
  onAddAll: (rows: BookingItemBatchRow[]) => void;
  bulkProgress: BookingItemBulkProgress | null;
  busy: boolean;
}) {
  const [source, setSource] = useState<PickerSource>(loadSource);
  const [inventoryType, setInventoryType] =
    useState<InventoryType>(loadInventoryType);
  const [productId, setProductId] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [products, setProducts] = useState<PickerProduct[]>([]);
  const [media, setMedia] = useState<Record<string, VariantMedia>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    try {
      window.localStorage.setItem(SOURCE_KEY, source);
      window.localStorage.setItem(TYPE_KEY, inventoryType);
    } catch {
      // Ignore quota/private-mode failures — the current session still works.
    }
  }, [source, inventoryType]);

  useEffect(() => {
    let active = true;
    supabase
      .from("products")
      .select(
        "id, name, price, is_active, categories(name), product_images(image_url, sort_order), product_items(item_variant_id, quantity)",
      )
      .order("name")
      .then(({ data }) => {
        if (!active) return;
        const rows = (data ?? []) as unknown as PickerProduct[];
        const next: Record<string, VariantMedia> = {};
        // Fallback cover for variants without their own item/variant photo:
        // map each variant to the first product that uses it.
        for (const product of rows) {
          const cover = coverOf(product);
          if (!cover) continue;
          for (const row of product.product_items ?? []) {
            if (next[row.item_variant_id]) continue;
            next[row.item_variant_id] = {
              imageUrl: cover.image_url,
              productName: product.name,
            };
          }
        }
        setProducts(rows);
        setMedia(next);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const allEntries = catalog.flatMap((item) =>
    item.item_variants.map((variant) => ({ item, variant })),
  );
  const variantIds = new Set(allEntries.map(({ variant }) => variant.id));

  // Hide products whose recipe has no matching catalog variant — picking
  // one would only show an empty item list.
  const productOptions = products.filter((product) =>
    (product.product_items ?? []).some((row) =>
      variantIds.has(row.item_variant_id),
    ),
  );
  const selectedProduct = productOptions.find((p) => p.id === productId);

  const productNeedle = productQuery.trim().toLowerCase();
  const filteredProducts = productNeedle
    ? productOptions.filter((product) =>
        [product.name, product.categories?.name ?? ""].some((text) =>
          text.toLowerCase().includes(productNeedle),
        ),
      )
    : productOptions;

  const productVariantIds = new Set(
    (selectedProduct?.product_items ?? []).map((row) => row.item_variant_id),
  );
  const productEntries = allEntries.filter(({ variant }) =>
    productVariantIds.has(variant.id),
  );
  const inventoryEntries = allEntries.filter(
    ({ item }) => item.type === inventoryType,
  );

  // Within a chosen package, show that package's own cover on every row
  // instead of another product that happens to share the variant.
  const selectedCover = selectedProduct ? coverOf(selectedProduct) : null;
  const productMedia: Record<string, VariantMedia> =
    selectedProduct && selectedCover
      ? {
          ...media,
          ...Object.fromEntries(
            productEntries.map(({ variant }) => [
              variant.id,
              {
                imageUrl: selectedCover.image_url,
                productName: selectedProduct.name,
              },
            ]),
          ),
        }
      : media;

  // Recipe quantities drive the bulk add. Variants already on the booking
  // are skipped so the action is safe to run again after a partial failure.
  const packageQuantities = new Map<string, number>();
  for (const row of selectedProduct?.product_items ?? []) {
    if (!variantIds.has(row.item_variant_id)) continue;
    packageQuantities.set(
      row.item_variant_id,
      (packageQuantities.get(row.item_variant_id) ?? 0) + row.quantity,
    );
  }
  const packageRows = [...packageQuantities.entries()];
  const newPackageRows = packageRows.filter(
    ([id]) => !existingVariantIds.has(id),
  );
  const skippedPackageRows = packageRows.length - newPackageRows.length;

  function resetVariant() {
    onSelect("");
  }

  function chooseSource(next: PickerSource) {
    if (next === source) return;
    setSource(next);
    setProductId("");
    setProductQuery("");
    resetVariant();
  }

  function chooseInventoryType(next: InventoryType) {
    if (next === inventoryType) return;
    setInventoryType(next);
    resetVariant();
  }

  function chooseProduct(id: string) {
    setProductId(id);
    setProductQuery("");
    resetVariant();
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => chooseSource("inventory")}
          aria-pressed={source === "inventory"}
          className={`flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium transition ${
            source === "inventory"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
          }`}
        >
          <LayersIcon className="h-4 w-4" />
          Dari inventori
        </button>
        <button
          type="button"
          onClick={() => chooseSource("product")}
          aria-pressed={source === "product"}
          className={`flex min-h-11 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium transition ${
            source === "product"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
          }`}
        >
          <PackageIcon className="h-4 w-4" />
          Dari produk
        </button>
      </div>

      {source === "inventory" ? (
        <>
          <div className="flex items-center gap-1.5">
            {(
              [
                { key: "rentable", label: "Rentable" },
                { key: "consumable", label: "Consumable" },
              ] as const
            ).map((option) => {
              const active = inventoryType === option.key;
              const count = allEntries.filter(
                ({ item }) => item.type === option.key,
              ).length;
              return (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => chooseInventoryType(option.key)}
                  aria-pressed={active}
                  className={
                    "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition " +
                    (active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground")
                  }
                >
                  {option.label}
                  <span
                    className={
                      "tabular-nums " +
                      (active
                        ? "text-primary-foreground/75"
                        : "text-muted-foreground")
                    }
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <VariantList
            key={`inventory-${inventoryType}`}
            entries={inventoryEntries}
            variantId={variantId}
            onSelect={onSelect}
            media={media}
            loading={loading}
            includedVariantIds={includedVariantIds}
            searchPlaceholder="Cari nama item, kategori, warna, ukuran…"
            emptyLabel={`Belum ada item ${inventoryType}.`}
          />
        </>
      ) : selectedProduct ? (
        <>
          <div className="flex items-center gap-3 rounded-lg border border-border bg-background p-3">
            <ProductCover product={selectedProduct} size="md" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">
                {selectedProduct.name}
              </p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {formatRupiah(selectedProduct.price ?? 0)} ·{" "}
                {productEntries.length} item
                {selectedProduct.categories?.name
                  ? ` · ${selectedProduct.categories.name}`
                  : ""}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={() => chooseProduct("")}
            >
              Ganti
            </Button>
          </div>

          <div className="flex flex-col gap-2 rounded-lg border border-dashed border-border bg-muted/30 p-3 sm:flex-row sm:items-center sm:justify-between">
            {bulkProgress ? (
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                  <span className="truncate">
                    Menambahkan {bulkProgress.current}…
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {bulkProgress.done}/{bulkProgress.total}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-all"
                    style={{
                      width: `${
                        bulkProgress.total > 0
                          ? Math.round(
                              (bulkProgress.done / bulkProgress.total) * 100,
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Tambah seluruh isi paket sekaligus, jumlah mengikuti resep.
                {skippedPackageRows > 0
                  ? ` ${skippedPackageRows} item sudah ada dan dilewati.`
                  : ""}
              </p>
            )}
            <Button
              type="button"
              size="sm"
              className="shrink-0"
              disabled={busy || newPackageRows.length === 0}
              onClick={() =>
                onAddAll(
                  newPackageRows.map(([item_variant_id, quantity]) => ({
                    item_variant_id,
                    quantity,
                  })),
                )
              }
            >
              {busy
                ? "Menambahkan…"
                : newPackageRows.length > 0
                  ? `Tambah semua (${newPackageRows.length})`
                  : "Semua item sudah ada"}
            </Button>
          </div>

          <VariantList
            key={selectedProduct.id}
            entries={productEntries}
            variantId={variantId}
            onSelect={onSelect}
            media={productMedia}
            loading={loading}
            includedVariantIds={includedVariantIds}
            searchPlaceholder="Cari item di paket ini…"
            emptyLabel="Paket ini belum punya item yang bisa ditambahkan."
          />
        </>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-background">
          <div className="border-b border-border p-2.5">
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  if (filteredProducts[0]) chooseProduct(filteredProducts[0].id);
                }}
                placeholder="Cari produk/paket…"
                aria-label="Cari produk"
                className="h-9 pl-8"
              />
            </div>
          </div>

          <ul className="max-h-64 overflow-y-auto p-1.5">
            {filteredProducts.map((product) => (
              <li key={product.id}>
                <button
                  type="button"
                  onClick={() => chooseProduct(product.id)}
                  className="flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition hover:bg-muted/60"
                >
                  <ProductCover product={product} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-foreground">
                        {product.name}
                      </span>
                      {!product.is_active && (
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                          Nonaktif
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {formatRupiah(product.price ?? 0)} ·{" "}
                      {(product.product_items ?? []).length} item
                      {product.categories?.name
                        ? ` · ${product.categories.name}`
                        : ""}
                    </span>
                  </span>
                </button>
              </li>
            ))}

            {filteredProducts.length === 0 && (
              <li className="px-3 py-6 text-center text-sm text-muted-foreground">
                {loading
                  ? "Memuat produk…"
                  : productQuery.trim()
                    ? `Tidak ada produk yang cocok dengan “${productQuery.trim()}”.`
                    : "Belum ada produk dengan isi item."}
              </li>
            )}
          </ul>

          <p className="border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
            {filteredProducts.length} produk
            {loading ? " · memuat foto…" : ""}
          </p>
        </div>
      )}
    </div>
  );
}
