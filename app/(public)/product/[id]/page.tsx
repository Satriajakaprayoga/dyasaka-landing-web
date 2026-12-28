import { supabase } from '@/lib/supabase';
import { buildWhatsAppInquiryLink } from '@/lib/booking-helpers';
import { getWhatsAppNumber } from '@/lib/company-profile';
import { resolveSocialEmbed } from '@/lib/social-embed';
import SocialEmbedFrame from '@/components/SocialEmbedFrame';
import { AvailabilityCalendar } from '@/components/AvailabilityCalendar';
import ProductGallery from './ProductGallery';
import BookingModal from './BookingModal';
import type { Product, ProductImage } from '@/lib/types';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';

// On-demand static: active products are prerendered at build; ids not
// in that snapshot (new products, reactivated ones) render on first
// request and are then cached. Pages stay cached with no TTL —
// regenerated only when an admin mutation calls
// revalidatePublicCatalog() (lib/revalidate-public.ts), which purges
// every /product/[id] page at once. No time-based staleness.
export async function generateStaticParams() {
  const { data } = await supabase
    .from('products')
    // Explicit columns — anon only has column-level SELECT on products.
    .select('id')

  return (data ?? []).map((p) => ({ id: p.id }));
}

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL;

type ProductWithCategory = Product & { categories: { name: string } | null };

type RecipeRow = {
  id: string;
  quantity: number;
  item_variants: {
    color: string | null;
    size: string | null;
    items: { name: string } | null;
  } | null;
};

type RecipeItem = { id: string; quantity: number; name: string; details: string };

/**
 * Single fetch shared by the page and generateMetadata (React cache
 * dedupes both calls into one DB roundtrip).
 */
const getProductData = cache(async (id: string) => {
  const [productRes, imagesRes, recipeRes] = await Promise.all([
    supabase
      .from('products')
      // Explicit columns — anon only has column-level SELECT on products
      // (migration 20261025100000); `select=*` fails with permission denied.
      .select(
        'id, category_id, name, description, price, is_active, created_at, updated_at, categories(name)',
      )
      .eq('id', id)
      .eq('is_active', true)
      .maybeSingle(),

    supabase
      .from('product_images')
      .select('*')
      .eq('product_id', id)
      .order('sort_order', { ascending: true }),

    supabase
      .from('product_items')
      // Only rows the admin flagged for public display; the include
      // flag is booking-pricing only and stays admin-facing.
      .select('id, quantity, item_variants(color, size, items(name))')
      .eq('product_id', id)
      .eq('is_show_public', true),
  ]);

  const product = (productRes.data ?? null) as unknown as ProductWithCategory | null;
  if (!product) return null;

  const images = (imagesRes.data ?? []) as ProductImage[];
  // Untyped client infers embeds as arrays; PostgREST returns objects for
  // child→parent embeds (product_items → item_variants → items).
  const recipe = (recipeRes.data ?? []) as unknown as RecipeRow[];

  return { product, images, recipe };
});

export async function generateMetadata(props: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await props.params;
  const result = await getProductData(id);
  if (!result) {
    return { title: { absolute: 'Produk tidak ditemukan — Dyasaka Decoration' } };
  }
  return {
    title: { absolute: `${result.product.name} — Dyasaka Decoration` },
    description:
      result.product.description ??
      `Sewa dekorasi balon ${result.product.name} dari Dyasaka Decoration untuk ulang tahun, wedding, dan acara spesial lainnya.`,
  };
}

function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z"
      />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function toRecipeItems(recipe: RecipeRow[]): RecipeItem[] {
  return recipe
    .map((row) => {
      const variant = row.item_variants;
      const name = variant?.items?.name;
      if (!name) return null;
      const details = [variant?.color, variant?.size].filter(Boolean).join(', ');
      return { id: row.id, quantity: row.quantity, name, details };
    })
    .filter((item): item is RecipeItem => item !== null);
}

