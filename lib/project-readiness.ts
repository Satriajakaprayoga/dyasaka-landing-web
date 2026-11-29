import type {
  BookingStaffStatus,
  ChecklistPhase,
  ChecklistStatus,
} from "./types.ts";
import { addDaysKey } from "./date.ts";

/**
 * Phases that must be finished before a project counts as ready to leave:
 * the design is agreed, everything is prepared/printed, and the goods and
 * tools are loaded. Installation and teardown happen after departure.
 */
const readyPhases: readonly ChecklistPhase[] = [
  "design",
  "stock_check",
  "pickup",
];

export type ReadinessBlocker =
  | { code: "checklist_missing" }
  | { code: "checklist_incomplete"; done: number; total: number }
  | { code: "stock_need_order"; count: number }
  | { code: "staff_planned"; count: number };

export type ProjectDateGroup =
  | "overdue"
  | "today"
  | "tomorrow"
  | "this_week"
  | "later";

/**
 * Decide whether an event is operationally ready.
 *
 * There is deliberately no DP check here: the project query has already
 * gated on `dp_received_at`, so a project evaluated by this helper is
 * always a paid deal.
 */
export function assessProjectReadiness({
  checklist,
  staff,
}: {
  checklist: { phase: ChecklistPhase; status: ChecklistStatus }[];
  staff: { status: BookingStaffStatus }[];
}): { ready: boolean; blockers: ReadinessBlocker[] } {
  const blockers: ReadinessBlocker[] = [];

  const required = checklist.filter((row) =>
    readyPhases.includes(row.phase),
  );
  const done = required.filter((row) => row.status === "done").length;

  if (required.length === 0) {
    blockers.push({ code: "checklist_missing" });
  } else if (done < required.length) {
    blockers.push({
      code: "checklist_incomplete",
      done,
      total: required.length,
    });
  }

  const needOrder = checklist.filter(
    (row) => row.phase === "stock_check" && row.status === "need_order",
  ).length;
  if (needOrder > 0) {
    blockers.push({ code: "stock_need_order", count: needOrder });
  }

  // A project with no assignments at all is fine — some events need no
  // helper. Only an assignment still waiting for confirmation blocks it.
  const planned = staff.filter((s) => s.status === "planned").length;
  if (planned > 0) {
    blockers.push({ code: "staff_planned", count: planned });
  }

  return { ready: blockers.length === 0, blockers };
}

/** Bucket an event date relative to the business's today key. */
export function projectDateGroup(
  eventDate: string,
  today: string,
): ProjectDateGroup {
  if (eventDate < today) return "overdue";
  if (eventDate === today) return "today";
  if (eventDate === addDaysKey(today, 1)) return "tomorrow";
  if (eventDate <= addDaysKey(today, 7)) return "this_week";
  return "later";
}
