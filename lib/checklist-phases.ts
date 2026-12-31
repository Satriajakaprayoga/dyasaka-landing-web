import type { ChecklistItem, ChecklistPhase } from "./types.ts";

/** Fixed operational order of the booking checklist. */
export const phaseOrder: readonly ChecklistPhase[] = [
  "design",
  "stock_check",
  "pickup",
  "installation",
  "return",
];

/** Admin-facing phase titles, shared by the panel and template editor. */
export const phaseTitles: Record<ChecklistPhase, string> = {
  design: "Desain",
  stock_check: "Persiapan",
  pickup: "Muat Barang",
  installation: "Instalasi",
  return: "Bongkar & Cek",
};

export type PhaseState = "complete" | "current" | "locked" | "empty";

export type PhaseSummary = {
  key: ChecklistPhase;
  total: number;
  done: number;
  /** total > 0 and every row is `done` */
  complete: boolean;
  state: PhaseState;
};

/**
 * Derive which checklist phase is actionable.
 *
 * Nothing is stored: the current phase is the first non-empty phase that
 * is not fully `done`, later incomplete phases are locked, and phases
 * with no rows are skipped. Un-marking a row in an earlier phase makes
 * that phase current again without touching later complete phases.
 */
export function buildChecklistFlow(
  rows: Pick<ChecklistItem, "phase" | "status">[],
): {
  phases: PhaseSummary[];
  currentKey: ChecklistPhase | null;
  allComplete: boolean;
} {
  const counts = new Map<ChecklistPhase, { total: number; done: number }>();
  for (const key of phaseOrder) counts.set(key, { total: 0, done: 0 });

  for (const row of rows) {
    const bucket = counts.get(row.phase);
    if (!bucket) continue;
    bucket.total += 1;
    if (row.status === "done") bucket.done += 1;
  }

  const phases: PhaseSummary[] = phaseOrder.map((key) => {
    const { total, done } = counts.get(key)!;
    return {
      key,
      total,
      done,
      complete: total > 0 && done === total,
      state: total === 0 ? "empty" : "locked",
    };
  });

  const current = phases.find((p) => p.total > 0 && !p.complete);

  for (const phase of phases) {
    if (phase.total === 0) {
      phase.state = "empty";
    } else if (phase.complete) {
      phase.state = "complete";
    } else if (phase === current) {
      phase.state = "current";
    } else {
      phase.state = "locked";
    }
  }

  return {
    phases,
    currentKey: current?.key ?? null,
    allComplete: phases.some((p) => p.total > 0) && current === undefined,
  };
}
