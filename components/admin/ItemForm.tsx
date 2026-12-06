"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { ITEM_IMAGE_BUCKET, itemImagePath } from "@/lib/item-image";
import type { Item, ItemType } from "@/lib/types";
import { parseItemUnits } from "@/lib/units";
import { Card } from "./ui";
import { ChevronDownIcon, PlusIcon } from "./icons";
import ItemImageField from "./ItemImageField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type CategorySuggestion = {
  name: string;
  count: number;
};

type Props = {
  itemCategories: CategorySuggestion[];
  item?: Item;
};

const typeOptions: { value: ItemType; label: string; hint: string }[] = [
  {
    value: "consumable",
    label: "Habis Pakai",
    hint: "Stok berkurang saat dipakai booking (balon, kartu ucapan, dll.)",
  },
  {
    value: "rentable",
    label: "Sewa",
    hint: "Dipinjam dan dikembalikan (stand, backdrop, dll.)",
  },
];

function highlightMatch(name: string, query: string) {
  const idx = query ? name.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (idx === -1) return name;
  return (
    <>
      {name.slice(0, idx)}
      <span className="font-semibold text-foreground">
        {name.slice(idx, idx + query.length)}
      </span>
      {name.slice(idx + query.length)}
    </>
  );
}

// ---------- Category autocomplete (replaces native datalist) ----------

