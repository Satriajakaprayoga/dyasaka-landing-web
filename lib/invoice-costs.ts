import type { InvoiceLineSource } from './types';

/**
 * Event margin splits invoice line costs into the two buckets the booking
 * page shows. `cost_snapshot` is the internal cost per unit, so the line's
 * contribution is `cost_snapshot * quantity`.
 *
 * Lines with an unknown cost (NULL) contribute 0 — never a guessed value.
 */
export type CostLine = {
  source_type: InvoiceLineSource | string;
  quantity: number | string | null;
  cost_snapshot: number | string | null;
};

export type InvoiceCosts = {
  materials: number;
  vendor: number;
  other: number;
  total: number;
};

export function summarizeInvoiceCosts(lines: readonly CostLine[]): InvoiceCosts {
  const costs: InvoiceCosts = { materials: 0, vendor: 0, other: 0, total: 0 };

  for (const line of lines) {
    const quantity = Number(line.quantity ?? 0);
    const unitCost = Number(line.cost_snapshot ?? 0);
    if (!Number.isFinite(quantity) || !Number.isFinite(unitCost)) continue;

    const amount = quantity * unitCost;
    if (amount === 0) continue;

    if (line.source_type === 'item') costs.materials += amount;
    else if (line.source_type === 'vendor') costs.vendor += amount;
    else costs.other += amount;

    costs.total += amount;
  }

  return costs;
}
