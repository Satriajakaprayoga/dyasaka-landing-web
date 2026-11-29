import test from "node:test";
import assert from "node:assert/strict";
import {
  isAssignmentDue,
  parseStaffPayFields,
  payrollStatus,
  periodsOverlap,
  summarizeStaffPay,
} from "./staff-pay.ts";

test("parseStaffPayFields rejects half a base salary", () => {
  assert.equal(
    parseStaffPayFields({ base_salary: "2000000", base_salary_period: "" }).ok,
    false,
  );
  assert.equal(
    parseStaffPayFields({ base_salary: "", base_salary_period: "monthly" }).ok,
    false,
  );
});

test("parseStaffPayFields accepts empty components and rejects negatives", () => {
  assert.deepEqual(
    parseStaffPayFields({
      base_salary: "",
      base_salary_period: "",
      event_rate: "150000",
    }),
    {
      ok: true,
      fields: { base_salary: null, base_salary_period: null, event_rate: 150000 },
    },
  );
  assert.equal(parseStaffPayFields({ event_rate: "-1" }).ok, false);
});

test("isAssignmentDue counts today and done bookings", () => {
  const base = { id: "a1", staff_id: "s1", planned_pay: 150000, status: "planned" };
  assert.equal(
    isAssignmentDue(
      { ...base, booking: { event_date: "2026-11-29", status: "confirmed" } },
      "2026-11-29",
    ),
    true,
  );
  assert.equal(
    isAssignmentDue(
      { ...base, booking: { event_date: "2026-11-30", status: "confirmed" } },
      "2026-11-29",
    ),
    false,
  );
  assert.equal(
    isAssignmentDue(
      { ...base, booking: { event_date: "2026-12-05", status: "done" } },
      "2026-11-29",
    ),
    true,
  );
});

test("payrollStatus handles unpaid, partial, paid and zero", () => {
  assert.equal(payrollStatus(2000000, 0), "unpaid");
  assert.equal(payrollStatus(2000000, 500000), "partial");
  assert.equal(payrollStatus(2000000, 2000000), "paid");
  assert.equal(payrollStatus(0, 0), "paid");
});

test("summarizeStaffPay excludes cancelled and splits due/upcoming", () => {
  const summary = summarizeStaffPay("s1", {
    today: "2026-11-29",
    assignments: [
      {
        id: "a1",
        staff_id: "s1",
        planned_pay: 150000,
        status: "confirmed",
        booking: { event_date: "2026-11-20", status: "confirmed" },
      },
      {
        id: "a2",
        staff_id: "s1",
        planned_pay: 150000,
        status: "confirmed",
        booking: { event_date: "2026-11-29", status: "confirmed" },
      },
      {
        id: "a3",
        staff_id: "s1",
        planned_pay: 150000,
        status: "confirmed",
        booking: { event_date: "2026-12-05", status: "confirmed" },
      },
      {
        id: "a4",
        staff_id: "s1",
        planned_pay: 999000,
        status: "cancelled",
        booking: { event_date: "2026-11-20", status: "confirmed" },
      },
    ],
    payrolls: [
      { id: "p1", staff_id: "s1", amount: 2000000 },
      { id: "p2", staff_id: "s1", amount: 500000 },
    ],
    payments: [
      {
        staff_id: "s1",
        booking_staff_id: "a1",
        staff_payroll_id: null,
        direction: "out",
        amount: 150000,
      },
      {
        staff_id: "s1",
        booking_staff_id: "a2",
        staff_payroll_id: null,
        direction: "out",
        amount: 50000,
      },
      {
        staff_id: "s1",
        booking_staff_id: null,
        staff_payroll_id: "p1",
        direction: "out",
        amount: 2000000,
      },
    ],
  });

  assert.deepEqual(summary, {
    earned: 2950000,
    paid: 2200000,
    remaining: 600000,
    due: 100000,
    upcoming: 150000,
  });
});

test("summarizeStaffPay nets reversal rows", () => {
  const summary = summarizeStaffPay("s1", {
    today: "2026-11-29",
    assignments: [
      {
        id: "a1",
        staff_id: "s1",
        planned_pay: 150000,
        status: "confirmed",
        booking: { event_date: "2026-11-20", status: "confirmed" },
      },
    ],
    payrolls: [],
    payments: [
      {
        staff_id: "s1",
        booking_staff_id: "a1",
        staff_payroll_id: null,
        direction: "out",
        amount: 150000,
      },
      {
        staff_id: "s1",
        booking_staff_id: "a1",
        staff_payroll_id: null,
        direction: "in",
        amount: 50000,
      },
    ],
  });
  assert.equal(summary.paid, 100000);
  assert.equal(summary.due, 50000);
});

test("periodsOverlap includes touching days", () => {
  assert.equal(
    periodsOverlap("2026-11-01", "2026-11-30", "2026-11-30", "2026-12-06"),
    true,
  );
  assert.equal(
    periodsOverlap("2026-11-01", "2026-11-07", "2026-11-08", "2026-11-14"),
    false,
  );
});
