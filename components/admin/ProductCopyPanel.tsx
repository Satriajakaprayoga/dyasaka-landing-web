"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import type { ChecklistPhase } from "@/lib/types";
import { phaseOrder, phaseTitles } from "@/lib/checklist-phases";
import type { CopySourceProduct } from "./ProductCreateExtras";
import { Card, selectClass } from "./ui";
import { Button } from "@/components/ui/button";
import { FieldLabel } from "@/components/ui/field";

type ExistingItem = { id: string; item_variant_id: string };

type ExistingTemplate = { id: string; phase: string; label: string };

type SourceItemRow = {
  id: string;
  item_variant_id: string;
  parent_id: string | null;
  quantity: number;
  is_included: boolean;
  is_show_public: boolean;
};

type SourceTemplateRow = {
  id: string;
  phase: string;
  label: string;
  parent_id: string | null;
};

type CreatedItem = { id: string };

type CreatedTemplate = { id: string };

function templateKey(phase: string, label: string) {
  return `${phase}|${label.trim().toLowerCase()}`;
}

/**
 * Copy the package and checklist templates of another product into this
 * saved product. Rows are written through the existing admin API routes,
 * so the product pages refresh with real ids; variants and phase+label
 * pairs already present are skipped.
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
  const [sourceId, setSourceId] = useState("");
  const [copyPackage, setCopyPackage] = useState(true);
  const [copyChecklist, setCopyChecklist] = useState(true);
  const [busy, setBusy] = useState(false);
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
    if (!copyPackage && !copyChecklist) {
      setError("Pilih isi paket, template checklist, atau keduanya.");
      return;
    }

    setBusy(true);
    setError(null);
    setNote(null);

    let copiedItems = 0;
    let skippedItems = 0;
    let copiedTemplates = 0;
    let skippedTemplates = 0;

    try {
      let sourceItems: SourceItemRow[] = [];
      let sourceTemplates: SourceTemplateRow[] = [];

      if (copyPackage) {
        const { data, error: readError } = await supabase
          .from("product_items")
          .select(
            "id, item_variant_id, parent_id, quantity, is_included, is_show_public",
          )
          .eq("product_id", source.id);
        if (readError) throw new Error(readError.message);
        sourceItems = (data ?? []) as SourceItemRow[];
      }

      if (copyChecklist) {
        const { data, error: readError } = await supabase
          .from("product_checklist_templates")
          .select("id, phase, label, parent_id")
          .eq("product_id", source.id)
          .order("sort_order");
        if (readError) throw new Error(readError.message);
        sourceTemplates = (data ?? []) as SourceTemplateRow[];
      }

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

      for (const row of [...sourceItems].sort(
        (a, b) => parentsFirst(a) - parentsFirst(b),
      )) {
        const existingRowId = itemRowIdByVariant.get(row.item_variant_id);
        if (existingRowId) {
          itemRowIdBySourceId.set(row.id, existingRowId);
          skippedItems++;
          continue;
        }

        const parentId = row.parent_id
          ? (itemRowIdBySourceId.get(row.parent_id) ?? null)
          : null;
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
      }

      const newTemplates: { key: string; rowId: string }[] = [];
      const templateRowIdBySourceId = new Map<string, string>();

      for (const row of [...sourceTemplates].sort(
        (a, b) => parentsFirst(a) - parentsFirst(b),
      )) {
        const label = (row.label ?? "").trim().slice(0, 200);
        if (!label) continue;
        const phase = phaseOrder.includes(row.phase as ChecklistPhase)
          ? (row.phase as ChecklistPhase)
          : "stock_check";
        const key = templateKey(phase, label);
        const existingRowId = templateRowIdByKey.get(key);
        if (existingRowId) {
          templateRowIdBySourceId.set(row.id, existingRowId);
          skippedTemplates++;
          continue;
        }

        const parentId = row.parent_id
          ? (templateRowIdBySourceId.get(row.parent_id) ?? null)
          : null;
        const created = await postJson<{ template: CreatedTemplate }>(
          "/api/admin/product-checklist-templates",
          { product_id: productId, phase, label, parent_id: parentId },
        );

        templateRowIdBySourceId.set(row.id, created.template.id);
        templateRowIdByKey.set(key, created.template.id);
        newTemplates.push({ key, rowId: created.template.id });
        copiedTemplates++;
      }

      if (newItems.length > 0) {
        setAddedItems((current) => [...current, ...newItems]);
      }
      if (newTemplates.length > 0) {
        setAddedTemplates((current) => [...current, ...newTemplates]);
      }
      if (copiedItems + copiedTemplates > 0) router.refresh();

      const skipped = skippedItems + skippedTemplates;
      if (copiedItems + copiedTemplates === 0) {
        setNote("Tidak ada baris baru — semuanya sudah ada di produk ini.");
      } else {
        const parts: string[] = [];
        if (copyPackage) parts.push(`${copiedItems} item paket`);
        if (copyChecklist) parts.push(`${copiedTemplates} baris checklist`);
        setNote(
          `${parts.join(" dan ")} disalin dari ${source.name}.` +
            (skipped > 0
              ? ` ${skipped} baris dilewati karena sudah ada.`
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

  return (
    <Card className="space-y-3 p-5">
      <div>
        <h2 className="text-lg font-semibold text-foreground">
          Salin dari Produk Lain (opsional)
        </h2>
        <p className="text-sm text-muted-foreground">
          Ambil isi paket dan template checklist dari produk lain lalu
          tambahkan ke produk ini. Baris yang sudah ada dilewati, jadi
          menyalin tidak membuat duplikat.
        </p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <FieldLabel htmlFor="copy-source-product-edit">
            Produk sumber
          </FieldLabel>
          <select
            id="copy-source-product-edit"
            value={sourceId}
            disabled={busy}
            onChange={(e) => {
              setSourceId(e.target.value);
              setNote(null);
              setError(null);
            }}
            className={selectClass}
          >
            <option value="">Pilih produk…</option>
            {copySources.map((source) => (
              <option key={source.id} value={source.id}>
                {source.name}
              </option>
            ))}
          </select>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={!sourceId || busy || (!copyPackage && !copyChecklist)}
          onClick={copyFromProduct}
        >
          {busy ? "Menyalin…" : "Salin ke produk ini"}
        </Button>
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={copyPackage}
            onChange={(e) => setCopyPackage(e.target.checked)}
            className="size-3.5 rounded-sm border-input"
          />
          Isi paket
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={copyChecklist}
            onChange={(e) => setCopyChecklist(e.target.checked)}
            className="size-3.5 rounded-sm border-input"
          />
          Template checklist
        </label>
      </div>
      {error && (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {note && <p className="text-xs font-medium text-pink-600">{note}</p>}
    </Card>
  );
}
