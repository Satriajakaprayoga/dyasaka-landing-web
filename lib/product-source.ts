import type { ProductCostSource } from './types.ts';

export type ParsedProductSource = {
  ok: true;
  fields: {
    cost_source: ProductCostSource;
    vendor_id: string | null;
    vendor_price: number | null;
  };
} | { ok: false; error: string };

/**
 * Validate and normalize the product cost-source fields.
 *
 * - Recipe products always clear vendor fields, so a stale vendor cost
 *   can never linger and confuse the margin.
 * - Vendor products require both a vendor and a non-negative price.
 */
export function parseProductSource(input: {
  cost_source?: unknown;
  vendor_id?: unknown;
  vendor_price?: unknown;
}): ParsedProductSource {
  const source = input.cost_source;
  if (source !== 'recipe' && source !== 'vendor') {
    return { ok: false, error: 'Sumber produk tidak valid' };
  }

  if (source === 'recipe') {
    return {
      ok: true,
      fields: { cost_source: 'recipe', vendor_id: null, vendor_price: null },
    };
  }

  const vendorId =
    typeof input.vendor_id === 'string' ? input.vendor_id.trim() : '';
  if (!vendorId) {
    return { ok: false, error: 'Pilih vendor untuk produk vendor' };
  }

  const rawPrice = input.vendor_price;
  const priceText =
    rawPrice === null || rawPrice === undefined ? '' : String(rawPrice).trim();
  if (priceText === '') {
    return { ok: false, error: 'Harga vendor wajib diisi untuk produk vendor' };
  }

  const price = Number(priceText);
  if (!Number.isFinite(price) || price < 0) {
    return { ok: false, error: 'Harga vendor tidak boleh negatif' };
  }

  return {
    ok: true,
    fields: { cost_source: 'vendor', vendor_id: vendorId, vendor_price: price },
  };
}

/**
 * Split a booking package's expected cost by its snapshotted source.
 * Exactly one side is non-zero: a vendor product is costed from the
 * package vendor price, an own product from its recipe material cost.
 */
export function packageMarginCosts(
  source: ProductCostSource | null | undefined,
  vendorPrice: number | null,
  recipeMaterials: number,
): { materials: number; vendor: number } {
  if (source === 'vendor') {
    return { materials: 0, vendor: Number(vendorPrice ?? 0) };
  }
  return { materials: recipeMaterials, vendor: 0 };
}
