import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';
import { apiErrorMessage } from '@/lib/api-error';
import { todayKey } from '@/lib/date';
import {
  parseStaffPayFields,
  summarizeStaffPay,
  type AssignmentPayInput,
  type PayrollPayInput,
  type StaffPaymentInput,
  type StaffPaySummary,
} from '@/lib/staff-pay';

function clean(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

// Paginated list for the admin staff screen (infinite scroll). Query
// params: page, limit, search (name, phone, role, pay_basis, notes).
export async function GET(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const sp = new URL(req.url).searchParams;
  const page = Math.max(1, Number(sp.get('page')) || 1);
  const limit = Math.min(50, Math.max(1, Number(sp.get('limit')) || 12));
  const search = (sp.get('search') ?? '').trim();

  // id tiebreaker keeps pagination deterministic — same-name rows
  // would otherwise shuffle between batches.
  let query = supabase
    .from('staff')
    .select('*', { count: 'exact' })
    .order('name')
    .order('id');

  if (search) {
    // Strip commas/parens/backslashes — or= patterns treat them as
    // filter syntax, so user input could otherwise break the expression.
    const safe = search.replace(/[,()%\\]/g, ' ');
    query = query.or(
      `name.ilike.%${safe}%,phone.ilike.%${safe}%,role.ilike.%${safe}%,pay_basis.ilike.%${safe}%,notes.ilike.%${safe}%`,
    );
  }

  const from = (page - 1) * limit;
  const { data, error, count } = await query.range(from, from + limit - 1);

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  const total = count ?? 0;
  const rows = data ?? [];

  // Pay summaries for this page only (12 rows): three batched queries,
  // reduced in JS. No SQL view — keeps RLS/invoker semantics simple.
  const summaryByStaff = new Map<string, StaffPaySummary>();
  const staffIds = rows.map((s) => s.id);

  if (staffIds.length > 0) {
    const [assignRes, payrollRes, payRes] = await Promise.all([
      supabase
        .from('booking_staff')
        .select(
          'id, staff_id, planned_pay, status, booking:bookings(event_date, status)',
        )
        .in('staff_id', staffIds),
      supabase
        .from('staff_payrolls')
        .select('id, staff_id, amount')
        .in('staff_id', staffIds),
      supabase
        .from('transactions')
        .select(
          'staff_id, booking_staff_id, staff_payroll_id, direction, amount',
        )
        .in('staff_id', staffIds),
    ]);

    const firstError = assignRes.error ?? payrollRes.error ?? payRes.error;
    if (firstError) {
      return NextResponse.json(
        { error: apiErrorMessage(firstError) },
        { status: 500 },
      );
    }

    const assignments = (assignRes.data ?? []) as unknown as AssignmentPayInput[];
    const payrolls = (payrollRes.data ?? []) as PayrollPayInput[];
    const payments = (payRes.data ?? []) as StaffPaymentInput[];
    const today = todayKey();

    for (const s of rows) {
      summaryByStaff.set(
        s.id,
        summarizeStaffPay(s.id, { assignments, payrolls, payments, today }),
      );
    }
  }

  return NextResponse.json({
    items: rows.map((s) => ({
      ...s,
      summary: summaryByStaff.get(s.id)!,
    })),
    total,
    hasMore: from + rows.length < total,
  });
}

export async function POST(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json();
  const name = clean(body.name);
  if (!name) {
    return NextResponse.json({ error: 'Nama staff wajib diisi' }, { status: 400 });
  }
  if (name.length > 100) {
    return NextResponse.json(
      { error: 'Nama staff maksimal 100 karakter' },
      { status: 400 },
    );
  }

  const pay = parseStaffPayFields({
    base_salary: body.base_salary,
    base_salary_period: body.base_salary_period,
    event_rate: body.event_rate,
  });
  if (!pay.ok) {
    return NextResponse.json({ error: pay.error }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('staff')
    .insert({
      name,
      phone: clean(body.phone),
      role: clean(body.role),
      pay_basis: clean(body.pay_basis),
      ...pay.fields,
      notes: clean(body.notes),
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  return NextResponse.json({ staff: data }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json();
  const { id } = body;
  if (!id) {
    return NextResponse.json({ error: 'Missing staff id' }, { status: 400 });
  }

  // Allow-list: only these fields are writable.
  const patch: Record<string, unknown> = {};
  if (body.name !== undefined) {
    const name = clean(body.name);
    if (!name) {
      return NextResponse.json({ error: 'Nama staff wajib diisi' }, { status: 400 });
    }
    if (name.length > 100) {
      return NextResponse.json(
        { error: 'Nama staff maksimal 100 karakter' },
        { status: 400 },
      );
    }
    patch.name = name;
  }
  if (body.phone !== undefined) patch.phone = clean(body.phone);
  if (body.role !== undefined) patch.role = clean(body.role);
  if (body.pay_basis !== undefined) patch.pay_basis = clean(body.pay_basis);
  if (body.notes !== undefined) patch.notes = clean(body.notes);
  if (body.is_active !== undefined) patch.is_active = Boolean(body.is_active);

  // Validate the salary pair only when one of the money fields is part
  // of this PATCH, merging the stored values for absent keys.
  if (
    body.base_salary !== undefined ||
    body.base_salary_period !== undefined ||
    body.event_rate !== undefined
  ) {
    const { data: current, error: readError } = await supabase
      .from('staff')
      .select('base_salary, base_salary_period, event_rate')
      .eq('id', id)
      .single();

    if (readError) {
      return NextResponse.json(
        { error: apiErrorMessage(readError) },
        { status: readError.code === 'PGRST116' ? 404 : 500 },
      );
    }

    const pay = parseStaffPayFields({
      base_salary:
        body.base_salary !== undefined ? body.base_salary : current.base_salary,
      base_salary_period:
        body.base_salary_period !== undefined
          ? body.base_salary_period
          : current.base_salary_period,
      event_rate:
        body.event_rate !== undefined ? body.event_rate : current.event_rate,
    });
    if (!pay.ok) {
      return NextResponse.json({ error: pay.error }, { status: 400 });
    }
    patch.base_salary = pay.fields.base_salary;
    patch.base_salary_period = pay.fields.base_salary_period;
    patch.event_rate = pay.fields.event_rate;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: 'No changes' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('staff')
    .update(patch)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  return NextResponse.json({ staff: data });
}

export async function DELETE(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const id = new URL(req.url).searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Missing staff id' }, { status: 400 });
  }

  const { error } = await supabase.from('staff').delete().eq('id', id);

  if (error) {
    // 23503 = foreign_key_violation: booking_staff restricts the delete
    // so pay history stays intact — steer the admin to deactivation.
    if (error.code === '23503') {
      return NextResponse.json(
        {
          error:
            'Staff ini masih memiliki penugasan atau riwayat gaji — nonaktifkan saja sebagai gantinya',
        },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
