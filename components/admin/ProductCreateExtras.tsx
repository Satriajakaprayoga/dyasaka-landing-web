"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import type { ChecklistPhase } from "@/lib/types";
import { phaseOrder, phaseTitles } from "@/lib/checklist-phases";
import type { RecipeCatalogItem } from "./RecipePanel";
import { Card, formatRupiah, selectClass } from "./ui";
import { PencilIcon, PlusIcon, TrashIcon } from "./icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FieldLabel } from "@/components/ui/field";

export type RecipeDraftRow = {
  key: string;
  /** Key of the parent draft row; null = top-level package item. */
  parentKey: string | null;
  item_variant_id: string;
  quantity: string;
  is_included: boolean;
  is_show_public: boolean;
};

export type TemplateDraftRow = {
  key: string;
  /** Key of the parent draft row; null = top-level checklist row. */
  parentKey: string | null;
  phase: ChecklistPhase;
  label: string;
};

/** A saved product offered as a copy source on the create form. */
export type CopySourceProduct = { id: string; name: string };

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

type RecipeChildForm = {
  parentKey: string;
  /** Existing child being edited; null when adding a new sub-item. */
  key: string | null;
  item_variant_id: string;
  quantity: string;
  is_included: boolean;
  is_show_public: boolean;
};

type TemplateChildForm = {
  parentKey: string;
  key: string | null;
  label: string;
};

function variantLabel(itemName: string, color: string | null, size: string | null) {
  const detail = [color, size].filter(Boolean).join(", ");
  return detail ? `${itemName} (${detail})` : itemName;
}

function newKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : String(Math.random());
}

export function emptyRecipeRow(parentKey: string | null = null): RecipeDraftRow {
  return {
    key: newKey(),
    parentKey,
    item_variant_id: "",
    quantity: "1",
    is_included: true,
    is_show_public: true,
  };
}

export function emptyTemplateRow(
  phase: ChecklistPhase = "stock_check",
  parentKey: string | null = null,
): TemplateDraftRow {
  return { key: newKey(), parentKey, phase, label: "" };
}

/**
 * Display order: every top-level row followed by its sub-items. A row
 * whose parent was removed is treated as top-level, so drafts never
 * lose rows just because their parent disappeared.
 */
export function orderDraftRows<
  T extends { key: string; parentKey: string | null },
>(rows: T[]): { row: T; depth: number }[] {
  const roots = rows.filter(
    (row) =>
      row.parentKey === null ||
      !rows.some((possibleParent) => possibleParent.key === row.parentKey),
  );

  const ordered: { row: T; depth: number }[] = [];
  for (const root of roots) {
    ordered.push({ row: root, depth: 0 });
    for (const child of rows.filter((row) => row.parentKey === root.key)) {
      ordered.push({ row: child, depth: 1 });
    }
  }
  return ordered;
}

/**
 * Draft editors shown only while creating a product. Rows live in the
 * parent form's state and are inserted by the products API right after
 * the product row (and therefore its id) exists. Both sections are
 * optional; rows may be nested one level.
 */
