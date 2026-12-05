"use client";

import { useState } from "react";
import type { ChecklistPhase } from "@/lib/types";
import { phaseOrder, phaseTitles } from "@/lib/checklist-phases";
import type { RecipeCatalogItem } from "./RecipePanel";
import { Card, formatRupiah, selectClass } from "./ui";
import { PencilIcon, PlusIcon, TrashIcon } from "./icons";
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

  const childFormClass =
    "rounded-lg border-l-2 border-pink-200 bg-muted/20 p-3 pl-4";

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
