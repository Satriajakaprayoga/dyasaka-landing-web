import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';
import { apiErrorMessage } from '@/lib/api-error';
import { periodsOverlap } from '@/lib/staff-pay';
import type { BaseSalaryPeriod } from '@/lib/types';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function clean(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * Base-salary payroll obligations. Status is never stored — it is
 * derived from ledger rows linked through `transactions.staff_payroll_id`.
 * A payroll can be deleted only while no payment references it.
 */
export async function POST(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json();
  const staffId = clean(body.staff_id);
  if (!staffId) {
    return NextResponse.json({ error: 'Staff wajib dipilih' }, { status: 400 });
  }

  const periodType = clean(body.period_type);
  if (periodType !== 'weekly' && periodType !== 'monthly') {
    return NextResponse.json(
      { error: 'Periode harus mingguan atau bulanan' },
      { status: 400 },
    );
  }

  const periodStart = clean(body.period_start);
  const periodEnd = clean(body.period_end);
  if (
    !periodStart ||
    !periodEnd ||
    !ISO_DATE.test(periodStart) ||
    !ISO_DATE.test(periodEnd)
  ) {
    return NextResponse.json(
      { error: 'Tanggal periode tidak valid' },
      { status: 400 },
    );
  }
  if (periodEnd < periodStart) {
    return NextResponse.json(
      { error: 'Tanggal akhir periode harus setelah tanggal mulai' },
      { status: 400 },
    );
  }

  const { data: staff } = await supabase
    .from('staff')
    .select('id, base_salary, base_salary_period')
    .eq('id', staffId)
    .maybeSingle();

  if (!staff) {
    return NextResponse.json({ error: 'Staff tidak ditemukan' }, { status: 404 });
  }
  if (
    staff.base_salary == null ||
    staff.base_salary_period !== (periodType as BaseSalaryPeriod)
  ) {
    return NextResponse.json(
      { error: 'Staff ini tidak punya gaji pokok untuk periode tersebut' },
      { status: 400 },
    );
  }

  // Overlap check (inclusive): two payrolls may not cover the same day.
  const { data: overlapping } = await supabase
    .from('staff_payrolls')
    .select('id, period_start, period_end')
    .eq('staff_id', staffId)
    .lte('period_start', periodEnd)
    .gte('period_end', periodStart);

  if (
    (overlapping ?? []).some((p) =>
      periodsOverlap(periodStart, periodEnd, p.period_start, p.period_end),
    )
  ) {
    return NextResponse.json(
      { error: 'Periode gaji ini sudah dibuat' },
      { status: 409 },
    );
  }

  const adjustment =
    body.adjustment === null || body.adjustment === undefined || body.adjustment === ''
      ? 0
      : Number(body.adjustment);
  if (!Number.isFinite(adjustment)) {
    return NextResponse.json({ error: 'Penyesuaian tidak valid' }, { status: 400 });
  }

  const amount = Number(staff.base_salary) + adjustment;
  if (amount < 0) {
    return NextResponse.json(
      { error: 'Nominal gaji tidak boleh negatif' },
      { status: 400 },
    );
  }

  // `amount` is a generated column — never insert it.
  const { data, error } = await supabase
    .from('staff_payrolls')
    .insert({
      staff_id: staffId,
      period_type: periodType,
      period_start: periodStart,
      period_end: periodEnd,
      base_amount: staff.base_salary,
      adjustment,
      note: clean(body.note),
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json(
        { error: 'Periode gaji ini sudah dibuat' },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  return NextResponse.json({ payroll: data }, { status: 201 });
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
    return NextResponse.json({ error: 'Missing payroll id' }, { status: 400 });
  }

  const { data: payroll } = await supabase
    .from('staff_payrolls')
    .select('id')
    .eq('id', id)
    .maybeSingle();

  if (!payroll) {
    return NextResponse.json(
      { error: 'Tagihan gaji tidak ditemukan' },
      { status: 404 },
    );
  }

  const { count } = await supabase
    .from('transactions')
    .select('id', { count: 'exact', head: true })
    .eq('staff_payroll_id', id);

  if ((count ?? 0) > 0) {
    return NextResponse.json(
      { error: 'Tagihan gaji yang sudah dibayar tidak bisa dihapus' },
      { status: 409 },
    );
  }

  const { error } = await supabase.from('staff_payrolls').delete().eq('id', id);

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
