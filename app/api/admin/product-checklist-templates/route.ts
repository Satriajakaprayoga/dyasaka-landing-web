import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';
import { apiErrorMessage } from '@/lib/api-error';
import type { ChecklistPhase } from '@/lib/types';

const validPhases: ChecklistPhase[] = [
  'design',
  'stock_check',
  'pickup',
  'installation',
  'return',
];

function cleanLabel(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= 200 ? trimmed : null;
}

/**
 * Admin-only CRUD for per-package checklist templates.
 *
 * Template rows are copied into a booking's checklist by
 * generate_booking_checklist() when the DP is received; they are
 * booking-wide (booking_item_id null), so they never touch rental
 * status. Changing a template does not rewrite existing bookings.
 */
export async function POST(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { product_id, phase, label, parent_id } = await req.json();

  if (!product_id || !validPhases.includes(phase)) {
    return NextResponse.json(
      { error: 'Product and a valid phase are required' },
      { status: 400 },
    );
  }

  const trimmed = cleanLabel(label);
  if (!trimmed) {
    return NextResponse.json(
      { error: 'Label is required (max 200 characters)' },
      { status: 400 },
    );
  }

  // Nesting is one level: the parent must be a top-level row of the
  // same product and phase, never another sub-item.
  let parentId: string | null = null;
  if (parent_id !== undefined && parent_id !== null && parent_id !== '') {
    if (typeof parent_id !== 'string') {
      return NextResponse.json({ error: 'Induk tidak valid' }, { status: 400 });
    }
    const { data: parent } = await supabase
      .from('product_checklist_templates')
      .select('id, product_id, phase, parent_id')
      .eq('id', parent_id)
      .maybeSingle();

    if (!parent || parent.product_id !== product_id) {
      return NextResponse.json(
        { error: 'Induk harus template dari produk yang sama' },
        { status: 400 },
      );
    }
    if (parent.parent_id !== null) {
      return NextResponse.json(
        { error: 'Sub-item hanya satu tingkat' },
        { status: 400 },
      );
    }
    if (parent.phase !== phase) {
      return NextResponse.json(
        { error: 'Fase sub-item harus sama dengan induk' },
        { status: 400 },
      );
    }
    parentId = parent.id;
  }

  const { data: lastRow } = await supabase
    .from('product_checklist_templates')
    .select('sort_order')
    .eq('product_id', product_id)
    .eq('phase', phase)
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data, error } = await supabase
    .from('product_checklist_templates')
    .insert({
      product_id,
      phase,
      label: trimmed,
      parent_id: parentId,
      sort_order: (lastRow?.sort_order ?? 0) + 10,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  return NextResponse.json({ template: data }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id, phase, label } = await req.json();

  if (!id) {
    return NextResponse.json({ error: 'Missing template id' }, { status: 400 });
  }

  const { data: current, error: readError } = await supabase
    .from('product_checklist_templates')
    .select('id, phase, parent_id')
    .eq('id', id)
    .maybeSingle();

  if (readError) {
    return NextResponse.json({ error: apiErrorMessage(readError) }, { status: 500 });
  }
  if (!current) {
    return NextResponse.json(
      { error: 'Template checklist tidak ditemukan.' },
      { status: 404 },
    );
  }

  const patch: Record<string, unknown> = {};

  if (phase !== undefined) {
    if (!validPhases.includes(phase)) {
      return NextResponse.json({ error: 'Invalid phase' }, { status: 400 });
    }
    if (phase !== current.phase && current.parent_id !== null) {
      return NextResponse.json(
        { error: 'Fase sub-item mengikuti induknya.' },
        { status: 400 },
      );
    }
    patch.phase = phase;
  }
  if (label !== undefined) {
    const trimmed = cleanLabel(label);
    if (!trimmed) {
      return NextResponse.json(
        { error: 'Label is required (max 200 characters)' },
        { status: 400 },
      );
    }
    patch.label = trimmed;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('product_checklist_templates')
    .update(patch)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  // A top-level row moved to another phase keeps its sub-items in the
  // same phase, so the checklist grouping stays consistent.
  if (
    typeof patch.phase === 'string' &&
    current.parent_id === null &&
    patch.phase !== current.phase
  ) {
    const { error: childError } = await supabase
      .from('product_checklist_templates')
      .update({ phase: patch.phase })
      .eq('parent_id', id);
    if (childError) {
      return NextResponse.json(
        { error: apiErrorMessage(childError) },
        { status: 500 },
      );
    }
  }

  return NextResponse.json({ template: data });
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
    return NextResponse.json({ error: 'Missing template id' }, { status: 400 });
  }

  // Sub-items are removed by the parent_id ON DELETE CASCADE.
  const { error } = await supabase
    .from('product_checklist_templates')
    .delete()
    .eq('id', id);

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
