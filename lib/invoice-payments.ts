/**
 * Payment math shared by the invoice API, the ledger reversal path and the
 * admin invoice screen.
 *
 * Payments are ledger rows: `in` is money received, `out` is money going
 * back out (a reversal). "Paid" is the NET of both — summing `in` alone
 * makes a refunded payment look settled forever.
 *
 * A final invoice bills the whole event, so the deposit already paid on a
 * separate DP invoice counts against it. A DP invoice only sees its own
 * payments.
 */

import type { InvoiceStatus, InvoiceType } from "./types";

export type PaymentRow = {
  direction: "in" | "out" | string;
  amount: number | string;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Net money received: `in` rows minus `out` (reversal/refund) rows. */
export function netPaid(rows: PaymentRow[]): number {
  let total = 0;
  for (const row of rows) {
    const amount = Number(row.amount);
    if (!Number.isFinite(amount)) continue;
    total += row.direction === "in" ? amount : -amount;
  }
  return round2(total);
}

export function effectivePaid(
  invoiceType: InvoiceType,
  invoicePaid: number,
  bookingPaid: number,
): number {
  return round2(invoiceType === "final" ? bookingPaid : invoicePaid);
}

export function balanceDue(total: number, paid: number): number {
  return Math.max(round2(Number(total) - paid), 0);
}

export const DEFAULT_DP_LABEL = "Deposit (DP)";

export type DpBreakdown = {
  /** Full event cost (subtotal of the lines). */
  eventTotal: number;
  /** Deposit billed on this invoice (total). */
  deposit: number;
  label: string;
  /** Event cost still unpaid after the deposit. */
  remainingAfterDp: number;
};

/**
 * A DP invoice lists the event cost breakdown as its lines (subtotal)
 * but bills only the deposit (total). Returns null when there is no
 * separate breakdown to show: final invoices, and older/simple DP
 * invoices whose single line is the deposit itself.
 */
export function dpBreakdown(inv: {
  invoice_type: InvoiceType | string;
  subtotal: number | string;
  total: number | string;
  dp_label?: string | null;
}): DpBreakdown | null {
  if (inv.invoice_type !== "dp") return null;
  const eventTotal = round2(Number(inv.subtotal));
  const deposit = round2(Number(inv.total));
  if (!Number.isFinite(eventTotal) || !Number.isFinite(deposit)) return null;
  if (eventTotal <= deposit + 0.005) return null;
  return {
    eventTotal,
    deposit,
    label: inv.dp_label?.trim() || DEFAULT_DP_LABEL,
    remainingAfterDp: round2(eventTotal - deposit),
  };
}

/**
 * A paid invoice whose payment is reversed falls back to `issued` so it
 * becomes payable again. Draft/void rows are never touched.
 */
export function statusFromPayments(
  status: InvoiceStatus,
  total: number,
  paid: number,
): InvoiceStatus {
  if (status !== "issued" && status !== "paid") return status;
  return paid + 0.005 >= Number(total) ? "paid" : "issued";
}

/**
 * Voiding is only allowed while nothing has been paid against THIS
 * invoice: the ledger row is the money, and moving it between invoices is
 * not supported. A refund is recorded as a reversal first.
 */
export function canVoidInvoice(status: InvoiceStatus, invoicePaid: number) {
  // `paid` is derived from the ledger: reversing the payment first drops
  // the invoice back to `issued`, and only then can it be voided.
  return status === "issued" && invoicePaid <= 0;
}
