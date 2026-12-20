import assert from "node:assert/strict";
import test from "node:test";
import { GALLERY_PAGE_SIZE, getGalleryPage } from "./gallery-pagination.ts";

test("uses 24-photo page ranges", () => {
  assert.equal(GALLERY_PAGE_SIZE, 24);
  assert.deepEqual(getGalleryPage("2", 60), {
    page: 2,
    totalPages: 3,
    from: 24,
    to: 47,
  });
});

test("defaults invalid page inputs and clamps pages to valid bounds", () => {
  assert.equal(getGalleryPage(undefined, 30).page, 1);
  assert.equal(getGalleryPage("nope", 30).page, 1);
  assert.equal(getGalleryPage("-2", 30).page, 1);
  assert.equal(getGalleryPage("999", 30).page, 2);
  assert.equal(getGalleryPage("2", 0).page, 1);
});

test("handles repeated page parameters by using the first value", () => {
  assert.equal(getGalleryPage(["3", "1"], 100).page, 3);
});
