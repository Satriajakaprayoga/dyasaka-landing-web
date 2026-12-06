"use client";

import { useMemo, useState } from "react";
import type { Product, ProductImage } from "@/lib/types";
import { formatRupiah } from "./ui";
import { CheckIcon, PackageIcon, SearchIcon } from "./icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type PickerProduct = Product & {
  product_images?: Pick<ProductImage, "image_url" | "sort_order">[] | null;
  categories?: { name: string } | null;
};

type Props = {
  products: PickerProduct[];
  value: string;
  onChange: (productId: string) => void;
  /** True while the product list is still being fetched. */
  loading?: boolean;
};

function coverOf(product: PickerProduct) {
  return [...(product.product_images ?? [])].sort(
    (a, b) => a.sort_order - b.sort_order,
  )[0];
}

function Thumb({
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

function ProductMeta({ product }: { product: PickerProduct }) {
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
      {product.categories?.name && (
        <>
          <span>{product.categories.name}</span>
          <span aria-hidden="true">·</span>
        </>
      )}
      <span className="tabular-nums">{formatRupiah(product.price)}</span>
      {!product.is_active && (
        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
          Nonaktif
        </span>
      )}
    </span>
  );
}

// Phone-first product chooser for the booking form. The list is filtered
// locally (the catalog is small) so typing feels instant, and each row
// carries its cover photo so staff can recognise the package at a glance.
export default function ProductPicker({
  products,
  value,
  onChange,
  loading = false,
}: Props) {
  const [picking, setPicking] = useState(!value);
  const [query, setQuery] = useState("");

  const selected = products.find((p) => p.id === value);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return products;
    return products.filter((p) =>
      [p.name, p.description ?? "", p.categories?.name ?? ""].some((text) =>
        text.toLowerCase().includes(needle),
      ),
    );
  }, [products, query]);

  function choose(productId: string) {
    onChange(productId);
    setPicking(false);
    setQuery("");
  }

  if (selected && !picking) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-border bg-background p-3">
        <Thumb product={selected} size="md" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">
            {selected.name}
          </p>
          <ProductMeta product={selected} />
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={() => setPicking(true)}
        >
          Ganti
        </Button>
      </div>
    );
  }

  if (value === "" && !picking) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-border bg-background p-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <PackageIcon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">
            Custom / tanpa paket
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Item diisi manual setelah booking disimpan.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0"
          onClick={() => setPicking(true)}
        >
          Pilih
        </Button>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-background">
      <div className="flex items-center gap-2 border-b border-border p-2.5">
        <div className="relative min-w-0 flex-1">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              // This input lives inside the booking form — never submit it
              // from a search keystroke; pick the top match instead.
              e.preventDefault();
              if (filtered.length > 0) choose(filtered[0].id);
            }}
            placeholder="Cari nama produk…"
            aria-label="Cari produk"
            className="h-9 pl-8"
          />
        </div>
        {value !== "" && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="shrink-0"
            onClick={() => {
              setPicking(false);
              setQuery("");
            }}
          >
            Tutup
          </Button>
        )}
      </div>

      <ul className="max-h-64 overflow-y-auto p-1.5">
        <li>
          <button
            type="button"
            onClick={() => choose("")}
            aria-pressed={value === ""}
            className={`flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition hover:bg-muted/60 ${
              value === "" ? "bg-muted/60" : ""
            }`}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <PackageIcon className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground">
                Custom / tanpa paket
              </span>
              <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                Isi item manual setelah booking disimpan
              </span>
            </span>
            {value === "" && (
              <CheckIcon className="h-4 w-4 shrink-0 text-primary" />
            )}
          </button>
        </li>

        {filtered.map((product) => {
          const isSelected = product.id === value;
          return (
            <li key={product.id}>
              <button
                type="button"
                onClick={() => choose(product.id)}
                aria-pressed={isSelected}
                className={`flex w-full items-center gap-3 rounded-md px-2 py-2 text-left transition hover:bg-muted/60 ${
                  isSelected ? "bg-muted/60" : ""
                }`}
              >
                <Thumb product={product} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">
                    {product.name}
                  </span>
                  <ProductMeta product={product} />
                </span>
                {isSelected && (
                  <CheckIcon className="h-4 w-4 shrink-0 text-primary" />
                )}
              </button>
            </li>
          );
        })}

        {filtered.length === 0 && (
          <li className="px-3 py-6 text-center text-sm text-muted-foreground">
            {loading
              ? "Memuat produk…"
              : query.trim()
                ? `Tidak ada produk yang cocok dengan “${query.trim()}”.`
                : "Belum ada produk aktif. Gunakan custom / tanpa paket."}
          </li>
        )}
      </ul>

      <p className="border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
        {loading
          ? "Memuat produk…"
          : query.trim()
            ? `${filtered.length} produk cocok`
            : `${products.length} produk aktif`}
      </p>
    </div>
  );
}
