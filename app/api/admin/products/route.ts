import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';
import { apiErrorMessage } from '@/lib/api-error';
import { parseProductSource } from '@/lib/product-source';
import { revalidatePublicCatalog } from '@/lib/revalidate-public';

// PostgREST rejects non-uuid literals for uuid columns with a 400, so a
// malformed category param is ignored instead of failing the whole list.
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Paginated + filtered list for the admin products screen (infinite
// scroll). Query params: page, limit, search, category (id), status.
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
  const category = sp.get('category') ?? '';
  const status = sp.get('status') ?? 'all';

  let query = supabase
    .from('products')
    .select(
      '*, categories(name), product_images(image_url, sort_order), product_items(count)',
      { count: 'exact' },
    )
    .order('created_at', { ascending: false });

  if (search) {
    // PostgREST or= patterns treat commas/parens as filter syntax —
    // strip them so user input can't break the expression.
    const safe = search.replace(/[,()%\\]/g, ' ');
    query = query.or(`name.ilike.%${safe}%,description.ilike.%${safe}%`);
  }
  if (category && UUID_RE.test(category)) {
    query = query.eq('category_id', category);
  }
  if (status === 'active') query = query.eq('is_active', true);
  if (status === 'inactive') query = query.eq('is_active', false);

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

  const body = await req.json();
  const { category_id, name, description, price } = body;

  if (!category_id || !name || !price) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
  }

  const source = parseProductSource({
    cost_source: body.cost_source ?? 'recipe',
    vendor_id: body.vendor_id,
    vendor_price: body.vendor_price,
  });
  if (!source.ok) {
    return NextResponse.json({ error: source.error }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('products')
    .insert({
      category_id,
      name,
      description: description ?? null,
      price,
      ...source.fields,
      is_active: body.is_active ?? true,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  // New product may now appear on the landing/catalog.
  await revalidatePublicCatalog();
  return NextResponse.json({ product: data }, { status: 201 });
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
  const { id, category_id, name, description, price, is_active } = body;

  if (!id) {
    return NextResponse.json({ error: 'Missing product id' }, { status: 400 });
  }

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (category_id !== undefined) updates.category_id = category_id;
  if (name !== undefined) updates.name = name;
  if (description !== undefined) updates.description = description;
  if (price !== undefined) updates.price = price;
  if (is_active !== undefined) updates.is_active = is_active;

  // Validate only when the source or a vendor field is part of this
  // PATCH, so a name-only edit of a legacy row is never blocked. Absent
  // keys fall back to the stored values before applying the same rules.
  if (
    body.cost_source !== undefined ||
    body.vendor_id !== undefined ||
    body.vendor_price !== undefined
  ) {
    const { data: current, error: readError } = await supabase
      .from('products')
      .select('cost_source, vendor_id, vendor_price')
      .eq('id', id)
      .single();

    if (readError) {
      return NextResponse.json(
        { error: apiErrorMessage(readError) },
        { status: readError.code === 'PGRST116' ? 404 : 500 },
      );
    }

    const source = parseProductSource({
      cost_source:
        body.cost_source !== undefined ? body.cost_source : current.cost_source,
      vendor_id: body.vendor_id !== undefined ? body.vendor_id : current.vendor_id,
      vendor_price:
        body.vendor_price !== undefined ? body.vendor_price : current.vendor_price,
    });
    if (!source.ok) {
      return NextResponse.json({ error: source.error }, { status: 400 });
    }
    updates.cost_source = source.fields.cost_source;
    updates.vendor_id = source.fields.vendor_id;
    updates.vendor_price = source.fields.vendor_price;
  }

  const { data, error } = await supabase
    .from('products')
    .update(updates)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  // Name/price/active state all render on the public pages.
  await revalidatePublicCatalog();
  return NextResponse.json({ product: data });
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
    return NextResponse.json({ error: 'Missing product id' }, { status: 400 });
  }

  // Grab image rows first so we can clean up storage after the delete.
  // product_images rows are removed automatically (ON DELETE CASCADE),
  // but the storage objects are not.
  const { data: images } = await supabase
    .from('product_images')
    .select('image_url')
    .eq('product_id', id);

  const { error } = await supabase.from('products').delete().eq('id', id);

  if (error) {
    // 23503 = foreign key violation: product still referenced by
    // bookings (ON DELETE RESTRICT). The UI pre-checks this, so this
    // only fires on a race.
    if (error.code === '23503') {
      return NextResponse.json(
        { error: 'Produk tidak dapat dihapus karena masih dipakai booking.' },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  // Best-effort storage cleanup — DB is already consistent at this point.
  const paths = (images ?? [])
    .map((i) => i.image_url.split('/product-images/')[1])
    .filter(Boolean) as string[];

  if (paths.length > 0) {
    await supabase.storage.from('product-images').remove(paths);
  }

  // Product gone — its page must 404 and the landing/catalog refresh.
  await revalidatePublicCatalog();
  return NextResponse.json({ ok: true });
}
