import test from "node:test";
import assert from "node:assert/strict";
import { isDuplicateProductName, normalizeProductName } from "./product-name.ts";

test("normalizeProductName trims spaces and ignores case", () => {
  assert.equal(normalizeProductName("  Paket A  "), "paket a");
});

test("isDuplicateProductName detects a name that differs by case and spaces", () => {
  assert.equal(
    isDuplicateProductName("  Paket A ", [{ id: "p1", name: "paket a" }]),
    true,
  );
});

test("isDuplicateProductName allows a different name", () => {
  assert.equal(
    isDuplicateProductName("Paket B", [{ id: "p1", name: "Paket A" }]),
    false,
  );
});

test("isDuplicateProductName excludes the product being edited", () => {
  assert.equal(
    isDuplicateProductName(
      "Paket A",
      [{ id: "p1", name: "Paket A" }],
      "p1",
    ),
    false,
  );
});