function CategoryCombobox({
  suggestions,
  value,
  onChange,
}: {
  suggestions: CategorySuggestion[];
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  const query = value.trim();
  const queryLower = query.toLowerCase();
  const matches = (
    queryLower
      ? suggestions.filter((s) => s.name.toLowerCase().includes(queryLower))
      : suggestions
  ).slice(0, 8);
  const hasExact = suggestions.some(
    (s) => s.name.toLowerCase() === queryLower,
  );
  const showCreate = queryLower !== "" && !hasExact;
  const rowCount = matches.length + (showCreate ? 1 : 0);

  useEffect(() => {
    function onDocMouseDown(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, []);

  function select(name: string) {
    onChange(name);
    setOpen(false);
    setActiveIndex(-1);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      if (rowCount > 0) setActiveIndex((i) => (i + 1) % rowCount);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (rowCount > 0)
        setActiveIndex((i) => (i - 1 + rowCount) % rowCount);
    } else if (e.key === "Enter") {
      if (open && activeIndex >= 0) {
        e.preventDefault();
        if (activeIndex < matches.length) {
          select(matches[activeIndex].name);
        } else {
          select(query);
        }
      }
      // otherwise: dropdown closed or nothing highlighted → submit form
    } else if (e.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <input
        id="kategori-item"
        type="text"
        required
        role="combobox"
        aria-expanded={open}
        aria-controls="item-category-listbox"
        aria-autocomplete="list"
        autoComplete="off"
        placeholder="mis. Balloon, Stand Decoration"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={handleKeyDown}
        className="h-9 w-full rounded-md border border-input bg-transparent px-3 pr-9 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Buka saran kategori"
        onClick={() => setOpen((o) => !o)}
        className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground transition hover:text-muted-foreground"
      >
        <ChevronDownIcon
          className={"h-4 w-4 transition-transform " + (open ? "rotate-180" : "")}
        />
      </button>

      {open && (
        <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-border bg-background shadow-lg">
          {rowCount === 0 ? (
            <p className="px-3 py-2.5 text-sm text-muted-foreground">
              Belum ada kategori — ketik untuk membuat baru.
            </p>
          ) : (
            <ul
              id="item-category-listbox"
              role="listbox"
              className="max-h-56 overflow-y-auto py-1"
            >
              {matches.map((s, i) => (
                <li key={s.name}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={value === s.name}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => select(s.name)}
                    onMouseEnter={() => setActiveIndex(i)}
                    className={
                      "flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm " +
                      (activeIndex === i
                        ? "bg-muted text-foreground"
                        : "text-foreground")
                    }
                  >
                    <span className="truncate">
                      {highlightMatch(s.name, query)}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {s.count} item
                    </span>
                  </button>
                </li>
              ))}
              {showCreate && (
                <li className="border-t border-border">
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => select(query)}
                    onMouseEnter={() => setActiveIndex(matches.length)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-foreground hover:bg-muted"
                  >
                    <PlusIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">
                      Buat baru: &quot;{query}&quot;
                    </span>
                  </button>
                </li>
              )}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export default function ItemForm({ itemCategories, item }: Props) {
  const router = useRouter();
  const isEdit = Boolean(item);

  const [form, setForm] = useState({
    name: item?.name ?? "",
    image_url: item?.image_url ?? "",
    item_category: item?.item_category ?? "",
    type: (item?.type ?? "consumable") as ItemType,
    base_unit: item?.base_unit ?? "pcs",
    purchase_unit: item?.purchase_unit ?? "",
    units_per_purchase: item?.units_per_purchase
      ? String(item.units_per_purchase)
      : "1",
    quantity_owned: item ? String(item.quantity_owned) : "0",
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  // A cancelled form must not leave its just-uploaded file behind. The
  // persisted photo is untouched (it is still referenced by the row).
  function discardUnsavedImage() {
    const url = form.image_url;
    if (!url || url === item?.image_url) return;
    const path = itemImagePath(url);
    if (path) void supabase.storage.from(ITEM_IMAGE_BUCKET).remove([path]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const units = parseItemUnits({
        base_unit: form.base_unit,
        purchase_unit: form.purchase_unit,
        units_per_purchase: form.purchase_unit
          ? form.units_per_purchase
          : "1",
      });
      if (!units.ok) {
        setError(units.error);
        return;
      }

      // Omit an empty image unless the item already has one, so saving on a
      // database that has not run the item-images migration still works.
      const imagePayload =
        form.image_url || item?.image_url
          ? { image_url: form.image_url || null }
          : {};
      const payload = {
        name: form.name,
        ...imagePayload,
        item_category: form.item_category,
        type: form.type,
        ...units.fields,
        quantity_owned: form.type === "rentable" ? Number(form.quantity_owned) : 0,
      };

      const res = await fetch("/api/admin/items", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isEdit ? { id: item!.id, ...payload } : payload),
      });

      if (!res.ok) {
        // Routes return JSON errors; a crashed server returns an HTML page
        // that .json() cannot parse — fall back to the status code.
        let message = `Gagal menyimpan item (HTTP ${res.status})`;
        try {
          const body = await res.json();
          if (body.error) message = body.error;
        } catch {
          // HTML error page — keep the generic message.
        }
        setError(message);
        return;
      }

      router.push("/admin/items");
      router.refresh();
    } catch (err) {
      // Network failure or any unexpected error — surface it instead of
      // leaving the button stuck with no feedback.
      setError(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan tak terduga saat menyimpan",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const activeHint =
    typeOptions.find((t) => t.value === form.type)?.hint ?? "";

  return (
    <Card className="p-6">
      <form onSubmit={handleSubmit} className="space-y-5">
        <Field>
          <FieldLabel htmlFor="nama-item">Nama Item</FieldLabel>
          <Input
            type="text"
            required
            placeholder="mis. Balon Latex, Arch Stand"
            value={form.name}
            onChange={(e) => update("name", e.target.value)}
            id="nama-item"
          />
        </Field>

        <Field>
          <FieldLabel>Foto Item (opsional)</FieldLabel>
          <ItemImageField
            value={form.image_url || null}
            onChange={(url) => update("image_url", url)}
            prefix={isEdit ? `items/${item!.id}` : "items/new"}
            label="Foto item"
            hint="Dipakai sebagai fallback saat varian belum punya foto sendiri."
          />
        </Field>

        <Field>
          <FieldLabel htmlFor="kategori-item">Kategori Item</FieldLabel>
          <CategoryCombobox
            suggestions={itemCategories}
            value={form.item_category}
            onChange={(value) => update("item_category", value)}
          />
          <p className="text-xs text-muted-foreground">
            Kategori item terpisah dari kategori produk — pilih yang sudah ada
            atau ketik baru.
          </p>
        </Field>

        <Field>
          <FieldLabel id="tipe-label">Tipe</FieldLabel>
          <ToggleGroup
            type="single"
            variant="outline"
            aria-labelledby="tipe-label"
            value={form.type}
            onValueChange={(value) => {
              if (value) update("type", value as ItemType);
            }}
            className="grid grid-cols-2"
          >
            {typeOptions.map((t) => (
              <ToggleGroupItem
                key={t.value}
                value={t.value}
                className="data-[state=on]:bg-primary data-[state=on]:text-primary-foreground"
              >
                {t.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <p className="text-xs text-muted-foreground">{activeHint}</p>
        </Field>

        <FieldGroup className="grid gap-5 sm:grid-cols-3">
          <Field>
            <FieldLabel htmlFor="satuan-stok">Satuan stok</FieldLabel>
            <Input
              type="text"
              required
              maxLength={12}
              value={form.base_unit}
              onChange={(e) => update("base_unit", e.target.value)}
              placeholder="pcs"
              id="satuan-stok"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="satuan-beli">Satuan beli (opsional)</FieldLabel>
            <Input
              type="text"
              maxLength={12}
              value={form.purchase_unit}
              onChange={(e) => {
                const value = e.target.value;
                setForm((f) => ({
                  ...f,
                  purchase_unit: value,
                  units_per_purchase: value.trim() ? f.units_per_purchase : "1",
                }));
              }}
              placeholder="bungkus"
              id="satuan-beli"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="isi-satuan-beli">Isi per satuan beli</FieldLabel>
            <Input
              type="number"
              min={1}
              step={1}
              required
              disabled={!form.purchase_unit.trim()}
              value={form.units_per_purchase}
              onChange={(e) => update("units_per_purchase", e.target.value)}
              className={form.purchase_unit.trim() ? "" : "bg-muted text-muted-foreground"}
              placeholder="mis. 50"
              id="isi-satuan-beli"
            />
          </Field>
        </FieldGroup>
        <p className="text-xs text-muted-foreground">
          Stok, resep, dan pemakaian dicatat dalam satuan stok. Satuan beli
          hanya dipakai saat membuat pesanan pembelian.
        </p>

        {form.type === "rentable" && (
          <Field>
            <FieldLabel htmlFor="quantity-owned">
              Quantity Owned ({form.base_unit.trim() || "unit"})
            </FieldLabel>
            <Input
              type="number"
              required
              min={0}
              value={form.quantity_owned}
              onChange={(e) => update("quantity_owned", e.target.value)}
              id="quantity-owned"
            />
            <p className="text-xs text-muted-foreground">
              Jumlah unit sewa utuh yang dimiliki, dalam satuan stok.
            </p>
          </Field>
        )}

        {error && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-border pt-5">
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              discardUnsavedImage();
              router.push("/admin/items");
            }}
          >
            Batal
          </Button>
          <Button type="submit" disabled={submitting}>
            <PlusIcon className="h-4 w-4" />
            {submitting ? "Menyimpan…" : isEdit ? "Simpan Perubahan" : "Simpan Item"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
