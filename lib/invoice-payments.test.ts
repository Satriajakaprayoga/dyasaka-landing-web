import test from "node:test";
import assert from "node:assert/strict";
import {
  balanceDue,
  canVoidInvoice,
  effectivePaid,
  netPaid,
  statusFromPayments,
} from "./invoice-payments.ts";

test("netPaid nets reversals instead of summing income only", () => {
  assert.equal(
    netPaid([
      { direction: "in", amount: 500_000 },
      { direction: "in", amount: 250_000 },
      { direction: "out", amount: 500_000 },
    ]),
    250_000,
  );
  // No rows → nothing paid; a refund-only ledger must never go positive.
  assert.equal(netPaid([]), 0);
  assert.equal(netPaid([{ direction: "out", amount: 100_000 }]), -100_000);
});

test("netPaid tolerates numeric strings and rounds to cents", () => {
  assert.equal(
    netPaid([
      { direction: "in", amount: "0.1" },
      { direction: "in", amount: "0.2" },
    ]),
    0.3,
  );
});

test("a final invoice counts the whole booking's payments, a DP invoice only its own", () => {
  assert.equal(effectivePaid("final", 0, 500_000), 500_000);
  assert.equal(effectivePaid("dp", 500_000, 500_000), 500_000);
  assert.equal(effectivePaid("dp", 200_000, 900_000), 200_000);
});

test("balanceDue never goes negative and uses the effective paid amount", () => {
  assert.equal(balanceDue(1_500_000, 500_000), 1_000_000);
  assert.equal(balanceDue(1_500_000, 1_500_000), 0);
  assert.equal(balanceDue(1_500_000, 1_700_000), 0);
});

test("statusFromPayments follows the ledger both ways", () => {
  // Fully paid → paid; a reversal brings it back to issued.
  assert.equal(statusFromPayments("issued", 1_000_000, 1_000_000), "paid");
  assert.equal(statusFromPayments("paid", 1_000_000, 400_000), "issued");
  // Draft/void keep their state.
  assert.equal(statusFromPayments("draft", 1_000_000, 0), "draft");
  assert.equal(statusFromPayments("void", 1_000_000, 0), "void");
});

test("voiding is refused once money has been recorded on the invoice", () => {
  assert.equal(canVoidInvoice("issued", 0), true);
  assert.equal(canVoidInvoice("issued", 100_000), false);
  assert.equal(canVoidInvoice("paid", 0), false);
  assert.equal(canVoidInvoice("paid", 1_000_000), false);
  assert.equal(canVoidInvoice("draft", 0), false);
  assert.equal(canVoidInvoice("void", 0), false);
});
