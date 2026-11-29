import test from "node:test";
import assert from "node:assert/strict";
import { assessProjectReadiness, projectDateGroup } from "./project-readiness.ts";
import { addDaysKey } from "./date.ts";
import type {
  BookingStaffStatus,
  ChecklistPhase,
  ChecklistStatus,
} from "./types.ts";

const row = (phase: ChecklistPhase, status: ChecklistStatus) => ({
  phase,
  status,
});
const staff = (status: BookingStaffStatus) => ({ status });

test("assessProjectReadiness flags a project without required checklist rows", () => {
  const result = assessProjectReadiness({ checklist: [], staff: [] });

  assert.equal(result.ready, false);
  assert.deepEqual(result.blockers, [{ code: "checklist_missing" }]);
});

test("assessProjectReadiness counts required-phase progress", () => {
  const result = assessProjectReadiness({
    checklist: [
      row("design", "done"),
      row("stock_check", "done"),
      row("stock_check", "pending"),
      row("pickup", "pending"),
      row("installation", "pending"),
    ],
    staff: [],
  });

  assert.equal(result.ready, false);
  assert.deepEqual(result.blockers, [
    { code: "checklist_incomplete", done: 2, total: 4 },
  ]);
});

test("assessProjectReadiness ignores install/return rows for readiness", () => {
  const result = assessProjectReadiness({
    checklist: [
      row("design", "done"),
      row("stock_check", "done"),
      row("pickup", "done"),
      row("installation", "pending"),
      row("return", "pending"),
    ],
    staff: [],
  });

  assert.equal(result.ready, true);
  assert.deepEqual(result.blockers, []);
});

test("assessProjectReadiness counts only need_order stock rows", () => {
  const result = assessProjectReadiness({
    checklist: [
      row("design", "done"),
      row("stock_check", "need_order"),
      row("stock_check", "in_stock"),
      row("stock_check", "printed"),
      row("pickup", "done"),
    ],
    staff: [],
  });

  assert.equal(result.ready, false);
  assert.deepEqual(result.blockers, [
    { code: "checklist_incomplete", done: 2, total: 5 },
    { code: "stock_need_order", count: 1 },
  ]);
});

test("assessProjectReadiness counts planned staff only", () => {
  const result = assessProjectReadiness({
    checklist: [
      row("design", "done"),
      row("stock_check", "done"),
      row("pickup", "done"),
    ],
    staff: [staff("planned"), staff("confirmed"), staff("cancelled")],
  });

  assert.equal(result.ready, false);
  assert.deepEqual(result.blockers, [{ code: "staff_planned", count: 1 }]);
});

test("assessProjectReadiness is ready with no assignments", () => {
  const result = assessProjectReadiness({
    checklist: [
      row("design", "done"),
      row("stock_check", "done"),
      row("pickup", "done"),
    ],
    staff: [],
  });

  assert.equal(result.ready, true);
});

test("projectDateGroup buckets dates around today", () => {
  const today = "2026-11-29";

  assert.equal(projectDateGroup("2026-11-28", today), "overdue");
  assert.equal(projectDateGroup("2026-11-29", today), "today");
  assert.equal(projectDateGroup("2026-11-30", today), "tomorrow");
  assert.equal(projectDateGroup("2026-12-01", today), "this_week");
  assert.equal(projectDateGroup("2026-12-06", today), "this_week");
  assert.equal(projectDateGroup("2026-12-07", today), "later");
});

test("addDaysKey crosses month and year boundaries", () => {
  assert.equal(addDaysKey("2026-11-29", 2), "2026-12-01");
  assert.equal(addDaysKey("2026-12-31", 1), "2027-01-01");
  assert.equal(addDaysKey("2026-03-01", -1), "2026-02-28");
});
