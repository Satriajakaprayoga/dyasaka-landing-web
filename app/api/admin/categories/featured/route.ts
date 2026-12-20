import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';
import { apiErrorMessage } from '@/lib/api-error';
import { revalidatePublicCatalog } from '@/lib/revalidate-public';
import type { Category } from '@/lib/types';

async function hasProductWriteAccess(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  userId: string,
) {
  const { data, error } = await supabase
    .from('profiles')
    .select('role, is_active')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data?.is_active) return false;
  if (data.role === 'owner') return true;

  const { data: permission, error: permissionError } = await supabase
    .from('role_permissions')
    .select('access')
    .eq('role', data.role)
    .eq('module', 'products')
    .maybeSingle();

  return !permissionError && permission?.access === 'manage';
}

export async function GET() {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!(await hasProductWriteAccess(supabase, user.id))) {
    return NextResponse.json({ error: 'Anda tidak memiliki akses untuk mengatur kategori.' }, { status: 403 });
  }

  const { data, error } = await supabase
    .from('categories')
    .select('id, name, slug, featured_order')
    .not('featured_order', 'is', null)
    .order('featured_order');

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  return NextResponse.json({ items: (data ?? []) as Category[] });
}

export async function PUT(req: NextRequest) {
  const supabase = await createServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!(await hasProductWriteAccess(supabase, user.id))) {
    return NextResponse.json({ error: 'Anda tidak memiliki akses untuk mengatur kategori.' }, { status: 403 });
  }

  const body: unknown = await req.json().catch(() => null);
  const categoryIds =
    body && typeof body === 'object' && 'categoryIds' in body
      ? (body as { categoryIds: unknown }).categoryIds
      : null;

  if (
    !Array.isArray(categoryIds) ||
    categoryIds.length > 6 ||
    !categoryIds.every((id): id is string => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) ||
    new Set(categoryIds).size !== categoryIds.length
  ) {
    return NextResponse.json(
      { error: 'Pilih maksimal 6 kategori yang berbeda.' },
      { status: 400 },
    );
  }

  const { error } = await supabase.rpc('set_featured_categories', {
    p_category_ids: categoryIds,
  });

  if (error) {
    if (error.code === '22023') {
      return NextResponse.json({ error: 'Kategori yang dipilih tidak valid.' }, { status: 400 });
    }
    if (error.code === '42501') {
      return NextResponse.json({ error: 'Anda tidak memiliki akses untuk mengatur kategori.' }, { status: 403 });
    }
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  await revalidatePublicCatalog();
  return NextResponse.json({ ok: true });
}
