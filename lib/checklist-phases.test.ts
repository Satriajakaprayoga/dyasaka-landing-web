import test from "node:test";
import assert from "node:assert/strict";
import { buildChecklistFlow, phaseOrder } from "./checklist-phases.ts";
import type { ChecklistPhase, ChecklistStatus } from "./types.ts";

const row = (phase: ChecklistPhase, status: ChecklistStatus) => ({
  phase,
  status,
});

test("buildChecklistFlow reports an all-complete checklist", () => {
  const flow = buildChecklistFlow([
    row("stock_check", "done"),
    row("stock_check", "done"),
    row("pickup", "done"),
  ]);

  assert.equal(flow.currentKey, null);
  assert.equal(flow.allComplete, true);

  const byKey = Object.fromEntries(flow.phases.map((p) => [p.key, p]));
  assert.equal(byKey.stock_check.state, "complete");
  assert.equal(byKey.stock_check.done, 2);
  assert.equal(byKey.pickup.state, "complete");
  assert.equal(byKey.return.state, "empty");
  assert.equal(byKey.return.total, 0);
});

test("buildChecklistFlow marks later phases locked", () => {
  const flow = buildChecklistFlow([
    row("stock_check", "done"),
    row("stock_check", "pending"),
    row("pickup", "pending"),
    row("return", "pending"),
  ]);

  const byKey = Object.fromEntries(flow.phases.map((p) => [p.key, p]));
  assert.deepEqual(byKey.stock_check, {
    key: "stock_check",
    total: 2,
    done: 1,
    complete: false,
    state: "current",
  });
  assert.equal(byKey.pickup.state, "locked");
  assert.equal(byKey.return.state, "locked");
  assert.equal(flow.currentKey, "stock_check");
  assert.equal(flow.allComplete, false);
});

test("buildChecklistFlow advances when the first phase completes", () => {
  const flow = buildChecklistFlow([
    row("stock_check", "done"),
    row("pickup", "pending"),
  ]);

  const byKey = Object.fromEntries(flow.phases.map((p) => [p.key, p]));
  assert.equal(byKey.stock_check.state, "complete");
  assert.equal(byKey.pickup.state, "current");
  assert.equal(byKey.return.state, "empty");
  assert.equal(flow.currentKey, "pickup");
});

test("buildChecklistFlow skips an empty middle phase", () => {
  const flow = buildChecklistFlow([
    row("stock_check", "done"),
    row("return", "pending"),
  ]);

  const byKey = Object.fromEntries(flow.phases.map((p) => [p.key, p]));
  assert.equal(byKey.pickup.state, "empty");
  assert.equal(byKey.return.state, "current");
  assert.equal(flow.currentKey, "return");
});

test("buildChecklistFlow with no rows is not complete", () => {
  const flow = buildChecklistFlow([]);

  assert.equal(flow.currentKey, null);
  assert.equal(flow.allComplete, false);
  assert.deepEqual(
    flow.phases.map((p) => p.state),
    ["empty", "empty", "empty", "empty", "empty"],
  );
});

test("buildChecklistFlow treats need_order as open", () => {
  const flow = buildChecklistFlow([
    row("stock_check", "need_order"),
    row("stock_check", "done"),
    row("pickup", "pending"),
  ]);

  const stock = flow.phases.find((p) => p.key === "stock_check")!;
  assert.equal(stock.done, 1);
  assert.equal(stock.total, 2);
  assert.equal(stock.complete, false);
  assert.equal(flow.currentKey, "stock_check");
});

test("buildChecklistFlow keeps later complete phases after an undo", () => {
  const flow = buildChecklistFlow([
    row("stock_check", "done"),
    row("stock_check", "pending"),
    row("pickup", "done"),
  ]);

  const byKey = Object.fromEntries(flow.phases.map((p) => [p.key, p]));
  assert.equal(flow.currentKey, "stock_check");
  assert.equal(byKey.stock_check.state, "current");
  assert.equal(byKey.pickup.state, "complete");
});

test("buildChecklistFlow starts at design and locks preparation", () => {
  const flow = buildChecklistFlow([
    row("design", "pending"),
    row("stock_check", "pending"),
    row("pickup", "pending"),
    row("installation", "pending"),
    row("return", "pending"),
  ]);

  assert.equal(flow.currentKey, "design");
  const byKey = Object.fromEntries(flow.phases.map((p) => [p.key, p]));
  assert.equal(byKey.design.state, "current");
  assert.equal(byKey.stock_check.state, "locked");
  assert.equal(byKey.pickup.state, "locked");
  assert.equal(byKey.installation.state, "locked");
  assert.equal(byKey.return.state, "locked");
});

test("buildChecklistFlow treats printed as open", () => {
  const flow = buildChecklistFlow([
    row("design", "done"),
    row("stock_check", "printed"),
    row("stock_check", "done"),
  ]);

  const stock = flow.phases.find((p) => p.key === "stock_check")!;
  assert.equal(stock.total, 2);
  assert.equal(stock.done, 1);
  assert.equal(stock.complete, false);
  assert.equal(flow.currentKey, "stock_check");
});

test("buildChecklistFlow always returns phases in phaseOrder", () => {
  const flow = buildChecklistFlow([
    row("return", "pending"),
    row("stock_check", "pending"),
  ]);

  assert.deepEqual(
    flow.phases.map((p) => p.key),
    [...phaseOrder],
  );
});
