import type { BaseSalaryPeriod } from './types.ts';

export type StaffPayFields = {
  base_salary: number | null;
  base_salary_period: BaseSalaryPeriod | null;
  event_rate: number | null;
};

export type StaffPayrollStatus = 'unpaid' | 'partial' | 'paid';

export type AssignmentPayInput = {
  id: string;
  staff_id: string;
  planned_pay: number;
  status: string;
  booking: { event_date: string; status: string } | null;
};

export type PayrollPayInput = {
  id: string;
  staff_id: string;
  amount: number;
};

export type StaffPaymentInput = {
  staff_id: string | null;
  booking_staff_id: string | null;
  staff_payroll_id: string | null;
  direction: 'in' | 'out';
  amount: number;
};

export type StaffPaySummary = {
  earned: number;
  paid: number;
  remaining: number;
  due: number;
  upcoming: number;
};

function money(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (text === '') return null;
  return Number(text);
}

/**
 * Validate the optional base salary pair and the optional event rate.
 * A base salary without its period (or the reverse) is rejected so the
 * DB pair constraint never turns into a 500.
 */
export function parseStaffPayFields(input: {
  base_salary?: unknown;
  base_salary_period?: unknown;
  event_rate?: unknown;
}): { ok: true; fields: StaffPayFields } | { ok: false; error: string } {
  const baseSalary = money(input.base_salary);
  if (baseSalary !== null && (!Number.isFinite(baseSalary) || baseSalary < 0)) {
    return { ok: false, error: 'Gaji pokok tidak boleh negatif' };
  }

  const rawPeriod =
    input.base_salary_period === null || input.base_salary_period === undefined
      ? ''
      : String(input.base_salary_period).trim();
  if (rawPeriod !== '' && rawPeriod !== 'weekly' && rawPeriod !== 'monthly') {
    return {
      ok: false,
      error: 'Periode gaji pokok harus mingguan atau bulanan',
    };
  }
  const period: BaseSalaryPeriod | null =
    rawPeriod === '' ? null : rawPeriod;

  if ((baseSalary === null) !== (period === null)) {
    return {
      ok: false,
      error: 'Gaji pokok dan periode gaji pokok harus diisi bersamaan',
    };
  }

  const eventRate = money(input.event_rate);
  if (eventRate !== null && (!Number.isFinite(eventRate) || eventRate < 0)) {
    return { ok: false, error: 'Tarif event tidak boleh negatif' };
  }

  return {
    ok: true,
    fields: {
      base_salary: baseSalary,
      base_salary_period: period,
      event_rate: eventRate,
    },
  };
}

/**
 * Event pay becomes due once the event is over (or the booking is done);
 * an event dated today already counts as due.
 */
export function isAssignmentDue(
  assignment: AssignmentPayInput,
  today: string,
): boolean {
  if (!assignment.booking) return false;
  return (
    assignment.booking.status === 'done' ||
    assignment.booking.event_date <= today
  );
}

export function payrollStatus(
  amount: number,
  netPaid: number,
): StaffPayrollStatus {
  if (amount <= 0) return 'paid';
  if (netPaid <= 0) return 'unpaid';
  if (netPaid >= amount) return 'paid';
  return 'partial';
}

/**
 * Net each linked amount: `out` pays, `in` (a reversal) subtracts.
 */
export function netPayments(payments: StaffPaymentInput[]): {
  byAssignment: Record<string, number>;
  byPayroll: Record<string, number>;
  total: number;
} {
  const byAssignment: Record<string, number> = {};
  const byPayroll: Record<string, number> = {};
  let total = 0;

  for (const p of payments) {
    const signed = p.direction === 'out' ? Number(p.amount) : -Number(p.amount);
    total += signed;
    if (p.booking_staff_id) {
      byAssignment[p.booking_staff_id] =
        (byAssignment[p.booking_staff_id] ?? 0) + signed;
    }
    if (p.staff_payroll_id) {
      byPayroll[p.staff_payroll_id] =
        (byPayroll[p.staff_payroll_id] ?? 0) + signed;
    }
  }

  return { byAssignment, byPayroll, total };
}

/**
 * Staff totals. `earned` includes upcoming event pay; `remaining` and
 * `due`/`upcoming` only count what is still unpaid. Cancelled
 * assignments (or cancelled bookings) are never counted; money already
 * paid still appears in `paid`.
 */
export function summarizeStaffPay(
  staffId: string,
  input: {
    assignments: AssignmentPayInput[];
    payrolls: PayrollPayInput[];
    payments: StaffPaymentInput[];
    today: string;
  },
): StaffPaySummary {
  const assignments = input.assignments.filter(
    (a) =>
      a.staff_id === staffId &&
      a.status !== 'cancelled' &&
      a.booking?.status !== 'cancelled',
  );
  const payrolls = input.payrolls.filter((p) => p.staff_id === staffId);
  const payments = input.payments.filter((p) => p.staff_id === staffId);

  const { byAssignment, byPayroll, total: paid } = netPayments(payments);

  let earned = 0;
  let due = 0;
  let upcoming = 0;

  for (const a of assignments) {
    earned += Number(a.planned_pay);
    const remaining = Math.max(
      Number(a.planned_pay) - (byAssignment[a.id] ?? 0),
      0,
    );
    if (isAssignmentDue(a, input.today)) due += remaining;
    else upcoming += remaining;
  }

  let payrollRemaining = 0;
  for (const p of payrolls) {
    earned += Number(p.amount);
    payrollRemaining += Math.max(Number(p.amount) - (byPayroll[p.id] ?? 0), 0);
  }

  return {
    earned,
    paid,
    remaining: due + payrollRemaining,
    due,
    upcoming,
  };
}

/** Inclusive on both ends: two periods sharing a single day overlap. */
export function periodsOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}
