export type ItemUnitFields = {
  base_unit: string;
  purchase_unit: string | null;
  units_per_purchase: number;
};

/**
 * Validate and normalize an item's unit pair.
 *
 * Base units are what stock, recipes, bookings and costs use. A purchase
 * unit is optional; when absent the conversion must stay `1` so legacy
 * numbers are never silently multiplied or divided.
 */
export function parseItemUnits(input: {
  base_unit?: unknown;
  purchase_unit?: unknown;
  units_per_purchase?: unknown;
}): { ok: true; fields: ItemUnitFields } | { ok: false; error: string } {
  const baseUnit =
    typeof input.base_unit === "string" ? input.base_unit.trim() : "";
  if (baseUnit === "") {
    return { ok: false, error: "Satuan stok wajib diisi" };
  }
  if (baseUnit.length > 12) {
    return { ok: false, error: "Satuan stok maksimal 12 karakter" };
  }

  const purchaseUnit =
    typeof input.purchase_unit === "string" ? input.purchase_unit.trim() : "";
  if (purchaseUnit.length > 12) {
    return { ok: false, error: "Satuan beli maksimal 12 karakter" };
  }

  const rawConversion = input.units_per_purchase;
  const conversionText =
    rawConversion === null || rawConversion === undefined
      ? ""
      : String(rawConversion).trim();
  const conversion = Number(conversionText);
  if (
    conversionText === "" ||
    !Number.isInteger(conversion) ||
    conversion < 1
  ) {
    return {
      ok: false,
      error: "Isi per satuan beli harus bilangan bulat minimal 1",
    };
  }

  if (purchaseUnit === "" && conversion !== 1) {
    return {
      ok: false,
      error: "Isi per satuan beli harus 1 jika tidak ada satuan beli",
    };
  }

  return {
    ok: true,
    fields: {
      base_unit: baseUnit,
      purchase_unit: purchaseUnit === "" ? null : purchaseUnit,
      units_per_purchase: conversion,
    },
  };
}

function safeFactor(unitsPerPurchase: number): number {
  return unitsPerPurchase > 0 ? unitsPerPurchase : 1;
}

export function toBaseQuantity(
  purchaseQty: number,
  unitsPerPurchase: number,
): number {
  return purchaseQty * safeFactor(unitsPerPurchase);
}

export function toPurchaseQuantity(
  baseQty: number,
  unitsPerPurchase: number,
): number {
  return baseQty / safeFactor(unitsPerPurchase);
}

export function toBaseUnitCost(
  purchaseUnitCost: number,
  unitsPerPurchase: number,
): number {
  return Math.round((purchaseUnitCost / safeFactor(unitsPerPurchase)) * 100) / 100;
}

export function toPurchaseUnitCost(
  baseUnitCost: number,
  unitsPerPurchase: number,
): number {
  return Math.round(baseUnitCost * safeFactor(unitsPerPurchase) * 100) / 100;
}

/** `120 pcs (2,4 bungkus)` — the pack form is derived, never stored. */
export function formatStockWithUnit(
  stock: number,
  baseUnit: string,
  purchaseUnit: string | null,
  unitsPerPurchase: number,
): string {
  const fmt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });
  const base = `${fmt.format(stock)} ${baseUnit}`;
  if (!purchaseUnit || safeFactor(unitsPerPurchase) <= 1) return base;
  return `${base} (${fmt.format(toPurchaseQuantity(stock, unitsPerPurchase))} ${purchaseUnit})`;
}
