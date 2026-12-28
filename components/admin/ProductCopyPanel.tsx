"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import type { ChecklistPhase } from "@/lib/types";
import { phaseOrder, phaseTitles } from "@/lib/checklist-phases";
import { Card } from "./ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CheckIcon, ChevronDownIcon, SearchIcon } from "./icons";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CopyIcon, Loader2Icon } from "lucide-react";
import { cn } from "@/lib/utils";

export type CopySourceProduct = { id: string; name: string; category: string };

type ExistingItem = { id: string; item_variant_id: string };

type ExistingTemplate = { id: string; phase: string; label: string };

type SourceVariant = {
  color: string | null;
  size: string | null;
  items: { name: string; base_unit: string } | null;
} | null;

type SourceItemRow = {
  id: string;
  item_variant_id: string;
  parent_id: string | null;
  quantity: number;
  is_included: boolean;
  is_show_public: boolean;
  item_variants?: SourceVariant;
};

type SourceTemplateRow = {
  id: string;
  phase: string;
  label: string;
  parent_id: string | null;
};

type CreatedItem = { id: string };

type CreatedTemplate = { id: string };

type PreviewState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; items: SourceItemRow[]; templates: SourceTemplateRow[] };

function templateKey(phase: string, label: string) {
  return `${phase}|${label.trim().toLowerCase()}`;
}

function itemLabel(row: SourceItemRow) {
  const name = row.item_variants?.items?.name ?? "Item";
  const details = [row.item_variants?.color, row.item_variants?.size]
    .filter(Boolean)
    .join(", ");
  return details ? `${name} (${details})` : name;
}

/** Top-level rows first, each followed by its sub-items (one level). */
function orderRows<T extends { id: string; parent_id: string | null }>(
  rows: T[],
): { row: T; depth: number }[] {
  const roots = rows.filter(
    (row) =>
      row.parent_id === null || !rows.some((p) => p.id === row.parent_id),
  );
  const ordered: { row: T; depth: number }[] = [];
  for (const root of roots) {
    ordered.push({ row: root, depth: 0 });
    for (const child of rows.filter((row) => row.parent_id === root.id)) {
      ordered.push({ row: child, depth: 1 });
    }
  }
  return ordered;
}

type TemplateGroup = {
  phase: string;
  title: string;
  rows: SourceTemplateRow[];
};

/** Group checklist rows by phase, in the fixed phase order. */
function groupTemplatesByPhase(rows: SourceTemplateRow[]): TemplateGroup[] {
  const groups = new Map<string, SourceTemplateRow[]>();
  for (const row of rows) {
    const phase = phaseOrder.includes(row.phase as ChecklistPhase)
      ? row.phase
      : "stock_check";
    const bucket = groups.get(phase);
    if (bucket) bucket.push(row);
    else groups.set(phase, [row]);
  }
  return phaseOrder
    .filter((phase) => groups.has(phase))
    .map((phase) => ({
      phase,
      title: phaseTitles[phase],
      rows: groups.get(phase)!,
    }));
}

// ---------- Product picker (category first, then searchable product) ----------

