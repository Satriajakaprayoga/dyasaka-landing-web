import test from "node:test";
import assert from "node:assert/strict";
import { packageMarginCosts, parseProductSource } from "./product-source.ts";

test("parseProductSource requires vendor id and price for vendor", () => {
  assert.equal(
    parseProductSource({
      cost_source: "vendor",
      vendor_id: "",
      vendor_price: "115000",
    }).ok,
    false,
  );
  assert.equal(
    parseProductSource({
      cost_source: "vendor",
      vendor_id: "v1",
      vendor_price: "",
    }).ok,
    false,
  );
});

test("parseProductSource clears vendor fields for recipe", () => {
  assert.deepEqual(
    parseProductSource({
      cost_source: "recipe",
      vendor_id: "v1",
      vendor_price: "115000",
    }),
    {
      ok: true,
      fields: { cost_source: "recipe", vendor_id: null, vendor_price: null },
    },
  );
});

test("parseProductSource accepts vendor and rejects a negative price", () => {
  assert.deepEqual(
    parseProductSource({
      cost_source: "vendor",
      vendor_id: "v1",
      vendor_price: "115000",
    }),
    {
      ok: true,
      fields: { cost_source: "vendor", vendor_id: "v1", vendor_price: 115000 },
    },
  );
  assert.equal(
    parseProductSource({
      cost_source: "vendor",
      vendor_id: "v1",
      vendor_price: "-1",
    }).ok,
    false,
  );
});

test("packageMarginCosts uses one source only", () => {
  assert.deepEqual(packageMarginCosts("vendor", 115000, 50000), {
    materials: 0,
    vendor: 115000,
  });
  assert.deepEqual(packageMarginCosts("recipe", 115000, 50000), {
    materials: 50000,
    vendor: 0,
  });
  assert.deepEqual(packageMarginCosts("recipe", null, 0), {
    materials: 0,
    vendor: 0,
  });
});
