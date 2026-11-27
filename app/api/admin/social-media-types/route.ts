import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';
import { apiErrorMessage } from '@/lib/api-error';
import { revalidatePublicCatalog } from '@/lib/revalidate-public';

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

  let query = supabase
    .from('social_media_types')
    .select('*', { count: 'exact' })
    .order('sort_order')
    .order('name');

  if (search) {
    query = query.ilike('name', `%${search}%`);
  }

  const from = (page - 1) * limit;
  const { data, error, count } = await query.range(from, from + limit - 1);

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  const total = count ?? 0;
  return NextResponse.json({
    items: data ?? [],
    total,
    hasMore: from + (data?.length ?? 0) < total,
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

  const { name, display_name, icon_url, domain, sort_order, is_active } = await req.json();

  if (!name) {
    return NextResponse.json({ error: 'Name is required' }, { status: 400 });
  }

  // Check for duplicate name
  const { data: existing } = await supabase
    .from('social_media_types')
    .select('id')
    .eq('name', name)
    .single();

  if (existing) {
    return NextResponse.json({ error: 'Nama tipe sosial media sudah ada' }, { status: 409 });
  }

  const { data, error } = await supabase
    .from('social_media_types')
    .insert({
      name,
      // display_name is NOT NULL; the create form only sends `name`.
      display_name: display_name || name,
      icon_url,
      domain,
      sort_order: sort_order ?? 0,
      is_active: is_active ?? true,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  await revalidatePublicCatalog();
  return NextResponse.json({ social_media_type: data }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id, name, display_name, icon_url, domain, sort_order, is_active } = await req.json();

  if (!id || !name) {
    return NextResponse.json({ error: 'Missing id or name' }, { status: 400 });
  }

  // Check for duplicate name (excluding current record)
  const { data: existing } = await supabase
    .from('social_media_types')
    .select('id')
    .eq('name', name)
    .neq('id', id)
    .single();

  if (existing) {
    return NextResponse.json({ error: 'Nama tipe sosial media sudah ada' }, { status: 409 });
  }

  const { data, error } = await supabase
    .from('social_media_types')
    .update({ name, display_name, icon_url, domain, sort_order, is_active })
    .eq('id', id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  await revalidatePublicCatalog();
  return NextResponse.json({ social_media_type: data });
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
    return NextResponse.json({ error: 'Missing social media type id' }, { status: 400 });
  }

  // product_social_links.social_media references social_media_types.name,
  // so resolve the name first and count by that.
  const { data: type, error: typeError } = await supabase
    .from('social_media_types')
    .select('name')
    .eq('id', id)
    .single();

  if (typeError || !type) {
    return NextResponse.json({ error: 'Tipe sosial media tidak ditemukan' }, { status: 404 });
  }

  // Check if still referenced by product links
  const { count: productCount } = await supabase
    .from('product_social_links')
    .select('id', { count: 'exact', head: true })
    .eq('social_media', type.name);

  if (productCount && productCount > 0) {
    return NextResponse.json(
      { error: 'Tipe sosial media tidak dapat dihapus karena masih dipakai link produk.' },
      { status: 409 },
    );
  }

  const { error } = await supabase.from('social_media_types').delete().eq('id', id);

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  await revalidatePublicCatalog();
  return NextResponse.json({ ok: true });
}