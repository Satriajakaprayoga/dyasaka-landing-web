"use client";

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
  item_variant_id: string;
  quantity: string;
  is_included: boolean;
  is_show_public: boolean;
};

export type TemplateDraftRow = {
  key: string;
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

export function emptyRecipeRow(): RecipeDraftRow {
  return {
    key: newKey(),
    item_variant_id: "",
    quantity: "1",
    is_included: true,
    is_show_public: true,
  };
}

export function emptyTemplateRow(): TemplateDraftRow {
  return { key: newKey(), phase: "stock_check", label: "" };
}

/**
 * Draft editors shown only while creating a product. Rows live in the
 * parent form's state and are inserted by the products API right after
 * the product row (and therefore its id) exists. Both sections are
 * optional.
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

  function patchRecipe(key: string, patch: Partial<RecipeDraftRow>) {
    onRecipeChange(
      recipe.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  function patchTemplate(key: string, patch: Partial<TemplateDraftRow>) {
    onTemplatesChange(
      templates.map((row) => (row.key === key ? { ...row, ...patch } : row)),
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
              Item yang termasuk dalam paket. Bisa juga dilengkapi nanti di
              halaman ubah produk.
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
            {recipe.map((row) => {
              const baseUnit =
                baseUnitByVariant.get(row.item_variant_id) ?? "unit";
              return (
                <div
                  key={row.key}
                  className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-[1fr_7rem_auto] sm:items-end"
                >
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
                    onClick={() =>
                      onRecipeChange(recipe.filter((r) => r.key !== row.key))
                    }
                  >
                    <TrashIcon className="h-4 w-4 text-destructive" />
                  </Button>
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

        {templates.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
            Belum ada template. Bisa ditambahkan nanti di halaman ubah produk.
          </p>
        ) : (
          <div className="space-y-3">
            {templates.map((row) => (
              <div
                key={row.key}
                className="grid gap-3 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-[11rem_1fr_auto] sm:items-end"
              >
                <div>
                  <FieldLabel htmlFor={`tpl-phase-${row.key}`}>Fase</FieldLabel>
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
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Hapus baris template"
                  onClick={() =>
                    onTemplatesChange(
                      templates.filter((r) => r.key !== row.key),
                    )
                  }
                >
                  <TrashIcon className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