export default async function ProductPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const result = await getProductData(id);
  if (!result) return notFound();

  const { product, images, recipe } = result;
  const recipeItems = toRecipeItems(recipe);
  const categoryName = product.categories?.name ?? null;

  const whatsappNumber = await getWhatsAppNumber();
  const waLink = whatsappNumber
    ? buildWhatsAppInquiryLink({
        phoneNumber: whatsappNumber,
        productName: product.name,
      })
    : null;

  // Fetch social media links from product_social_links
  const { data: socialLinks, error: socialError } = await supabase
    .from('product_social_links')
    .select('*')
    .eq('product_id', product.id)
    .order('sort_order', { ascending: true });

  if (socialError) {
    console.error('Gagal memuat link sosial:', socialError.message);
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    ...(product.description ? { description: product.description } : {}),
    ...(images.length > 0 ? { image: images.map((img) => img.image_url) } : {}),
    ...(socialLinks && socialLinks.length > 0
      ? { url: socialLinks[0].url }
      : {}),
    offers: {
      '@type': 'Offer',
      priceCurrency: 'IDR',
      price: product.price,
      availability: 'https://schema.org/InStock',
      ...(SITE_URL ? { url: `${SITE_URL}/product/${product.id}` } : {}),
    },
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:py-10">
      <Link
        href="/catalog"
        className="inline-flex items-center gap-1 text-sm font-medium text-[#5c4a35] transition hover:text-[#8a5a12]"
      >
        &lsaquo; Kembali ke Katalog
      </Link>

      <div className="mt-6 grid gap-10 lg:grid-cols-2">
        <ProductGallery name={product.name} images={images} />

        {/* Buy box */}
        <div>
          {categoryName && (
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8a5a12]">
              {categoryName}
            </p>
          )}
          <h1 className="mt-2 text-4xl leading-[1.05] text-[#352513] sm:text-5xl">
            {product.name}
          </h1>
          <p className="mt-4 font-display text-3xl text-[#352513]">
            Rp {product.price.toLocaleString("id-ID")}
          </p>

          {product.description && (
            <div className="mt-8">
              <h2 className="font-display text-2xl text-[#352513]">Deskripsi</h2>
              <p className="mt-2 whitespace-pre-line text-[15px] leading-relaxed text-[#5c4a35]">
                {product.description}
              </p>
            </div>
          )}

          <div className="mt-8 rounded-3xl border border-[#352513]/10 bg-[#faf5eb] p-6">
            <h2 className="font-display text-2xl text-[#352513]">
              Tertarik dengan paket ini?
            </h2>
            <p className="mt-1 text-sm text-[#5c4a35]">
              Konsultasi tema, tanggal, dan harga langsung dengan admin kami.
            </p>
            {waLink && (
              <a
                href={waLink}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[#352513] px-5 py-3.5 text-sm font-semibold text-[#F6EEDF] transition hover:bg-[#4a3823] active:scale-[0.98]"
              >
                <WhatsAppIcon className="h-5 w-5" /> Tanya via WhatsApp
              </a>
            )}

            <div
              className="my-4 flex items-center gap-3 text-xs text-[#6b5843]"
              aria-hidden="true"
            >
              <span className="h-px flex-1 bg-[#352513]/10" /> atau langsung booking
              <span className="h-px flex-1 bg-[#352513]/10" />
            </div>

            <BookingModal
              productId={product.id}
              productName={product.name}
              whatsappNumber={whatsappNumber}
            />
          </div>

          {recipeItems.length > 0 && (
            <div className="mt-8">
              <h2 className="font-display text-2xl text-[#352513]">Paket Termasuk</h2>
              <ul className="mt-4 space-y-2.5">
                {recipeItems.map((item) => (
                  <li key={item.id} className="flex items-start gap-2.5 text-[15px] text-[#5c4a35]">
                    <CheckIcon className="mt-1 h-4 w-4 shrink-0 text-[#8a5a12]" />
                    <span>
                      <span className="font-semibold text-gray-900">
                        {item.quantity}&times;
                      </span>{' '}
                      {item.name}
                      {item.details && (
                        <span className="text-gray-500"> &middot; {item.details}</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Social Media Links. A single video/post/reel plays inline; a
          channel or profile link cannot be embedded, so it stays a link.
          resolveSocialEmbed() decides which, by URL (lib/social-embed.ts). */}
      {socialLinks && socialLinks.length > 0 && (
        <div className="mt-8">
          <h2 className="mb-3 font-display text-2xl text-[#352513]">Sosial Media</h2>
          <ul className="space-y-5">
            {socialLinks.map((link) => {
              const platform = link.social_media.trim().toLowerCase();
              const displayName =
                platform === 'youtube'
                  ? 'YouTube'
                  : platform === 'instagram'
                    ? 'Instagram'
                    : platform === 'tiktok'
                      ? 'TikTok'
                      : platform === 'facebook'
                        ? 'Facebook'
                        : link.social_media;
              const embed = resolveSocialEmbed(platform, link.url);

              return (
                <li key={link.id} className="space-y-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-medium text-gray-700">
                      {displayName}
                    </span>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-[#8a5a12] hover:underline"
                    >
                      {['youtube', 'instagram', 'tiktok', 'facebook'].includes(
                        platform,
                      )
                        ? `Buka ${displayName}`
                        : 'Buka link'}
                    </a>
                    {embed && (
                      <span className="text-xs text-gray-400">
                        · dapat diputar di sini
                      </span>
                    )}
                  </div>

                  {embed && (
                    <SocialEmbedFrame
                      embed={embed}
                      title={`${displayName} untuk ${product.name}`}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Availability */}
      <section
        className="mt-12 border-t border-[#352513]/10 pt-8"
        aria-labelledby="availability-heading"
      >
        <h2 id="availability-heading" className="font-display text-2xl text-[#352513]">
          Cek Ketersediaan Tanggal
        </h2>
        <p className="mt-1 max-w-lg text-sm text-[#5c4a35]">
          Hijau berarti tanggal masih tersedia, merah berarti sudah penuh. Pilih tanggal
          yang diinginkan, lalu konfirmasi lewat WhatsApp.
        </p>
        <div className="mt-5">
          <AvailabilityCalendar compact />
        </div>
      </section>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
    </main>
  );
}