export default function ProductCreateExtras({
  catalog,
  copySources,
  recipe,
  templates,
  onRecipeChange,
  onTemplatesChange,
}: {
  catalog: RecipeCatalogItem[];
  /** Saved products whose package and checklist can be copied. */
  copySources: CopySourceProduct[];
  recipe: RecipeDraftRow[];
  templates: TemplateDraftRow[];
  onRecipeChange: (rows: RecipeDraftRow[]) => void;
  onTemplatesChange: (rows: TemplateDraftRow[]) => void;
}) {
  const [inventoryVariantId, setInventoryVariantId] = useState("");
  const [quickFillNote, setQuickFillNote] = useState<string | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkPhase, setBulkPhase] = useState<ChecklistPhase>("stock_check");
  const [bulkText, setBulkText] = useState("");
  const [bulkNote, setBulkNote] = useState<string | null>(null);
  const [copySourceId, setCopySourceId] = useState("");
  const [copyPackage, setCopyPackage] = useState(true);
  const [copyChecklist, setCopyChecklist] = useState(true);
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [copyNote, setCopyNote] = useState<string | null>(null);
  // One compact sub-item form at a time; saving appends to the parent's list.
  const [recipeChildForm, setRecipeChildForm] =
    useState<RecipeChildForm | null>(null);
  const [templateChildForm, setTemplateChildForm] =
    useState<TemplateChildForm | null>(null);

  const baseUnitByVariant = new Map(
    catalog.flatMap((item) =>
      item.item_variants.map((v) => [v.id, item.base_unit] as const),
    ),
  );
  const priceByVariant = new Map(
    catalog.flatMap((item) =>
      item.item_variants.map((v) => [v.id, v.current_price] as const),
    ),
  );
  const labelByVariant = new Map(
    catalog.flatMap((item) =>
      item.item_variants.map(
        (v) => [v.id, variantLabel(item.name, v.color, v.size)] as const,
      ),
    ),
  );

  const recipeRoots = orderDraftRows(recipe).filter(
    ({ depth }) => depth === 0,
  );
  const templateRoots = orderDraftRows(templates).filter(
    ({ depth }) => depth === 0,
  );

  const childrenOfRecipe = (parentKey: string) =>
    recipe.filter((row) => row.parentKey === parentKey);
  const childrenOfTemplate = (parentKey: string) =>
    templates.filter((row) => row.parentKey === parentKey);

  function patchRecipe(key: string, patch: Partial<RecipeDraftRow>) {
    onRecipeChange(
      recipe.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  /** Deleting a package row also deletes its sub-items, mirroring the
   *  database's ON DELETE CASCADE. */
  function removeRecipe(key: string) {
    const childKeys = new Set(
      recipe.filter((row) => row.parentKey === key).map((row) => row.key),
    );
    onRecipeChange(
      recipe.filter((row) => row.key !== key && !childKeys.has(row.key)),
    );
    if (recipeChildForm?.parentKey === key) setRecipeChildForm(null);
  }

  function patchTemplate(key: string, patch: Partial<TemplateDraftRow>) {
    onTemplatesChange(
      templates.map((row) => {
        if (row.key === key) return { ...row, ...patch };
        // A sub-item always lives in its parent's phase.
        if (patch.phase && row.parentKey === key) {
          return { ...row, phase: patch.phase };
        }
        return row;
      }),
    );
  }

  function removeTemplate(key: string) {
    const childKeys = new Set(
      templates
        .filter((row) => row.parentKey === key)
        .map((row) => row.key),
    );
    onTemplatesChange(
      templates.filter((row) => row.key !== key && !childKeys.has(row.key)),
    );
    if (templateChildForm?.parentKey === key) setTemplateChildForm(null);
  }

  function openRecipeChildForm(parentKey: string) {
    setTemplateChildForm(null);
    setRecipeChildForm((current) =>
      current?.parentKey === parentKey && current.key === null
        ? null
        : {
            parentKey,
            key: null,
            item_variant_id: "",
            quantity: "1",
            is_included: true,
            is_show_public: true,
          },
    );
  }

  function editRecipeChild(row: RecipeDraftRow) {
    if (!row.parentKey) return;
    setTemplateChildForm(null);
    setRecipeChildForm({
      parentKey: row.parentKey,
      key: row.key,
      item_variant_id: row.item_variant_id,
      quantity: row.quantity,
      is_included: row.is_included,
      is_show_public: row.is_show_public,
    });
  }

  function saveRecipeChild() {
    if (!recipeChildForm || !recipeChildForm.item_variant_id) return;
    const quantity = String(
      Math.max(1, Math.floor(Number(recipeChildForm.quantity) || 1)),
    );
    const values = {
      item_variant_id: recipeChildForm.item_variant_id,
      quantity,
      is_included: recipeChildForm.is_included,
      is_show_public: recipeChildForm.is_show_public,
    };

    if (recipeChildForm.key) {
      onRecipeChange(
        recipe.map((row) =>
          row.key === recipeChildForm.key ? { ...row, ...values } : row,
        ),
      );
    } else {
      onRecipeChange([
        ...recipe,
        {
          key: newKey(),
          parentKey: recipeChildForm.parentKey,
          ...values,
        },
      ]);
    }
    setRecipeChildForm(null);
  }

  function openTemplateChildForm(parentKey: string) {
    setRecipeChildForm(null);
    setTemplateChildForm((current) =>
      current?.parentKey === parentKey && current.key === null
        ? null
        : { parentKey, key: null, label: "" },
    );
  }

  function editTemplateChild(row: TemplateDraftRow) {
    if (!row.parentKey) return;
    setRecipeChildForm(null);
    setTemplateChildForm({
      parentKey: row.parentKey,
      key: row.key,
      label: row.label,
    });
  }

  function saveTemplateChild() {
    if (!templateChildForm || !templateChildForm.label.trim()) return;
    const label = templateChildForm.label.trim().slice(0, 200);

    if (templateChildForm.key) {
      onTemplatesChange(
        templates.map((row) =>
          row.key === templateChildForm.key ? { ...row, label } : row,
        ),
      );
    } else {
      const parent = templates.find(
        (row) => row.key === templateChildForm.parentKey,
      );
      onTemplatesChange([
        ...templates,
        {
          ...emptyTemplateRow(parent?.phase ?? "stock_check"),
          parentKey: templateChildForm.parentKey,
          label,
        },
      ]);
    }
    setTemplateChildForm(null);
  }

  /** Append checklist rows to a phase, skipping labels that already exist
   *  in that phase so repeated input does not duplicate rows. Returns how
   *  many rows were appended. */
  function addTemplateLabels(
    labels: string[],
    phase: ChecklistPhase = "stock_check",
  ): number {
    const seen = new Set(
      templates.map(
        (row) => `${row.phase}|${row.label.trim().toLowerCase()}`,
      ),
    );
    const additions: TemplateDraftRow[] = [];

    for (const label of labels) {
      const trimmed = label.trim().slice(0, 200);
      if (!trimmed) continue;
      const dedupeKey = `${phase}|${trimmed.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      additions.push({ ...emptyTemplateRow(phase), label: trimmed });
    }

    if (additions.length > 0) {
      onTemplatesChange([...templates, ...additions]);
    }
    return additions.length;
  }

  /**
   * Append the package and checklist drafts of a saved product, mapping
   * saved ids to fresh draft keys. Variants (package) and
   * phase+label (checklist) already present in the drafts are skipped —
   * the same package cannot list one variant twice.
   */
  async function copyFromProduct() {
    const source = copySources.find((item) => item.id === copySourceId);
    if (!source) return;
    if (!copyPackage && !copyChecklist) {
      setCopyError("Pilih isi paket, template checklist, atau keduanya.");
      return;
    }

    setCopyBusy(true);
    setCopyError(null);
    setCopyNote(null);

    try {
      let sourceItems: SourceItemRow[] = [];
      let sourceTemplates: SourceTemplateRow[] = [];

      if (copyPackage) {
        const { data, error } = await supabase
          .from("product_items")
          .select(
            "id, item_variant_id, parent_id, quantity, is_included, is_show_public",
          )
          .eq("product_id", source.id);
        if (error) throw new Error(error.message);
        sourceItems = (data ?? []) as SourceItemRow[];
      }

      if (copyChecklist) {
        const { data, error } = await supabase
          .from("product_checklist_templates")
          .select("id, phase, label, parent_id")
          .eq("product_id", source.id)
          .order("sort_order");
        if (error) throw new Error(error.message);
        sourceTemplates = (data ?? []) as SourceTemplateRow[];
      }

      // Parents first, so a sub-item can resolve the draft key of its
      // parent (or of the existing row that already covers it).
      const parentsFirst = <T extends { parent_id: string | null }>(row: T) =>
        row.parent_id === null ? 0 : 1;

      const nextRecipe = [...recipe];
      const recipeKeyBySourceId = new Map<string, string>();
      const recipeKeyByVariant = new Map(
        nextRecipe
          .filter((row) => row.item_variant_id)
          .map((row) => [row.item_variant_id, row.key] as const),
      );
      let copiedItems = 0;
      let skippedItems = 0;

      for (const row of [...sourceItems].sort(
        (a, b) => parentsFirst(a) - parentsFirst(b),
      )) {
        const existingKey = recipeKeyByVariant.get(row.item_variant_id);
        if (existingKey) {
          recipeKeyBySourceId.set(row.id, existingKey);
          skippedItems++;
          continue;
        }

        const draft: RecipeDraftRow = {
          key: newKey(),
          parentKey: row.parent_id
            ? (recipeKeyBySourceId.get(row.parent_id) ?? null)
            : null,
          item_variant_id: row.item_variant_id,
          quantity: String(
            Math.max(1, Math.floor(Number(row.quantity) || 1)),
          ),
          is_included: row.is_included,
          is_show_public: row.is_show_public,
        };
        nextRecipe.push(draft);
        recipeKeyBySourceId.set(row.id, draft.key);
        recipeKeyByVariant.set(draft.item_variant_id, draft.key);
        copiedItems++;
      }

      const nextTemplates = [...templates];
      const templateKeyBySourceId = new Map<string, string>();
      const templateKeyByLabel = new Map<string, string>(
        nextTemplates.map(
          (row) =>
            [
              `${row.phase}|${row.label.trim().toLowerCase()}`,
              row.key,
            ] as const,
        ),
      );
      let copiedTemplates = 0;
      let skippedTemplates = 0;

      for (const row of [...sourceTemplates].sort(
        (a, b) => parentsFirst(a) - parentsFirst(b),
      )) {
        const label = (row.label ?? "").trim().slice(0, 200);
        if (!label) continue;
        const phase = phaseOrder.includes(row.phase as ChecklistPhase)
          ? (row.phase as ChecklistPhase)
          : "stock_check";
        const dedupeKey = `${phase}|${label.toLowerCase()}`;
        const existingKey = templateKeyByLabel.get(dedupeKey);
        if (existingKey) {
          templateKeyBySourceId.set(row.id, existingKey);
          skippedTemplates++;
          continue;
        }

        const draft: TemplateDraftRow = {
          key: newKey(),
          parentKey: row.parent_id
            ? (templateKeyBySourceId.get(row.parent_id) ?? null)
            : null,
          phase,
          label,
        };
        nextTemplates.push(draft);
        templateKeyBySourceId.set(row.id, draft.key);
        templateKeyByLabel.set(dedupeKey, draft.key);
        copiedTemplates++;
      }

      if (copiedItems > 0) onRecipeChange(nextRecipe);
      if (copiedTemplates > 0) onTemplatesChange(nextTemplates);

      const skipped = skippedItems + skippedTemplates;
      if (copiedItems + copiedTemplates === 0) {
        setCopyNote("Tidak ada baris baru — semuanya sudah ada di draf.");
      } else {
        const parts: string[] = [];
        if (copyPackage) parts.push(`${copiedItems} item paket`);
        if (copyChecklist) parts.push(`${copiedTemplates} baris checklist`);
        setCopyNote(
          `${parts.join(" dan ")} disalin dari ${source.name}.` +
            (skipped > 0
              ? ` ${skipped} baris dilewati karena sudah ada.`
              : ""),
        );
      }
    } catch (err) {
      setCopyError(
        err instanceof Error
          ? err.message
          : "Gagal menyalin dari produk lain.",
      );
    } finally {
      setCopyBusy(false);
    }
  }

  function addFromInventory() {
    const label = labelByVariant.get(inventoryVariantId);
    if (!label) return;
    const added = addTemplateLabels([label]);
    setQuickFillNote(
      added > 0
        ? `${added} baris ditambahkan ke Persiapan.`
        : "Semua baris sudah ada di template.",
    );
  }

  function fillFromPackage() {
    const added = addTemplateLabels(
      recipe
        .filter((row) => row.item_variant_id)
        .map((row) => {
          const label = labelByVariant.get(row.item_variant_id) ?? "Item paket";
          const quantity = Math.max(1, Math.floor(Number(row.quantity) || 1));
          return `${label} x${quantity}`;
        }),
    );
    setQuickFillNote(
      added > 0
        ? `${added} baris ditambahkan ke Persiapan.`
        : "Semua baris sudah ada di template.",
    );
  }

  /** One non-empty line = one draft row in the selected phase. */
  function addBulkTemplates() {
    const labels = bulkText
      .split("\n")
      .map((line) => line.replace(/^\s*[-*•]\s*/, ""))
      .filter((line) => line.trim().length > 0);
    if (labels.length === 0) {
      setBulkNote("Belum ada baris untuk ditambahkan.");
      return;
    }

    const added = addTemplateLabels(labels, bulkPhase);
    setBulkNote(
      added > 0
        ? `${added} baris ditambahkan ke ${phaseTitles[bulkPhase]}.`
        : `Semua baris sudah ada di fase ${phaseTitles[bulkPhase]}.`,
    );
    if (added > 0) setBulkText("");
  }

  const childFormClass =
    "rounded-lg border-l-2 border-pink-200 bg-muted/20 p-3 pl-4";

  return (
    <div className="space-y-5">
      {copySources.length > 0 && (
        <Card className="space-y-3 p-5">
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              Salin dari Produk Lain (opsional)
            </h2>
            <p className="text-sm text-muted-foreground">
              Ambil isi paket dan template checklist dari produk yang sudah
              ada sebagai titik awal, lalu sesuaikan. Baris yang sudah ada di
              draf dilewati, jadi menyalin tidak membuat duplikat.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <FieldLabel htmlFor="copy-source-product">
                Produk sumber
              </FieldLabel>
              <select
                id="copy-source-product"
                value={copySourceId}
                disabled={copyBusy}
                onChange={(e) => {
                  setCopySourceId(e.target.value);
                  setCopyNote(null);
                  setCopyError(null);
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
              disabled={
                !copySourceId ||
                copyBusy ||
                (!copyPackage && !copyChecklist)
              }
              onClick={copyFromProduct}
            >
              {copyBusy ? "Menyalin…" : "Salin ke draf"}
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
          {copyError && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {copyError}
            </p>
          )}
          {copyNote && (
            <p className="text-xs font-medium text-pink-600">{copyNote}</p>
          )}
        </Card>
      )}

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              Isi Paket (opsional)
            </h2>
            <p className="text-sm text-muted-foreground">
              Item yang termasuk dalam paket. Tambahkan sub-item untuk
              mengelompokkan bagian dari satu item, mis. kursi dengan bantal
              kursinya. Sub-item diisi satu per satu lewat form kecil di bawah
              induknya. Bisa juga dilengkapi nanti di halaman ubah produk.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onRecipeChange([...recipe, emptyRecipeRow()])}
          >
            <PlusIcon className="h-4 w-4" />
            Tambah item
          </Button>
        </div>

        {recipe.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
            Belum ada item. Paket bisa disimpan tanpa isi paket.
          </p>
        ) : (
          <div className="space-y-3">
            {recipeRoots.map(({ row }) => {
              const baseUnit =
                baseUnitByVariant.get(row.item_variant_id) ?? "unit";
              const children = childrenOfRecipe(row.key);
              const childForm =
                recipeChildForm?.parentKey === row.key
                  ? recipeChildForm
                  : null;

              return (
                <div key={row.key} className="space-y-2">
                  <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-[1fr_7rem_auto] sm:items-end">
                    <div className="min-w-0">
                      <FieldLabel htmlFor={`recipe-${row.key}`}>
                        Varian
                      </FieldLabel>
                      <select
                        id={`recipe-${row.key}`}
                        value={row.item_variant_id}
                        onChange={(e) =>
                          patchRecipe(row.key, {
                            item_variant_id: e.target.value,
                          })
                        }
                        className={selectClass}
                      >
                        <option value="">Pilih varian…</option>
                        {catalog.map((item) => (
                          <optgroup key={item.id} label={item.item_category}>
                            {item.item_variants.map((v) => (
                              <option key={v.id} value={v.id}>
                                {variantLabel(item.name, v.color, v.size)} —{" "}
                                {formatRupiah(v.current_price)}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                      <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={row.is_included}
                            onChange={(e) =>
                              patchRecipe(row.key, {
                                is_included: e.target.checked,
                              })
                            }
                            className="size-3.5 rounded-sm border-input"
                          />
                          Termasuk harga paket
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={row.is_show_public}
                            onChange={(e) =>
                              patchRecipe(row.key, {
                                is_show_public: e.target.checked,
                              })
                            }
                            className="size-3.5 rounded-sm border-input"
                          />
                          Tampil di publik
                        </label>
                        {row.item_variant_id && (
                          <span>
                            Harga ref:{" "}
                            {formatRupiah(
                              priceByVariant.get(row.item_variant_id) ?? 0,
                            )}
                          </span>
                        )}
                      </div>
                      <div className="mt-2">
                        <button
                          type="button"
                          onClick={() => openRecipeChildForm(row.key)}
                          className="text-xs font-medium text-pink-600 hover:underline"
                        >
                          + Tambah sub-item
                        </button>
                        {children.length > 0 && (
                          <span className="ml-2 text-xs text-muted-foreground">
                            {children.length} sub-item
                          </span>
                        )}
                      </div>
                    </div>
                    <div>
                      <FieldLabel htmlFor={`recipe-qty-${row.key}`}>
                        Jumlah ({baseUnit})
                      </FieldLabel>
                      <Input
                        id={`recipe-qty-${row.key}`}
                        type="number"
                        min={1}
                        step={1}
                        value={row.quantity}
                        onChange={(e) =>
                          patchRecipe(row.key, { quantity: e.target.value })
                        }
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Hapus baris isi paket"
                      onClick={() => removeRecipe(row.key)}
                    >
                      <TrashIcon className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>

                  {children.length > 0 && (
                    <ul className="ml-3 divide-y divide-border rounded-lg border border-border bg-background">
                      {children.map((child) => (
                        <li
                          key={child.key}
                          className="flex items-center justify-between gap-2 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <span className="mr-1.5 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                              Sub-item
                            </span>
                            <span className="text-sm text-foreground">
                              {labelByVariant.get(child.item_variant_id) ??
                                "Varian belum dipilih"}
                            </span>
                            <span className="ml-2 text-xs text-muted-foreground">
                              {child.quantity}{" "}
                              {baseUnitByVariant.get(child.item_variant_id) ??
                                "unit"}
                            </span>
                          </div>
                          <div className="flex shrink-0 gap-1">
                            <button
                              type="button"
                              onClick={() => editRecipeChild(child)}
                              aria-label="Ubah sub-item"
                              title="Ubah sub-item"
                              className="rounded-md p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground"
                            >
                              <PencilIcon className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onRecipeChange(
                                  recipe.filter((r) => r.key !== child.key),
                                )
                              }
                              aria-label="Hapus sub-item"
                              title="Hapus sub-item"
                              className="rounded-md p-1.5 text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive"
                            >
                              <TrashIcon className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  {childForm && (
                    <div className={childFormClass}>
                      <p className="mb-2 text-xs font-medium text-foreground">
                        {childForm.key
                          ? "Ubah sub-item"
                          : "Sub-item baru"}
                      </p>
                      <div className="grid gap-2 sm:grid-cols-[1fr_6rem]">
                        <select
                          value={childForm.item_variant_id}
                          onChange={(e) =>
                            setRecipeChildForm({
                              ...childForm,
                              item_variant_id: e.target.value,
                            })
                          }
                          aria-label="Varian sub-item"
                          className={selectClass}
                        >
                          <option value="">Pilih varian…</option>
                          {catalog.map((item) => (
                            <optgroup key={item.id} label={item.item_category}>
                              {item.item_variants.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {variantLabel(item.name, v.color, v.size)}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                        <Input
                          type="number"
                          min={1}
                          step={1}
                          value={childForm.quantity}
                          onChange={(e) =>
                            setRecipeChildForm({
                              ...childForm,
                              quantity: e.target.value,
                            })
                          }
                          aria-label="Jumlah sub-item"
                        />
                      </div>
                      <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={childForm.is_included}
                            onChange={(e) =>
                              setRecipeChildForm({
                                ...childForm,
                                is_included: e.target.checked,
                              })
                            }
                            className="size-3.5 rounded-sm border-input"
                          />
                          Termasuk harga paket
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={childForm.is_show_public}
                            onChange={(e) =>
                              setRecipeChildForm({
                                ...childForm,
                                is_show_public: e.target.checked,
                              })
                            }
                            className="size-3.5 rounded-sm border-input"
                          />
                          Tampil di publik
                        </label>
                      </div>
                      <div className="mt-2 flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setRecipeChildForm(null)}
                        >
                          Batal
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={!childForm.item_variant_id}
                          onClick={saveRecipeChild}
                        >
                          Simpan
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              Template Checklist (opsional)
            </h2>
            <p className="text-sm text-muted-foreground">
              Baris yang otomatis masuk checklist booking saat DP diterima.
              Sub-item diisi lewat satu form kecil di bawah induknya dan tetap
              menjadi baris checklist tersendiri.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onTemplatesChange([...templates, emptyTemplateRow()])}
          >
            <PlusIcon className="h-4 w-4" />
            Tambah baris
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-border bg-muted/20 p-3">
          <span className="text-xs font-medium text-muted-foreground">
            Isi cepat:
          </span>
          <select
            value={inventoryVariantId}
            onChange={(e) => setInventoryVariantId(e.target.value)}
            aria-label="Pilih item inventory untuk checklist"
            className={`${selectClass} max-w-64`}
          >
            <option value="">Pilih item inventory…</option>
            {catalog.map((item) => (
              <optgroup key={item.id} label={item.item_category}>
                {item.item_variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {variantLabel(item.name, v.color, v.size)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!inventoryVariantId}
            onClick={addFromInventory}
          >
            Ambil dari inventory
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={recipe.every((row) => !row.item_variant_id)}
            onClick={fillFromPackage}
          >
            Isi dari isi paket
          </Button>
          <p className="text-xs text-muted-foreground">
            Baris ditambahkan ke fase Persiapan dan tidak menduplikat baris
            yang sudah ada.
          </p>
          {quickFillNote && (
            <p className="text-xs font-medium text-pink-600">{quickFillNote}</p>
          )}
        </div>

        <div className="rounded-lg border border-dashed border-border bg-muted/20 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-foreground">
                Input massal per fase
              </p>
              <p className="text-xs text-muted-foreground">
                Tempel banyak baris sekaligus — satu baris menjadi satu item
                checklist.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setBulkOpen((open) => !open)}
            >
              {bulkOpen ? "Tutup" : "Buka input massal"}
            </Button>
          </div>
          {bulkOpen && (
            <div className="mt-3 space-y-2">
              <select
                value={bulkPhase}
                onChange={(e) =>
                  setBulkPhase(e.target.value as ChecklistPhase)
                }
                aria-label="Fase input massal"
                className={`${selectClass} max-w-64`}
              >
                {phaseOrder.map((phase) => (
                  <option key={phase} value={phase}>
                    {phaseTitles[phase]}
                  </option>
                ))}
              </select>
              <Textarea
                rows={5}
                value={bulkText}
                placeholder={"Nama & tanggal lahir\nCetak foto\nSiapkan dekorasi"}
                aria-label="Baris checklist massal"
                onChange={(e) => setBulkText(e.target.value)}
              />
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">
                  Baris yang sudah ada di fase ini dilewati.
                </p>
                <Button
                  type="button"
                  size="sm"
                  disabled={!bulkText.trim()}
                  onClick={addBulkTemplates}
                >
                  Tambah ke Fase
                </Button>
              </div>
              {bulkNote && (
                <p className="text-xs font-medium text-pink-600">{bulkNote}</p>
              )}
            </div>
          )}
        </div>

        {templates.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
            Belum ada template. Bisa ditambahkan nanti di halaman ubah produk.
          </p>
        ) : (
          <div className="space-y-3">
            {templateRoots.map(({ row }) => {
              const children = childrenOfTemplate(row.key);
              const childForm =
                templateChildForm?.parentKey === row.key
                  ? templateChildForm
                  : null;

              return (
                <div key={row.key} className="space-y-2">
                  <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-[11rem_1fr_auto] sm:items-end">
                    <div>
                      <FieldLabel htmlFor={`tpl-phase-${row.key}`}>
                        Fase
                      </FieldLabel>
                      <select
                        id={`tpl-phase-${row.key}`}
                        value={row.phase}
                        onChange={(e) =>
                          patchTemplate(row.key, {
                            phase: e.target.value as ChecklistPhase,
                          })
                        }
                        className={selectClass}
                      >
                        {phaseOrder.map((phase) => (
                          <option key={phase} value={phase}>
                            {phaseTitles[phase]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <FieldLabel htmlFor={`tpl-label-${row.key}`}>
                        Label
                      </FieldLabel>
                      <Input
                        id={`tpl-label-${row.key}`}
                        value={row.label}
                        maxLength={200}
                        placeholder="mis. Nama & tanggal lahir"
                        onChange={(e) =>
                          patchTemplate(row.key, { label: e.target.value })
                        }
                      />
                      <div className="mt-2">
                        <button
                          type="button"
                          onClick={() => openTemplateChildForm(row.key)}
                          className="text-xs font-medium text-pink-600 hover:underline"
                        >
                          + Tambah sub-item
                        </button>
                        {children.length > 0 && (
                          <span className="ml-2 text-xs text-muted-foreground">
                            {children.length} sub-item
                          </span>
                        )}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Hapus baris template"
                      onClick={() => removeTemplate(row.key)}
                    >
                      <TrashIcon className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>

                  {children.length > 0 && (
                    <ul className="ml-3 divide-y divide-border rounded-lg border border-border bg-background">
                      {children.map((child) => (
                        <li
                          key={child.key}
                          className="flex items-center justify-between gap-2 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <span className="mr-1.5 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                              Sub-item
                            </span>
                            <span className="text-sm text-foreground">
                              {child.label || "Belum diisi"}
                            </span>
                          </div>
                          <div className="flex shrink-0 gap-1">
                            <button
                              type="button"
                              onClick={() => editTemplateChild(child)}
                              aria-label="Ubah sub-item"
                              title="Ubah sub-item"
                              className="rounded-md p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground"
                            >
                              <PencilIcon className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                onTemplatesChange(
                                  templates.filter((r) => r.key !== child.key),
                                )
                              }
                              aria-label="Hapus sub-item"
                              title="Hapus sub-item"
                              className="rounded-md p-1.5 text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive"
                            >
                              <TrashIcon className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  {childForm && (
                    <div className={childFormClass}>
                      <p className="mb-2 text-xs font-medium text-foreground">
                        {childForm.key ? "Ubah sub-item" : "Sub-item baru"}
                      </p>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Input
                          value={childForm.label}
                          maxLength={200}
                          placeholder="mis. Bantal kursi"
                          aria-label="Label sub-item"
                          onChange={(e) =>
                            setTemplateChildForm({
                              ...childForm,
                              label: e.target.value,
                            })
                          }
                        />
                        <div className="flex justify-end gap-2">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => setTemplateChildForm(null)}
                          >
                            Batal
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            disabled={!childForm.label.trim()}
                            onClick={saveTemplateChild}
                          >
                            Simpan
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
