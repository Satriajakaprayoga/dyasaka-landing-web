import { NextRequest, NextResponse } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { createServerSupabase } from '@/lib/supabase-server';
import { apiErrorMessage } from '@/lib/api-error';
import {
  revalidateInvoices,
  revalidatePublicCatalog,
} from '@/lib/revalidate-public';

/**
 * Admin-only. Edits the single company profile row (§8). There is no
 * POST: the row is seeded by migration and no INSERT policy exists,
 * so the one-row invariant holds at the database level.
 */
export async function PATCH(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json();

  // Allow-list so clients can never touch id/updated_at.
  const allowed = [
    'company_name',
    'logo_url',
    'favicon_url',
    'address',
    'phone',
    'whatsapp_number',
    'email',
    'instagram_url',
    'facebook_url',
    'tiktok_url',
  ] as const;

  const updates: Record<string, unknown> = {};
  for (const key of allowed) {
    if (body[key] !== undefined) updates[key] = body[key];
  }

  // Empty string means "clear" for the nullable fields.
  for (const key of allowed) {
    if (key !== 'company_name' && updates[key] === '') updates[key] = null;
  }

  if (
    updates.company_name !== undefined &&
    String(updates.company_name).trim() === ''
  ) {
    return NextResponse.json(
      { error: 'Nama perusahaan wajib diisi' },
      { status: 400 },
    );
  }

  const { data: existing } = await supabase
    .from('company_profile')
    .select('id')
    .limit(1)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json(
      { error: 'Profil perusahaan belum di-seed — jalankan migrasi §8' },
      { status: 404 },
    );
  }

  const { data, error } = await supabase
    .from('company_profile')
    .update(updates)
    .eq('id', existing.id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  // Address / phone / email / logo render LIVE on public invoice pages
  // (only company_name is snapshotted at issue time).
  await revalidateInvoices();
  // WhatsApp number is shown on the landing page, footer, and product pages.
  await revalidatePublicCatalog();
  // Favicon is read by the root layout metadata and the manifest.
  revalidateTag('company-profile', 'max');
  revalidatePath('/', 'layout');
  return NextResponse.json({ profile: data });
}