function ProductPicker({
  products,
  value,
  disabled,
  onSelect,
}: {
  products: CopySourceProduct[];
  value: string;
  disabled: boolean;
  onSelect: (id: string) => void;
}) {
  const categories = new Map<string, CopySourceProduct[]>();
  for (const product of products) {
    const list = categories.get(product.category) ?? [];
    list.push(product);
    categories.set(product.category, list);
  }
  const categoryNames = [...categories.keys()].sort((a, b) =>
    a.localeCompare(b, "id"),
  );

  const selected = products.find((product) => product.id === value) ?? null;
  const [category, setCategory] = useState(selected?.category ?? "");
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [categoryQuery, setCategoryQuery] = useState("");
  const [productQuery, setProductQuery] = useState("");

  const categoryNeedle = categoryQuery.trim().toLowerCase();
  const filteredCategories = categoryNeedle
    ? categoryNames.filter((name) =>
        name.toLowerCase().includes(categoryNeedle),
      )
    : categoryNames;
  const categoryList = filteredCategories.slice(0, 50);
  const categoryProducts = categories.get(category) ?? [];
  const productNeedle = productQuery.trim().toLowerCase();
  const filteredProducts = productNeedle
    ? categoryProducts.filter((product) =>
        product.name.toLowerCase().includes(productNeedle),
      )
    : categoryProducts;

  function chooseCategory(name: string) {
    setCategory(name);
    setCategoryOpen(false);
    setCategoryQuery("");
    setProductQuery("");
    if (selected && selected.category !== name) {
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
                disabled={disabled}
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
                        disabled={disabled}
                        onClick={() => chooseCategory(name)}
                        aria-pressed={isCurrent}
                        className={
                          "flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-sm transition hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-50 " +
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
                          {categories.get(name)?.length ?? 0} produk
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
                disabled={disabled}
                onClick={() => {
                  setCategoryOpen(false);
                  setCategoryQuery("");
                }}
                className="w-full border-t border-border px-3 py-2 text-left text-xs font-medium text-muted-foreground transition hover:bg-muted/40 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Tutup tanpa mengganti
              </button>
            )}
          </>
        ) : (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setCategoryOpen(true)}
            aria-label="Ganti kategori"
            className="flex h-9 w-full items-center justify-between gap-2 px-3 text-left text-sm text-foreground transition hover:bg-muted/40 disabled:cursor-not-allowed disabled:opacity-50"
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
                disabled={disabled}
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  if (filteredProducts[0]) onSelect(filteredProducts[0].id);
                }}
                placeholder={`Cari nama produk di ${category}…`}
                aria-label="Cari produk"
                className="h-9 pl-8"
              />
            </div>
          </div>
          <ul className="max-h-56 overflow-y-auto p-1.5">
            {filteredProducts.length === 0 ? (
              <li className="px-3 py-6 text-center text-sm text-muted-foreground">
                Tidak ada produk yang cocok dengan “{productQuery.trim()}”.
              </li>
            ) : (
              filteredProducts.slice(0, 50).map((product) => {
                const isSelected = product.id === value;
                return (
                  <li key={product.id}>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onSelect(product.id)}
                      aria-pressed={isSelected}
                      className={
                        "flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-sm transition hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-50 " +
                        (isSelected ? "bg-muted/60 font-medium" : "")
                      }
                    >
                      <span className="min-w-0 truncate text-foreground">
                        {product.name}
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
            {filteredProducts.length > 50
              ? `Menampilkan 50 dari ${filteredProducts.length} produk — ketik untuk mempersempit`
              : productNeedle
                ? `${filteredProducts.length} produk cocok`
                : `${filteredProducts.length} produk`}
          </p>
        </div>
      )}
    </div>
  );
}

/**
 * Copy the package and checklist templates of another product into this
 * saved product. The flow lives in a modal, shows what the source product
 * contains before copying, and skips variants and phase+label pairs that
 * already exist on this product.
 */
