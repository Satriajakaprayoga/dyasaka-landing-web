import assert from "node:assert/strict";
import test from "node:test";
import { getHomepageCategories } from "./featured-categories.ts";
import type { Category } from "./types.ts";

function category(id: string, name: string, featured_order: number | null): Category {
  return { id, name, slug: id, featured_order };
}

test("uses the first six categories by name when no featured order exists", () => {
  const result = getHomepageCategories([
    category("c", "Ceria", null),
    category("a", "Anak", null),
    category("e", "Elegant", null),
    category("b", "Baby", null),
    category("d", "Dekorasi", null),
    category("f", "Festival", null),
    category("g", "Gemerlap", null),
    category("h", "Hiasan", null),
  ]);

  assert.deepEqual(result.map((item) => item.name), ["Anak", "Baby", "Ceria", "Dekorasi", "Elegant", "Festival"]);
});

test("uses name order when older category rows have no featured_order field", () => {
  const olderRows = [
    { id: "b", name: "Baby", slug: "baby" },
    { id: "a", name: "Anak", slug: "anak" },
  ] as Category[];

  assert.deepEqual(
    getHomepageCategories(olderRows).map((item) => item.id),
    ["a", "b"],
  );
});

test("returns selected categories in admin order and caps the result at six", () => {
  const result = getHomepageCategories([
    category("a", "A", 2),
    category("b", "B", 1),
    category("c", "C", 4),
    category("d", "D", 3),
    category("e", "E", 4),
    category("f", "F", 5),
    category("g", "G", 6),
    category("h", "H", 7),
  ]);

  assert.deepEqual(result.map((item) => item.id), ["b", "a", "d", "c", "e", "f"]);
});
