import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';
import { apiErrorMessage } from '@/lib/api-error';
import { parseProductSource } from '@/lib/product-source';
import { revalidatePublicCatalog } from '@/lib/revalidate-public';
import { isDuplicateProductName, normalizeProductName } from '@/lib/product-name';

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
  const checkName = sp.get('check_name');
  if (checkName !== null) {
    const categoryId = sp.get('category') ?? '';
    if (!categoryId || !checkName.trim()) {
      return NextResponse.json(
        { error: 'Kategori dan nama produk wajib diisi' },
        { status: 400 },
      );
    }

    const { data: products, error } = await supabase
      .from('products')
      .select('id, name')
      .eq('category_id', categoryId);

    if (error) {
      return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
    }

    return NextResponse.json({
      exists: isDuplicateProductName(
        checkName,
        products ?? [],
        sp.get('exclude_id') ?? undefined,
      ),
    });
  }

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

  if (!category_id || typeof name !== 'string' || !name.trim() || price == null) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
  }

  const cleanName = name.trim();
  const { data: sameCategoryProducts, error: duplicateReadError } = await supabase
    .from('products')
    .select('id, name')
    .eq('category_id', category_id);

  if (duplicateReadError) {
    return NextResponse.json(
      { error: apiErrorMessage(duplicateReadError) },
      { status: 500 },
    );
  }
  if (isDuplicateProductName(cleanName, sameCategoryProducts ?? [])) {
    return NextResponse.json(
      { error: 'Nama produk sudah digunakan dalam kategori ini.' },
      { status: 409 },
    );
  }

  // Optional children collected by the create form. Both lists are
  // inserted after the product row exists; an invalid row fails the whole
  // request instead of silently dropping data. A row may point at an
  // earlier top-level row through `parent_index` to become its sub-item
  // (one level only — a sub-item cannot be a parent).
  type DraftItem = {
    item_variant_id: string;
    quantity: number;
    is_included: boolean;
    is_show_public: boolean;
    parentIndex: number | null;
  };
  const items: DraftItem[] = [];
  if (body.items !== undefined) {
    if (!Array.isArray(body.items)) {
      return NextResponse.json({ error: 'items harus berupa array' }, { status: 400 });
    }
    for (let i = 0; i < body.items.length; i++) {
      const row = body.items[i] as Record<string, unknown>;
      const variantId = typeof row.item_variant_id === 'string' ? row.item_variant_id : '';
      const quantity = Number(row.quantity);
      if (!UUID_RE.test(variantId)) {
        return NextResponse.json(
          { error: `Isi paket baris ${i + 1}: varian tidak valid` },
          { status: 400 },
        );
      }
      if (!Number.isInteger(quantity) || quantity <= 0) {
        return NextResponse.json(
          { error: `Isi paket baris ${i + 1}: jumlah harus bilangan bulat > 0` },
          { status: 400 },
        );
      }

      let parentIndex: number | null = null;
      if (row.parent_index !== undefined && row.parent_index !== null) {
        const raw = Number(row.parent_index);
        if (!Number.isInteger(raw) || raw < 0 || raw >= i) {
          return NextResponse.json(
            { error: `Isi paket baris ${i + 1}: induk tidak valid` },
            { status: 400 },
          );
        }
        if (items[raw].parentIndex !== null) {
          return NextResponse.json(
            { error: `Isi paket baris ${i + 1}: sub-item hanya satu tingkat` },
            { status: 400 },
          );
        }
        parentIndex = raw;
      }

      items.push({
        item_variant_id: variantId,
        quantity,
        is_included: row.is_included !== false,
        is_show_public: row.is_show_public !== false,
        parentIndex,
      });
    }
  }

  const validPhases = ['design', 'stock_check', 'pickup', 'installation', 'return'];
  type DraftTemplate = {
    phase: string;
    label: string;
    sortOrder: number;
    parentIndex: number | null;
  };
  const templates: DraftTemplate[] = [];
  if (body.checklist_templates !== undefined) {
    if (!Array.isArray(body.checklist_templates)) {
      return NextResponse.json(
        { error: 'checklist_templates harus berupa array' },
        { status: 400 },
      );
    }
    for (let i = 0; i < body.checklist_templates.length; i++) {
      const row = body.checklist_templates[i] as Record<string, unknown>;
      const phase = typeof row.phase === 'string' ? row.phase : '';
      const label = typeof row.label === 'string' ? row.label.trim() : '';
      if (!validPhases.includes(phase)) {
        return NextResponse.json(
          { error: `Template checklist baris ${i + 1}: fase tidak valid` },
          { status: 400 },
        );
      }
      if (!label || label.length > 200) {
        return NextResponse.json(
          { error: `Template checklist baris ${i + 1}: label wajib (maks 200 karakter)` },
          { status: 400 },
        );
      }

      let parentIndex: number | null = null;
      if (row.parent_index !== undefined && row.parent_index !== null) {
        const raw = Number(row.parent_index);
        if (!Number.isInteger(raw) || raw < 0 || raw >= i) {
          return NextResponse.json(
            { error: `Template checklist baris ${i + 1}: induk tidak valid` },
            { status: 400 },
          );
        }
        if (templates[raw].parentIndex !== null) {
          return NextResponse.json(
            { error: `Template checklist baris ${i + 1}: sub-item hanya satu tingkat` },
            { status: 400 },
          );
        }
        if (templates[raw].phase !== phase) {
          return NextResponse.json(
            { error: `Template checklist baris ${i + 1}: fase sub-item harus sama dengan induk` },
            { status: 400 },
          );
        }
        parentIndex = raw;
      }

      templates.push({ phase, label, sortOrder: i * 10, parentIndex });
    }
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
      name: cleanName,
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

  // Parent exists now, so children can reference its id. Rows are
  // inserted parents-first because a sub-item needs its parent's id;
  // any failure rolls the whole product back.
  if (items.length > 0) {
    const itemIds: string[] = [];

    for (let i = 0; i < items.length; i++) {
      const row = items[i];
      if (row.parentIndex !== null) continue;

      const { data: inserted, error } = await supabase
        .from('product_items')
        .insert({
          product_id: data.id,
          item_variant_id: row.item_variant_id,
          quantity: row.quantity,
          is_included: row.is_included,
          is_show_public: row.is_show_public,
        })
        .select('id')
        .single();

      if (error) {
        // Keep the operation all-or-nothing: an orphan product with half
        // its package would be worse than asking the admin to retry.
        await supabase.from('products').delete().eq('id', data.id);
        return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
      }
      itemIds[i] = inserted.id;
    }

    const children = items
      .filter((row) => row.parentIndex !== null)
      .map((row) => ({
        product_id: data.id,
        item_variant_id: row.item_variant_id,
        quantity: row.quantity,
        is_included: row.is_included,
        is_show_public: row.is_show_public,
        parent_id: itemIds[row.parentIndex as number],
      }));

    if (children.length > 0) {
      const { error: itemsError } = await supabase
        .from('product_items')
        .insert(children);

      if (itemsError) {
        await supabase.from('products').delete().eq('id', data.id);
        return NextResponse.json({ error: apiErrorMessage(itemsError) }, { status: 500 });
      }
    }
  }

  if (templates.length > 0) {
    const templateIds: string[] = [];

    for (let i = 0; i < templates.length; i++) {
      const row = templates[i];
      if (row.parentIndex !== null) continue;

      const { data: inserted, error } = await supabase
        .from('product_checklist_templates')
        .insert({
          product_id: data.id,
          phase: row.phase,
          label: row.label,
          sort_order: row.sortOrder,
        })
        .select('id')
        .single();

      if (error) {
        await supabase.from('products').delete().eq('id', data.id);
        return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
      }
      templateIds[i] = inserted.id;
    }

    const children = templates
      .filter((row) => row.parentIndex !== null)
      .map((row) => ({
        product_id: data.id,
        phase: row.phase,
        label: row.label,
        sort_order: row.sortOrder,
        parent_id: templateIds[row.parentIndex as number],
      }));

    if (children.length > 0) {
      const { error: templatesError } = await supabase
        .from('product_checklist_templates')
        .insert(children);

      if (templatesError) {
        await supabase.from('products').delete().eq('id', data.id);
        return NextResponse.json(
          { error: apiErrorMessage(templatesError) },
          { status: 500 },
        );
      }
    }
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

  if (category_id !== undefined || name !== undefined) {
    const { data: currentProduct, error: currentProductError } = await supabase
      .from('products')
      .select('id, category_id, name')
      .eq('id', id)
      .single();

    if (currentProductError) {
      return NextResponse.json(
        { error: apiErrorMessage(currentProductError) },
        { status: currentProductError.code === 'PGRST116' ? 404 : 500 },
      );
    }

    const effectiveCategoryId = category_id ?? currentProduct.category_id;
    const effectiveName = name ?? currentProduct.name;
    if (typeof effectiveName !== 'string' || !effectiveName.trim()) {
      return NextResponse.json(
        { error: 'Nama produk wajib diisi' },
        { status: 400 },
      );
    }

    const { data: sameCategoryProducts, error: duplicateReadError } = await supabase
      .from('products')
      .select('id, name')
      .eq('category_id', effectiveCategoryId);

    if (duplicateReadError) {
      return NextResponse.json(
        { error: apiErrorMessage(duplicateReadError) },
        { status: 500 },
      );
    }
    if (
      isDuplicateProductName(
        effectiveName,
        sameCategoryProducts ?? [],
        currentProduct.id,
      )
    ) {
      return NextResponse.json(
        { error: 'Nama produk sudah digunakan dalam kategori ini.' },
        { status: 409 },
      );
    }

    updates.name = effectiveName.trim();
  }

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
