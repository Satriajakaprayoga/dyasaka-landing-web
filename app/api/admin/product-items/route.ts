import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';
import { apiErrorMessage } from '@/lib/api-error';
import { revalidatePublicCatalog } from '@/lib/revalidate-public';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Admin-only CRUD for product recipes ("Isi Paket").
 * POST upserts on (product_id, item_variant_id) — adding the same
 * variant twice updates the quantity instead of duplicating the row
 * (unique index uniq_product_items_product_variant).
 * GET ?product_id= lists one product's recipe for the lazy-fetch
 * expansion on the products list cards.
 */
export async function GET(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const productId = new URL(req.url).searchParams.get('product_id');
  if (!productId) {
    return NextResponse.json(
      { error: 'Missing product id' },
      { status: 400 },
    );
  }

  const { data, error } = await supabase
    .from('product_items')
    .select('id, item_variant_id, parent_id, quantity, is_included, is_show_public, item_variants(color, size, items(name))')
    .eq('product_id', productId)
    .order('id');

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  return NextResponse.json({ items: data ?? [] });
}

export async function POST(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const {
    product_id,
    item_variant_id,
    quantity,
    is_included,
    is_show_public,
    parent_id,
  } = await req.json();

  if (!product_id || !item_variant_id) {
    return NextResponse.json(
      { error: 'Product and variant are required' },
      { status: 400 },
    );
  }

  const qty = Number(quantity);
  if (!Number.isInteger(qty) || qty <= 0) {
    return NextResponse.json(
      { error: 'Quantity must be a positive integer' },
      { status: 400 },
    );
  }

  // Nesting is one level: the parent must be a top-level row of the
  // same product, never another sub-item.
  let parentId: string | null = null;
  if (parent_id !== undefined && parent_id !== null && parent_id !== '') {
    if (typeof parent_id !== 'string') {
      return NextResponse.json({ error: 'Induk tidak valid' }, { status: 400 });
    }
    const { data: parent } = await supabase
      .from('product_items')
      .select('id, product_id, parent_id')
      .eq('id', parent_id)
      .maybeSingle();

    if (!parent || parent.product_id !== product_id) {
      return NextResponse.json(
        { error: 'Induk harus item dari paket yang sama' },
        { status: 400 },
      );
    }
    if (parent.parent_id !== null) {
      return NextResponse.json(
        { error: 'Sub-item hanya satu tingkat' },
        { status: 400 },
      );
    }
    parentId = parent.id;
  }

  const { data, error } = await supabase
    .from('product_items')
    .upsert(
      {
        product_id,
        item_variant_id,
        parent_id: parentId,
        quantity: qty,
        // Defaults true — absent flags keep the add-form defaults.
        is_included: is_included !== false,
        is_show_public: is_show_public !== false,
      },
      { onConflict: 'product_id,item_variant_id' },
    )
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  // Recipe rows render in "Paket Termasuk" on the product page.
  await revalidatePublicCatalog();
  return NextResponse.json({ product_item: data }, { status: 201 });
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
  const {
    id,
    item_variant_id,
    parent_id,
    quantity,
    is_included,
    is_show_public,
  } = body;

  if (!id) {
    return NextResponse.json(
      { error: 'Missing product item id' },
      { status: 400 },
    );
  }

  const patch: Record<string, unknown> = {};

  // Editing a sub-item can change its variant or move it under another
  // parent. Both need the current row's product to enforce the same
  // one-level nesting rules as POST.
  if (item_variant_id !== undefined || parent_id !== undefined) {
    const { data: current, error: readError } = await supabase
      .from('product_items')
      .select('id, product_id')
      .eq('id', id)
      .maybeSingle();

    if (readError) {
      return NextResponse.json(
        { error: apiErrorMessage(readError) },
        { status: 500 },
      );
    }
    if (!current) {
      return NextResponse.json(
        { error: 'Baris isi paket tidak ditemukan.' },
        { status: 404 },
      );
    }

    if (item_variant_id !== undefined) {
      if (
        typeof item_variant_id !== 'string' ||
        !UUID_RE.test(item_variant_id)
      ) {
        return NextResponse.json(
          { error: 'Varian tidak valid.' },
          { status: 400 },
        );
      }
      patch.item_variant_id = item_variant_id;
    }

    if (parent_id !== undefined) {
      if (parent_id === null || parent_id === '') {
        patch.parent_id = null;
      } else if (typeof parent_id !== 'string') {
        return NextResponse.json({ error: 'Induk tidak valid' }, { status: 400 });
      } else {
        if (parent_id === id) {
          return NextResponse.json(
            { error: 'Baris tidak bisa menjadi induk dirinya sendiri.' },
            { status: 400 },
          );
        }
        const { data: parent } = await supabase
          .from('product_items')
          .select('id, product_id, parent_id')
          .eq('id', parent_id)
          .maybeSingle();

        if (!parent || parent.product_id !== current.product_id) {
          return NextResponse.json(
            { error: 'Induk harus item dari paket yang sama' },
            { status: 400 },
          );
        }
        if (parent.parent_id !== null) {
          return NextResponse.json(
            { error: 'Sub-item hanya satu tingkat' },
            { status: 400 },
          );
        }
        patch.parent_id = parent.id;
      }
    }
  }

  if (quantity !== undefined) {
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty <= 0) {
      return NextResponse.json(
        { error: 'Quantity must be a positive integer' },
        { status: 400 },
      );
    }
    patch.quantity = qty;
  }
  if (typeof is_included === 'boolean') {
    patch.is_included = is_included;
  }
  if (typeof is_show_public === 'boolean') {
    patch.is_show_public = is_show_public;
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('product_items')
    .update(patch)
    .eq('id', id)
    .select()
    .single();

  if (error) {
    // Two positions in one package cannot use the same variant (unique
    // index), e.g. when an edit picks a variant already listed.
    if (error.code === '23505') {
      return NextResponse.json(
        { error: 'Varian itu sudah ada di paket ini.' },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  await revalidatePublicCatalog();
  return NextResponse.json({ product_item: data });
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
    return NextResponse.json(
      { error: 'Missing product item id' },
      { status: 400 },
    );
  }

  // Sub-items are removed by the parent_id ON DELETE CASCADE.
  const { error } = await supabase.from('product_items').delete().eq('id', id);

  if (error) {
    // Surfaces RESTRICT violations, e.g. the underlying variant is
    // protected by its own RESTRICT chain.
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  await revalidatePublicCatalog();
  return NextResponse.json({ ok: true });
}