export default function ProductCopyPanel({
  productId,
  existingItems,
  existingTemplates,
  copySources,
}: {
  productId: string;
  existingItems: ExistingItem[];
  existingTemplates: ExistingTemplate[];
  copySources: CopySourceProduct[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sourceId, setSourceId] = useState("");
  const [preview, setPreview] = useState<PreviewState>({ status: "idle" });
  const previewRequest = useRef(0);
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(
    new Set(),
  );
  const [selectedTemplateIds, setSelectedTemplateIds] = useState<Set<string>>(
    new Set(),
  );
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // Rows added by a previous click, so a second copy in the same visit
  // dedupes against them before the refreshed server props arrive.
  const [addedItems, setAddedItems] = useState<
    { variantId: string; rowId: string }[]
  >([]);
  const [addedTemplates, setAddedTemplates] = useState<
    { key: string; rowId: string }[]
  >([]);

  if (copySources.length === 0) return null;

  function resetDialog() {
    previewRequest.current += 1;
    setSourceId("");
    setPreview({ status: "idle" });
    setSelectedItemIds(new Set());
    setSelectedTemplateIds(new Set());
    setProgress({ done: 0, total: 0 });
    setError(null);
    setNote(null);
  }

  function handleOpenChange(next: boolean) {
    if (busy) return;
    if (next) {
      resetDialog();
      setOpen(true);
    } else {
      setOpen(false);
      resetDialog();
    }
  }

  async function loadPreview(id: string) {
    const token = ++previewRequest.current;

    if (!id) {
      setPreview({ status: "idle" });
      setSelectedItemIds(new Set());
      setSelectedTemplateIds(new Set());
      return;
    }

    setPreview({ status: "loading" });
    setError(null);
    setNote(null);

    const [itemsRes, templatesRes] = await Promise.all([
      supabase
        .from("product_items")
        .select(
          "id, item_variant_id, parent_id, quantity, is_included, is_show_public, item_variants(color, size, items(name, base_unit))",
        )
        .eq("product_id", id),
      supabase
        .from("product_checklist_templates")
        .select("id, phase, label, parent_id")
        .eq("product_id", id)
        .order("sort_order"),
    ]);

    if (token !== previewRequest.current) return;

    const readError = itemsRes.error ?? templatesRes.error;
    if (readError) {
      setPreview({
        status: "error",
        message: `Gagal memuat isi produk: ${readError.message}`,
      });
      return;
    }

    const items = (itemsRes.data ?? []) as unknown as SourceItemRow[];
    const templates = (templatesRes.data ??
      []) as unknown as SourceTemplateRow[];

    setPreview({ status: "ready", items, templates });
    // Every item and checklist row starts checked; the admin can untick
    // any row before copying.
    setSelectedItemIds(new Set(items.map((row) => row.id)));
    setSelectedTemplateIds(new Set(templates.map((row) => row.id)));
  }

  async function postJson<T>(url: string, body: unknown): Promise<T> {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as {
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error ?? "Gagal menyalin dari produk lain.");
    }
    return data as T;
  }

  async function copyFromProduct() {
    const source = copySources.find((item) => item.id === sourceId);
    if (!source) return;
    if (selectedItemIds.size === 0 && selectedTemplateIds.size === 0) {
      setError("Pilih minimal satu item paket atau checklist.");
      return;
    }

    setBusy(true);
    setProgress({ done: 0, total: 0 });
    setError(null);
    setNote(null);

    let copiedItems = 0;
    let skippedItems = 0;
    let failedItems = 0;
    let copiedTemplates = 0;
    let skippedTemplates = 0;
    let failedTemplates = 0;
    let firstError: string | null = null;

    try {
      let sourceItems: SourceItemRow[] = [];
      let sourceTemplates: SourceTemplateRow[] = [];

      if (selectedItemIds.size > 0) {
        const { data, error: readError } = await supabase
          .from("product_items")
          .select(
            "id, item_variant_id, parent_id, quantity, is_included, is_show_public",
          )
          .eq("product_id", source.id);
        if (readError) throw new Error(readError.message);
        sourceItems = ((data ?? []) as SourceItemRow[]).filter((row) =>
          selectedItemIds.has(row.id),
        );
      }

      if (selectedTemplateIds.size > 0) {
        const { data, error: readError } = await supabase
          .from("product_checklist_templates")
          .select("id, phase, label, parent_id")
          .eq("product_id", source.id)
          .order("sort_order");
        if (readError) throw new Error(readError.message);
        sourceTemplates = ((data ?? []) as SourceTemplateRow[]).filter((row) =>
          selectedTemplateIds.has(row.id),
        );
      }

      // Rows are sent one by one, so progress counts every row handled
      // (copied, skipped, or ignored).
      const totalToProcess = sourceItems.length + sourceTemplates.length;
      let processed = 0;
      setProgress({ done: 0, total: totalToProcess });
      const tick = () => {
        processed += 1;
        setProgress({ done: processed, total: totalToProcess });
      };

      const parentsFirst = <T extends { parent_id: string | null }>(row: T) =>
        row.parent_id === null ? 0 : 1;

      // Saved rows of this product, plus rows copied earlier in this
      // visit, so a sub-item can attach to (or skip) an existing row.
      const itemRowIdByVariant = new Map<string, string>();
      for (const row of existingItems) {
        itemRowIdByVariant.set(row.item_variant_id, row.id);
      }
      for (const row of addedItems) {
        if (!itemRowIdByVariant.has(row.variantId)) {
          itemRowIdByVariant.set(row.variantId, row.rowId);
        }
      }

      const templateRowIdByKey = new Map<string, string>();
      for (const row of existingTemplates) {
        templateRowIdByKey.set(templateKey(row.phase, row.label), row.id);
      }
      for (const row of addedTemplates) {
        if (!templateRowIdByKey.has(row.key)) {
          templateRowIdByKey.set(row.key, row.rowId);
        }
      }

      const newItems: { variantId: string; rowId: string }[] = [];
      const itemRowIdBySourceId = new Map<string, string>();
      const failedItemSourceIds = new Set<string>();

      for (const row of [...sourceItems].sort(
        (a, b) => parentsFirst(a) - parentsFirst(b),
      )) {
        // A sub-item cannot be saved when its parent failed.
        if (row.parent_id && failedItemSourceIds.has(row.parent_id)) {
          failedItemSourceIds.add(row.id);
          failedItems++;
          tick();
          continue;
        }

        const existingRowId = itemRowIdByVariant.get(row.item_variant_id);
        if (existingRowId) {
          itemRowIdBySourceId.set(row.id, existingRowId);
          skippedItems++;
          tick();
          continue;
        }

        const parentId = row.parent_id
          ? (itemRowIdBySourceId.get(row.parent_id) ?? null)
          : null;
        try {
          const created = await postJson<{ product_item: CreatedItem }>(
            "/api/admin/product-items",
            {
              product_id: productId,
              item_variant_id: row.item_variant_id,
              quantity: Math.max(1, Math.floor(Number(row.quantity) || 1)),
              is_included: row.is_included,
              is_show_public: row.is_show_public,
              parent_id: parentId,
            },
          );

          itemRowIdBySourceId.set(row.id, created.product_item.id);
          itemRowIdByVariant.set(row.item_variant_id, created.product_item.id);
          newItems.push({
            variantId: row.item_variant_id,
            rowId: created.product_item.id,
          });
          copiedItems++;
        } catch (err) {
          // Keep going with the remaining rows so one failure does not
          // stop the whole copy.
          failedItemSourceIds.add(row.id);
          failedItems++;
          if (!firstError) {
            firstError =
              err instanceof Error ? err.message : "Gagal menyalin item paket.";
          }
        }
        tick();
      }

      const newTemplates: { key: string; rowId: string }[] = [];
      const templateRowIdBySourceId = new Map<string, string>();
      const failedTemplateSourceIds = new Set<string>();

      for (const row of [...sourceTemplates].sort(
        (a, b) => parentsFirst(a) - parentsFirst(b),
      )) {
        const label = (row.label ?? "").trim().slice(0, 200);
        if (!label) {
          tick();
          continue;
        }
        // A sub-item cannot be saved when its parent failed.
        if (row.parent_id && failedTemplateSourceIds.has(row.parent_id)) {
          failedTemplateSourceIds.add(row.id);
          failedTemplates++;
          tick();
          continue;
        }
        const phase = phaseOrder.includes(row.phase as ChecklistPhase)
          ? (row.phase as ChecklistPhase)
          : "stock_check";
        const key = templateKey(phase, label);
        const existingRowId = templateRowIdByKey.get(key);
        if (existingRowId) {
          templateRowIdBySourceId.set(row.id, existingRowId);
          skippedTemplates++;
          tick();
          continue;
        }

        const parentId = row.parent_id
          ? (templateRowIdBySourceId.get(row.parent_id) ?? null)
          : null;
        try {
          const created = await postJson<{ template: CreatedTemplate }>(
            "/api/admin/product-checklist-templates",
            { product_id: productId, phase, label, parent_id: parentId },
          );

          templateRowIdBySourceId.set(row.id, created.template.id);
          templateRowIdByKey.set(key, created.template.id);
          newTemplates.push({ key, rowId: created.template.id });
          copiedTemplates++;
        } catch (err) {
          failedTemplateSourceIds.add(row.id);
          failedTemplates++;
          if (!firstError) {
            firstError =
              err instanceof Error
                ? err.message
                : "Gagal menyalin template checklist.";
          }
        }
        tick();
      }

      if (newItems.length > 0) {
        setAddedItems((current) => [...current, ...newItems]);
      }
      if (newTemplates.length > 0) {
        setAddedTemplates((current) => [...current, ...newTemplates]);
      }
      if (copiedItems + copiedTemplates > 0) router.refresh();

      const skipped = skippedItems + skippedTemplates;
      const failed = failedItems + failedTemplates;
      if (copiedItems + copiedTemplates === 0 && failed === 0) {
        setNote("Tidak ada baris baru — semuanya sudah ada di produk ini.");
      } else if (copiedItems + copiedTemplates === 0) {
        // Nothing saved; the error message below explains why.
      } else {
        const parts: string[] = [];
        if (selectedItemIds.size > 0) {
          parts.push(`${copiedItems} item paket`);
        }
        if (selectedTemplateIds.size > 0) {
          parts.push(`${copiedTemplates} baris checklist`);
        }
        setNote(
          `${parts.join(" dan ")} disalin dari ${source.name}.` +
            (skipped > 0
              ? ` ${skipped} baris dilewati karena sudah ada.`
              : "") +
            (failed > 0
              ? ""
              : " Semua sudah tersimpan. Tekan Tutup untuk menutup."),
        );
      }
      if (failed > 0) {
        setError(
          `${failed} baris gagal disalin` +
            (firstError ? `: ${firstError}` : ".") +
            (copiedItems + copiedTemplates > 0
              ? ` ${copiedItems} item paket dan ${copiedTemplates} baris checklist tetap tersimpan.`
              : ""),
        );
      }
    } catch (err) {
      if (copiedItems + copiedTemplates > 0) router.refresh();
      const message =
        err instanceof Error
          ? err.message
          : "Gagal menyalin dari produk lain.";
      setError(
        copiedItems + copiedTemplates > 0
          ? `${message} ${copiedItems} item paket dan ${copiedTemplates} baris checklist sudah tersimpan.`
          : message,
      );
    } finally {
      setBusy(false);
    }
  }

  const previewItems = preview.status === "ready" ? preview.items : [];
  const previewTemplates = preview.status === "ready" ? preview.templates : [];
  const sourceEmpty =
    preview.status === "ready" &&
    previewItems.length === 0 &&
    previewTemplates.length === 0;
  const orderedItems = orderRows(previewItems);
  const itemsSelectedCount = previewItems.filter((row) =>
    selectedItemIds.has(row.id),
  ).length;
  const allItemsSelected =
    previewItems.length > 0 && itemsSelectedCount === previewItems.length;
  const templateGroups = groupTemplatesByPhase(previewTemplates);
  const templatesSelectedCount = previewTemplates.filter((row) =>
    selectedTemplateIds.has(row.id),
  ).length;
  const allTemplatesSelected =
    previewTemplates.length > 0 &&
    templatesSelectedCount === previewTemplates.length;

  function toggleItem(rowId: string, checked: boolean) {
    setSelectedItemIds((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(rowId);
      } else {
        next.delete(rowId);
        // Unticking a parent also unticks its sub-items.
        for (const row of previewItems) {
          if (row.parent_id === rowId) next.delete(row.id);
        }
      }
      return next;
    });
  }

  function toggleAllItems(checked: boolean) {
    setSelectedItemIds(
      checked ? new Set(previewItems.map((row) => row.id)) : new Set(),
    );
  }

  function toggleTemplate(rowId: string, checked: boolean) {
    setSelectedTemplateIds((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(rowId);
      } else {
        next.delete(rowId);
        // Unticking a parent also unticks its sub-items.
        for (const row of previewTemplates) {
          if (row.parent_id === rowId) next.delete(row.id);
        }
      }
      return next;
    });
  }

  function toggleAllTemplates(checked: boolean) {
    setSelectedTemplateIds(
      checked ? new Set(previewTemplates.map((row) => row.id)) : new Set(),
    );
  }

  const percent =
    progress.total > 0
      ? Math.min(100, Math.round((progress.done / progress.total) * 100))
      : 0;

  const canCopy =
    !busy &&
    Boolean(sourceId) &&
    preview.status === "ready" &&
    !sourceEmpty &&
    (selectedItemIds.size > 0 || selectedTemplateIds.size > 0);

  return (
    <>
      <Card className="p-0">
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-pink-500/10 text-pink-600 dark:text-pink-400">
              <CopyIcon className="h-5 w-5" />
            </span>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  Salin dari Produk Lain
                </h2>
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Opsional
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                Ambil isi paket atau template checklist dari produk lain.
                Baris yang sudah ada tidak diduplikat.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => handleOpenChange(true)}
            className="w-full shrink-0 sm:w-auto"
          >
            <CopyIcon className="h-4 w-4" />
            Pilih Produk Sumber
          </Button>
        </div>
      </Card>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-w-[calc(100%-2rem)] gap-0 p-0 sm:max-w-xl">
          <DialogHeader className="border-b border-border px-5 pb-4 pr-12 pt-5">
            <DialogTitle>Salin dari Produk Lain</DialogTitle>
            <DialogDescription>
              Ambil isi paket atau template checklist dari produk lain ke
              produk ini. Baris yang sudah ada akan dilewati.
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[60dvh] space-y-5 overflow-y-auto px-5 py-4">
            <section className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-pink-500/10 text-[11px] font-semibold text-pink-600 dark:text-pink-400">
                  1
                </span>
                <h3 className="text-sm font-medium text-foreground">
                  Pilih Produk Sumber
                </h3>
              </div>
              <div className="space-y-2">
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-foreground">
                    Kategori lalu nama produk
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Pilih kategori dulu untuk mempersempit daftar produk.
                  </p>
                </div>
                <ProductPicker
                  products={copySources}
                  value={sourceId}
                  disabled={busy}
                  onSelect={(id) => {
                    setSourceId(id);
                    void loadPreview(id);
                  }}
                />
                <p className="text-xs text-muted-foreground">
                  Isi produk yang dipilih akan tampil di bawah sebelum
                  disalin.
                </p>
              </div>

              {preview.status === "loading" && (
                <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-4 text-sm text-muted-foreground">
                  <Loader2Icon className="h-4 w-4 animate-spin" />
                  Memuat isi produk…
                </div>
              )}

              {preview.status === "error" && (
                <p
                  role="alert"
                  className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                >
                  {preview.message}
                </p>
              )}

              {preview.status === "ready" && (
                <div className="overflow-hidden rounded-lg border border-border">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Isi produk sumber
                    </p>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {previewItems.length} item · {previewTemplates.length}{" "}
                      checklist
                    </span>
                  </div>

                  <div className="divide-y divide-border">
                    <div className="space-y-2 p-3">
                      <p className="text-sm font-medium text-foreground">
                        Isi paket{" "}
                        <span className="text-xs font-normal text-muted-foreground">
                          ({previewItems.length} item)
                        </span>
                      </p>
                      {previewItems.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Produk ini belum punya isi paket.
                        </p>
                      ) : (
                        <ul className="space-y-1.5">
                          {orderRows(previewItems).map(({ row, depth }) => (
                            <li
                              key={row.id}
                              className={cn(
                                "flex items-start justify-between gap-2 text-sm",
                                depth > 0 && "pl-4",
                              )}
                            >
                              <span className="min-w-0 break-words text-foreground">
                                {depth > 0 && (
                                  <span
                                    aria-hidden
                                    className="mr-1 text-muted-foreground"
                                  >
                                    ↳
                                  </span>
                                )}
                                {itemLabel(row)}
                              </span>
                              <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">
                                {row.quantity}{" "}
                                {row.item_variants?.items?.base_unit ?? "unit"}
                                {" · "}
                                {row.is_included ? "Termasuk" : "Add-on"}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="space-y-2 p-3">
                      <p className="text-sm font-medium text-foreground">
                        Template checklist{" "}
                        <span className="text-xs font-normal text-muted-foreground">
                          ({previewTemplates.length} baris)
                        </span>
                      </p>
                      {previewTemplates.length === 0 ? (
                        <p className="text-xs text-muted-foreground">
                          Produk ini belum punya template checklist.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {templateGroups.map((group) => (
                            <div key={group.phase} className="space-y-1.5">
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                {group.title}
                              </p>
                              <ul className="space-y-1.5">
                                {orderRows(group.rows).map(({ row, depth }) => (
                                  <li
                                    key={row.id}
                                    className={cn(
                                      "flex items-start gap-1.5 text-sm",
                                      depth > 0 && "pl-4",
                                    )}
                                  >
                                    {depth > 0 && (
                                      <span
                                        aria-hidden
                                        className="text-muted-foreground"
                                      >
                                        ↳
                                      </span>
                                    )}
                                    <span className="min-w-0 break-words text-foreground">
                                      {row.label}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </section>

            {preview.status === "ready" && !sourceEmpty && (
              <section className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-pink-500/10 text-[11px] font-semibold text-pink-600 dark:text-pink-400">
                    2
                  </span>
                  <h3 className="text-sm font-medium text-foreground">
                    Pilih yang Disalin
                  </h3>
                </div>
                <p className="text-xs text-muted-foreground">
                  Centang item paket dan checklist yang ingin disalin. Bisa
                  dipilih satu per satu.
                </p>

                {previewItems.length > 0 && (
                  <div className="overflow-hidden rounded-xl border border-border">
                    <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-2">
                      <label className="flex items-center gap-2 text-sm font-medium text-foreground">
                        <input
                          type="checkbox"
                          checked={allItemsSelected}
                          disabled={busy}
                          onChange={(e) => toggleAllItems(e.target.checked)}
                          className="accent-pink-600"
                        />
                        Isi paket
                        <span className="text-xs font-normal tabular-nums text-muted-foreground">
                          ({itemsSelectedCount}/{previewItems.length})
                        </span>
                      </label>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => toggleAllItems(!allItemsSelected)}
                        className="text-xs font-medium text-pink-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50 dark:text-pink-400"
                      >
                        {allItemsSelected ? "Kosongkan" : "Pilih semua"}
                      </button>
                    </div>
                    <ul className="divide-y divide-border">
                      {orderedItems.map(({ row, depth }) => {
                        const parentUnchecked =
                          row.parent_id !== null &&
                          previewItems.some((p) => p.id === row.parent_id) &&
                          !selectedItemIds.has(row.parent_id);
                        const checked =
                          selectedItemIds.has(row.id) && !parentUnchecked;
                        return (
                          <li key={row.id}>
                            <label
                              className={cn(
                                "flex items-start gap-2.5 px-3 py-2 text-sm",
                                depth > 0 && "pl-7",
                                parentUnchecked || busy
                                  ? "cursor-not-allowed opacity-60"
                                  : "cursor-pointer hover:bg-muted/40",
                              )}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={busy || parentUnchecked}
                                onChange={(e) =>
                                  toggleItem(row.id, e.target.checked)
                                }
                                className="mt-0.5 accent-pink-600"
                              />
                              <span className="min-w-0 flex-1 break-words text-foreground">
                                {depth > 0 && (
                                  <span
                                    aria-hidden
                                    className="mr-1 text-muted-foreground"
                                  >
                                    ↳
                                  </span>
                                )}
                                {itemLabel(row)}
                              </span>
                              <span className="shrink-0 whitespace-nowrap text-xs text-muted-foreground">
                                {row.quantity}{" "}
                                {row.item_variants?.items?.base_unit ?? "unit"}
                                {" · "}
                                {row.is_included ? "Termasuk" : "Add-on"}
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {previewTemplates.length > 0 && (
                  <div className="overflow-hidden rounded-xl border border-border">
                    <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-2">
                      <label className="flex items-center gap-2 text-sm font-medium text-foreground">
                        <input
                          type="checkbox"
                          checked={allTemplatesSelected}
                          disabled={busy}
                          onChange={(e) => toggleAllTemplates(e.target.checked)}
                          className="accent-pink-600"
                        />
                        Template checklist
                        <span className="text-xs font-normal tabular-nums text-muted-foreground">
                          ({templatesSelectedCount}/{previewTemplates.length})
                        </span>
                      </label>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          toggleAllTemplates(!allTemplatesSelected)
                        }
                        className="text-xs font-medium text-pink-600 hover:underline disabled:cursor-not-allowed disabled:opacity-50 dark:text-pink-400"
                      >
                        {allTemplatesSelected ? "Kosongkan" : "Pilih semua"}
                      </button>
                    </div>
                    <ul className="divide-y divide-border">
                      {templateGroups.map((group) => (
                        <li key={group.phase}>
                          <p className="bg-muted/20 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                            {group.title}
                          </p>
                          <ul className="divide-y divide-border">
                            {orderRows(group.rows).map(({ row, depth }) => {
                              const parentUnchecked =
                                row.parent_id !== null &&
                                previewTemplates.some(
                                  (p) => p.id === row.parent_id,
                                ) &&
                                !selectedTemplateIds.has(row.parent_id);
                              const checked =
                                selectedTemplateIds.has(row.id) &&
                                !parentUnchecked;
                              return (
                                <li key={row.id}>
                                  <label
                                    className={cn(
                                      "flex items-start gap-2.5 px-3 py-2 text-sm",
                                      depth > 0 && "pl-7",
                                      parentUnchecked || busy
                                        ? "cursor-not-allowed opacity-60"
                                        : "cursor-pointer hover:bg-muted/40",
                                    )}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      disabled={busy || parentUnchecked}
                                      onChange={(e) =>
                                        toggleTemplate(row.id, e.target.checked)
                                      }
                                      className="mt-0.5 accent-pink-600"
                                    />
                                    <span className="min-w-0 flex-1 break-words text-foreground">
                                      {depth > 0 && (
                                        <span
                                          aria-hidden
                                          className="mr-1 text-muted-foreground"
                                        >
                                          ↳
                                        </span>
                                      )}
                                      {row.label}
                                    </span>
                                  </label>
                                </li>
                              );
                            })}
                          </ul>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            )}

            {sourceEmpty && (
              <p className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
                Produk sumber belum punya isi paket maupun template checklist.
                Pilih produk lain.
              </p>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
              >
                {error}
              </p>
            )}
            {note && (
              <p
                role="status"
                className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-400"
              >
                <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {note}
              </p>
            )}
          </div>

          {busy && (
            <div className="space-y-2 border-t border-border px-5 py-3">
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                <span>
                  {progress.total > 0
                    ? `Menyalin ${progress.done} dari ${progress.total} baris…`
                    : "Menyiapkan data…"}
                </span>
                <span className="tabular-nums text-foreground">
                  {percent}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Progres menyalin"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent}
                className="h-2 w-full overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full bg-pink-500 transition-[width] duration-200"
                  style={{ width: `${percent}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 border-t border-border bg-muted/50 px-5 py-3 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={busy}
              className="sm:min-w-[88px]"
            >
              {note ? "Tutup" : "Batal"}
            </Button>
            <Button
              type="button"
              disabled={!canCopy}
              onClick={copyFromProduct}
              className="sm:min-w-[160px]"
            >
              {busy ? (
                <Loader2Icon className="h-4 w-4 animate-spin" />
              ) : (
                <CopyIcon className="h-4 w-4" />
              )}
              {busy ? "Menyalin…" : "Salin ke Produk Ini"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
