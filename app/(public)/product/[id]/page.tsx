import { supabase } from '@/lib/supabase';
import { buildWhatsAppInquiryLink } from '@/lib/booking-helpers';
import {
  SOCIAL_PLATFORM_LABELS,
  resolveSocialEmbed,
  type SocialEmbed,
} from '@/lib/social-embed';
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

const BUSINESS_WHATSAPP_NUMBER = process.env.NEXT_PUBLIC_BUSINESS_WA_NUMBER ?? '';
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

type SocialEntry = {
  id: string;
  url: string;
  label: string;
  embed: SocialEmbed | null;
};

type EmbeddableEntry = SocialEntry & { embed: SocialEmbed };

/** Narrows to links that can play inline, so cards take a real embed. */
function hasEmbed(link: SocialEntry): link is EmbeddableEntry {
  return link.embed !== null;
}

/** Kartu satu tautan sosial: pemutar (bila media) + label platform. */
function SocialCard({
  label,
  url,
  embed,
  productName,
}: {
  label: string;
  url: string;
  embed: SocialEmbed;
  productName: string;
}) {
  return (
    <div className="flex flex-col gap-2.5 rounded-2xl border border-gray-100 bg-white p-2.5">
      <SocialEmbedFrame
        embed={embed}
        title={`${label} untuk ${productName}`}
        className="mx-auto"
      />
      <div className="mt-auto flex items-center justify-between gap-2 px-0.5 pb-0.5">
        <span className="truncate text-xs font-semibold text-gray-700">
          {label}
        </span>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Buka ${label} di tab baru`}
          className="shrink-0 text-xs font-medium text-pink-600 transition hover:underline"
        >
          Buka <span aria-hidden="true">↗</span>
        </a>
      </div>
    </div>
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

  const waLink = buildWhatsAppInquiryLink({
    phoneNumber: BUSINESS_WHATSAPP_NUMBER,
    productName: product.name,
  });

  // Fetch social media links from product_social_links
  const { data: socialLinks, error: socialError } = await supabase
    .from('product_social_links')
    .select('*')
    .eq('product_id', product.id)
    .order('sort_order', { ascending: true });

  if (socialError) {
    console.error('Gagal memuat link sosial:', socialError.message);
  }

  // Group by what the customer can actually do with each link: a landscape
  // video, a vertical clip/post, or a plain account link that cannot embed.
  // Keeping the three apart stops the "why is this one only a link?" mix-up.
  const socialEntries: SocialEntry[] = (socialLinks ?? []).map((link) => {
    const platform = link.social_media.trim().toLowerCase();
    const label = SOCIAL_PLATFORM_LABELS[platform] ?? link.social_media.trim();
    return {
      id: link.id,
      url: link.url,
      label,
      embed: resolveSocialEmbed(platform, link.url),
    };
  });
  const embeddable = socialEntries.filter(hasEmbed);
  const socialVideos = embeddable.filter((link) => link.embed.layout === 'video');
  const socialClips = embeddable.filter((link) => link.embed.layout !== 'video');
  const socialProfiles = socialEntries.filter((link) => !link.embed);
  const hasSocialMedia = socialEntries.length > 0;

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
    <main className="mx-auto max-w-6xl px-4 py-8">
      <Link
        href="/catalog"
        className="inline-flex items-center gap-1 text-sm font-medium text-gray-500 transition:hover:text-pink-600"
      >
        &lsaquo; Kembali ke Katalog
      </Link>

      <div className="mt-6 grid gap-10 lg:grid-cols-2">
        <ProductGallery name={product.name} images={images} />

        {/* Buy box */}
        <div>
          {categoryName && (
            <p className="text-[11px] font-medium uppercase tracking-wider text-pink-600">
              {categoryName}
            </p>
          )}
          <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-gray-900">
            {product.name}
          </h1>
          <p className="mt-3 text-3xl font-bold text-pink-600">
            Rp {product.price.toLocaleString("id-ID")}
          </p>

          {product.description && (
            <div className="mt-8">
              <h2 className="font-semibold text-gray-900">Deskripsi</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-gray-600">
                {product.description}
              </p>
            </div>
          )}

          <div className="mt-8 rounded-2xl border border-gray-100 bg-gray-50 p-5">
            <h2 className="font-semibold text-gray-900">Tertarik dengan paket ini?</h2>
            <p className="mt-1 text-sm text-gray-500">
              Konsultasi tema, tanggal, dan harga langsung dengan admin kami.
            </p>
            <a
              href={waLink}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-green-600 px-5 py-3 text-sm font-semibold text-white transition:hover:bg-green-700 active:scale-[0.98]"
            >
              <WhatsAppIcon className="h-5 w-5" /> Tanya via WhatsApp
            </a>

            <div
              className="my-3 flex items-center gap-3 text-xs text-gray-500"
              aria-hidden="true"
            >
              <span className="h-px flex-1 bg-gray-200" /> atau langsung booking
              <span className="h-px flex-1 bg-gray-200" />
            </div>

            <BookingModal productId={product.id} productName={product.name} />
          </div>

          {recipeItems.length > 0 && (
            <div className="mt-8">
              <h2 className="font-semibold text-gray-900">Paket Termasuk</h2>
              <ul className="mt-3 space-y-2">
                {recipeItems.map((item) => (
                  <li key={item.id} className="flex items-start gap-2.5 text-sm text-gray-600">
                    <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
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

      {/* Social media, grouped by what each link does: landscape videos,
          vertical reels/posts, and account links that cannot embed.
          resolveSocialEmbed() decides the group by URL (lib/social-embed.ts). */}
      {hasSocialMedia && (
        <section
          className="mt-10 border-t border-gray-100 pt-8"
          aria-labelledby="sosial-media-heading"
        >
          <h2
            id="sosial-media-heading"
            className="text-lg font-semibold text-gray-900"
          >
            Sosial Media
          </h2>
          <p className="mt-1 max-w-xl text-sm text-gray-500">
            Hasil dekorasi dari akun kami — putar langsung di sini atau buka
            akunnya.
          </p>

          {socialVideos.length > 0 && (
            <div className="mt-6">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-gray-500">
                Video
              </h3>
              <div className="grid gap-4 items-start sm:grid-cols-2">
                {socialVideos.map((link) => (
                  <SocialCard
                    key={link.id}
                    label={link.label}
                    url={link.url}
                    embed={link.embed}
                    productName={product.name}
                  />
                ))}
              </div>
            </div>
          )}

          {socialClips.length > 0 && (
            <div className="mt-6">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-gray-500">
                Reels &amp; postingan
              </h3>
              <div className="grid grid-cols-2 items-start gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {socialClips.map((link) => (
                  <SocialCard
                    key={link.id}
                    label={link.label}
                    url={link.url}
                    embed={link.embed}
                    productName={product.name}
                  />
                ))}
              </div>
            </div>
          )}

          {socialProfiles.length > 0 && (
            <div className="mt-6">
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-gray-500">
                Akun &amp; tautan
              </h3>
              <div className="flex flex-wrap gap-2">
                {socialProfiles.map((link) => (
                  <a
                    key={link.id}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3.5 py-2 text-sm text-gray-700 transition hover:border-pink-300 hover:text-pink-600"
                  >
                    {link.label}
                    <span aria-hidden="true">↗</span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Availability */}
      <section
        className="mt-12 border-t border-gray-100 pt-8"
        aria-labelledby="availability-heading"
      >
        <h2 id="availability-heading" className="text-lg font-semibold text-gray-900">
          Cek Ketersediaan Tanggal
        </h2>
        <p className="mt-1 max-w-lg text-sm text-gray-500">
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