"use client";

import { useState } from "react";
import type { ChecklistPhase } from "@/lib/types";
import { phaseOrder, phaseTitles } from "@/lib/checklist-phases";
import type { RecipeCatalogItem } from "./RecipePanel";
import { Card, formatRupiah, selectClass } from "./ui";
import { PlusIcon, TrashIcon } from "./icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  recipe,
  templates,
  onRecipeChange,
  onTemplatesChange,
}: {
  catalog: RecipeCatalogItem[];
  recipe: RecipeDraftRow[];
  templates: TemplateDraftRow[];
  onRecipeChange: (rows: RecipeDraftRow[]) => void;
  onTemplatesChange: (rows: TemplateDraftRow[]) => void;
}) {
  const [inventoryVariantId, setInventoryVariantId] = useState("");
  const [quickFillNote, setQuickFillNote] = useState<string | null>(null);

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

  const orderedRecipe = orderDraftRows(recipe);
  const orderedTemplates = orderDraftRows(templates);

  function patchRecipe(key: string, patch: Partial<RecipeDraftRow>) {
    onRecipeChange(
      recipe.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  /** Deleting a package row also deletes its sub-items, mirroring the
   *  database's ON DELETE CASCADE. */
  function removeRecipe(key: string) {
    const childKeys = new Set(
      recipe
        .filter((row) => row.parentKey === key)
        .map((row) => row.key),
    );
    onRecipeChange(
      recipe.filter((row) => row.key !== key && !childKeys.has(row.key)),
    );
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
  }

  /** Append checklist rows in Persiapan, skipping labels that already
   *  exist in that phase so repeated clicks do not duplicate rows. */
  function addTemplateLabels(labels: string[]) {
    const seen = new Set(
      templates.map(
        (row) => `${row.phase}|${row.label.trim().toLowerCase()}`,
      ),
    );
    const additions: TemplateDraftRow[] = [];

    for (const label of labels) {
      const trimmed = label.trim().slice(0, 200);
      if (!trimmed) continue;
      const dedupeKey = `stock_check|${trimmed.toLowerCase()}`;
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      additions.push({ ...emptyTemplateRow("stock_check"), label: trimmed });
    }

    if (additions.length === 0) {
      setQuickFillNote("Semua baris sudah ada di template.");
      return;
    }

    onTemplatesChange([...templates, ...additions]);
    setQuickFillNote(`${additions.length} baris ditambahkan ke Persiapan.`);
  }

  function addFromInventory() {
    const label = labelByVariant.get(inventoryVariantId);
    if (!label) return;
    addTemplateLabels([label]);
  }

  function fillFromPackage() {
    addTemplateLabels(
      recipe
        .filter((row) => row.item_variant_id)
        .map((row) => {
          const label = labelByVariant.get(row.item_variant_id) ?? "Item paket";
          const quantity = Math.max(1, Math.floor(Number(row.quantity) || 1));
          return `${label} x${quantity}`;
        }),
    );
  }

  return (
    <div className="space-y-5">
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-foreground">
              Isi Paket (opsional)
            </h2>
            <p className="text-sm text-muted-foreground">
              Item yang termasuk dalam paket. Tambahkan sub-item untuk
              mengelompokkan bagian dari satu item, mis. kursi dengan bantal
              kursinya. Bisa juga dilengkapi nanti di halaman ubah produk.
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
            {orderedRecipe.map(({ row, depth }) => {
              const baseUnit =
                baseUnitByVariant.get(row.item_variant_id) ?? "unit";
              return (
                <div
                  key={row.key}
                  className={
                    depth > 0
                      ? "rounded-lg border-l-2 border-pink-200 pl-3"
                      : undefined
                  }
                >
                  <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-[1fr_7rem_auto] sm:items-end">
                    <div className="min-w-0">
                      {depth > 0 && (
                        <span className="mb-1 inline-block rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                          Sub-item
                        </span>
                      )}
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
                          <optgroup
                            key={item.id}
                            label={item.item_category}
                          >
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
                        {depth === 0 ? (
                          <button
                            type="button"
                            onClick={() =>
                              onRecipeChange([
                                ...recipe,
                                emptyRecipeRow(row.key),
                              ])
                            }
                            className="text-xs font-medium text-pink-600 hover:underline"
                          >
                            + Tambah sub-item
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              patchRecipe(row.key, { parentKey: null })
                            }
                            className="text-xs font-medium text-muted-foreground hover:underline"
                          >
                            Lepas dari induk
                          </button>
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
              Sub-item tampil di bawah induknya dan tetap menjadi baris
              checklist tersendiri.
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

        {templates.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
            Belum ada template. Bisa ditambahkan nanti di halaman ubah produk.
          </p>
        ) : (
          <div className="space-y-3">
            {orderedTemplates.map(({ row, depth }) => (
              <div
                key={row.key}
                className={
                  depth > 0
                    ? "rounded-lg border-l-2 border-pink-200 pl-3"
                    : undefined
                }
              >
                <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-[11rem_1fr_auto] sm:items-end">
                  <div>
                    <FieldLabel htmlFor={`tpl-phase-${row.key}`}>
                      Fase
                    </FieldLabel>
                    <select
                      id={`tpl-phase-${row.key}`}
                      value={row.phase}
                      disabled={depth > 0}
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
                      {depth > 0 ? "Sub-item" : "Label"}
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
                      {depth === 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            onTemplatesChange([
                              ...templates,
                              emptyTemplateRow(row.phase, row.key),
                            ])
                          }
                          className="text-xs font-medium text-pink-600 hover:underline"
                        >
                          + Tambah sub-item
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            patchTemplate(row.key, { parentKey: null })
                          }
                          className="text-xs font-medium text-muted-foreground hover:underline"
                        >
                          Lepas dari induk
                        </button>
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
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
