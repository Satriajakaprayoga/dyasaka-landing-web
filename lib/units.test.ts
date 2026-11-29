import test from "node:test";
import assert from "node:assert/strict";
import {
  formatStockWithUnit,
  parseItemUnits,
  toBaseQuantity,
  toBaseUnitCost,
  toPurchaseQuantity,
  toPurchaseUnitCost,
} from "./units.ts";

test("toBaseQuantity converts packs to pieces", () => {
  assert.equal(toBaseQuantity(2, 50), 100);
  assert.equal(toBaseQuantity(1, 1), 1);
  assert.equal(toBaseQuantity(0.5, 50), 25);
});

test("toPurchaseQuantity converts pieces back to packs", () => {
  assert.equal(toPurchaseQuantity(100, 50), 2);
  assert.equal(toPurchaseQuantity(12, 50), 0.24);
});

test("unit cost conversion rounds to two decimals", () => {
  assert.equal(toBaseUnitCost(20000, 50), 400);
  assert.equal(toBaseUnitCost(19999, 30), 666.63);
  assert.equal(toPurchaseUnitCost(400, 50), 20000);
});

test("formatStockWithUnit shows the pack equivalent", () => {
  assert.equal(
    formatStockWithUnit(120, "pcs", "bungkus", 50),
    "120 pcs (2,4 bungkus)",
  );
  assert.equal(formatStockWithUnit(30, "pcs", null, 1), "30 pcs");
});

test("parseItemUnits validates the pair", () => {
  assert.deepEqual(
    parseItemUnits({
      base_unit: "pcs",
      purchase_unit: "bungkus",
      units_per_purchase: "50",
    }),
    {
      ok: true,
      fields: {
        base_unit: "pcs",
        purchase_unit: "bungkus",
        units_per_purchase: 50,
      },
    },
  );
  assert.equal(
    parseItemUnits({
      base_unit: "pcs",
      purchase_unit: "",
      units_per_purchase: "50",
    }).ok,
    false,
  );
  assert.equal(
    parseItemUnits({
      base_unit: "",
      purchase_unit: "",
      units_per_purchase: "1",
    }).ok,
    false,
  );
  assert.equal(
    parseItemUnits({
      base_unit: "pcs",
      purchase_unit: "bungkus",
      units_per_purchase: "0",
    }).ok,
    false,
  );
});
