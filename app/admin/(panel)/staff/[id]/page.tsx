import { createServerSupabase } from "@/lib/supabase-server";
import { notFound } from "next/navigation";
import type {
  BookingStaff,
  StaffMember,
  StaffPayroll,
  TransactionCategory,
} from "@/lib/types";
import {
  isAssignmentDue,
  netPayments,
  payrollStatus,
  summarizeStaffPay,
  type StaffPaymentInput,
} from "@/lib/staff-pay";
import { todayKey } from "@/lib/date";
import StaffPayActions, {
  type StaffAssignmentPayRow,
  type StaffPayrollRow,
} from "@/components/admin/StaffPayActions";
import {
  BackLink,
  Badge,
  Breadcrumbs,
  Card,
  formatRupiah,
} from "@/components/admin/ui";

type AssignmentWithBooking = BookingStaff & {
  booking: {
    id: string;
    customer_name: string;
    event_date: string;
    status: string;
    theme: string | null;
  } | null;
};

export default async function StaffDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const params = await props.params;
  const supabase = await createServerSupabase();

  const [staffRes, assignmentsRes, payrollsRes, paymentsRes, categoriesRes] =
    await Promise.all([
      supabase.from("staff").select("*").eq("id", params.id).maybeSingle(),
      supabase
        .from("booking_staff")
        .select(
          "*, booking:bookings(id, customer_name, event_date, status, theme)",
        )
        .eq("staff_id", params.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("staff_payrolls")
        .select("*")
        .eq("staff_id", params.id)
        .order("period_start", { ascending: false }),
      supabase
        .from("transactions")
        .select(
          "id, staff_id, direction, amount, transaction_date, description, booking_staff_id, staff_payroll_id, reverses_transaction_id",
        )
        .eq("staff_id", params.id)
        .order("transaction_date", { ascending: false }),
      supabase
        .from("transaction_categories")
        .select("*")
        .eq("is_active", true)
        .eq("direction", "out")
        .order("sort_order"),
    ]);

  const staff = staffRes.data as StaffMember | null;
  if (!staff) {
    notFound();
  }

  const assignments = (assignmentsRes.data ??
    []) as unknown as AssignmentWithBooking[];
  const payrolls = (payrollsRes.data ?? []) as StaffPayroll[];
  const payments = (paymentsRes.data ?? []) as unknown as StaffPaymentInput[];
  const categories = (categoriesRes.data ?? []) as TransactionCategory[];

  const today = todayKey();
  const summary = summarizeStaffPay(staff.id, {
    assignments,
    payrolls,
    payments,
    today,
  });
  const { byAssignment, byPayroll } = netPayments(payments);

  const assignmentRows: StaffAssignmentPayRow[] = assignments.map((a) => {
    const paid = byAssignment[a.id] ?? 0;
    const due = isAssignmentDue(a, today);
    return {
      id: a.id,
      staff_id: a.staff_id,
      role: a.role,
      note: a.note,
      planned_pay: Number(a.planned_pay),
      status: a.status,
      booking: a.booking,
      paid,
      remaining: Math.max(Number(a.planned_pay) - paid, 0),
      due,
    };
  });

  const payrollRows: StaffPayrollRow[] = payrolls.map((p) => {
    const paid = byPayroll[p.id] ?? 0;
    return {
      ...p,
      base_amount: Number(p.base_amount),
      adjustment: Number(p.adjustment),
      amount: Number(p.amount),
      paid,
      remaining: Math.max(Number(p.amount) - paid, 0),
      status: payrollStatus(Number(p.amount), paid),
    };
  });

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-4 flex items-center justify-between gap-4">
        <Breadcrumbs
          items={[
            { label: "Dashboard", href: "/admin" },
            { label: "Staff", href: "/admin/staff" },
            { label: staff.name },
          ]}
        />
        <BackLink href="/admin/staff" />
      </div>

      <div className="mb-6 flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold text-foreground">{staff.name}</h1>
        {staff.role && <Badge tone="blue">{staff.role}</Badge>}
        <Badge tone={staff.is_active ? "green" : "gray"}>
          {staff.is_active ? "Aktif" : "Nonaktif"}
        </Badge>
      </div>

      <Card className="mb-4 p-4">
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-xs text-muted-foreground">Gaji pokok</dt>
            <dd className="text-foreground">
              {staff.base_salary != null && staff.base_salary_period
                ? `${formatRupiah(Number(staff.base_salary))} / ${
                    staff.base_salary_period === "monthly" ? "bulan" : "minggu"
                  }`
                : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Tarif event</dt>
            <dd className="text-foreground">
              {staff.event_rate != null
                ? `${formatRupiah(Number(staff.event_rate))} / event`
                : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Terkumpul</dt>
            <dd className="text-foreground">{formatRupiah(summary.earned)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Sudah dibayar</dt>
            <dd className="text-foreground">{formatRupiah(summary.paid)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Sisa</dt>
            <dd className="font-medium text-foreground">
              {formatRupiah(summary.remaining)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Akan datang</dt>
            <dd className="text-foreground">{formatRupiah(summary.upcoming)}</dd>
          </div>
        </dl>
      </Card>

      <StaffPayActions
        staff={staff}
        assignments={assignmentRows}
        payrolls={payrollRows}
        categories={categories}
      />
    </div>
  );
}
