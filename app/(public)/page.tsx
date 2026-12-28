import type { Metadata } from 'next';
import { supabase } from '@/lib/supabase';
import type { Category } from '@/lib/types';
import { getHomepageCategories } from '@/lib/featured-categories';
import { Hero } from '@/components/landing/Hero';
import { PackagesSection } from '@/components/landing/PackagesSection';
import { CategoryShowcase } from '@/components/landing/CategoryShowcase';
import {
  GallerySection,
  type GalleryImage,
} from '@/components/landing/GallerySection';
import { HowToOrder } from '@/components/landing/HowToOrder';
import { FaqSection } from '@/components/landing/FaqSection';
import { CtaBand } from '@/components/landing/CtaBand';
import type { LandingProduct } from '@/components/landing/ProductCard';

const FEATURED_LIMIT = 6;

// On-demand static: prerendered with no TTL — regenerated only when an
// admin mutation calls revalidatePublicCatalog() (lib/revalidate-public.ts).
// No time-based staleness window; edits purge the cache explicitly.

export const metadata: Metadata = {
  title: {
    absolute: 'Dyasaka Decoration — Dekorasi Balon untuk Momen Spesial',
  },
  description:
    'Jasa dekorasi balon untuk ulang tahun, pernikahan, baby shower, dan acara kantor. Lihat katalog paket dan cek ketersediaan tanggal acara Anda.',
  openGraph: {
    title: 'Dyasaka Decoration — Dekorasi Balon untuk Momen Spesial',
    description:
      'Jasa dekorasi balon untuk ulang tahun, pernikahan, baby shower, dan acara kantor. Lihat katalog paket dan cek ketersediaan tanggal acara Anda.',
    type: 'website',
    locale: 'id_ID',
  },
};

type GalleryRow = {
  id: string;
  image_url: string;
  product_id: string;
  products: { name: string } | null;
};

export default async function HomePage() {
  const [featured, categoryRows, galleryRows] = await Promise.all([
    supabase
      .from('products')
      // Explicit columns — anon only has column-level SELECT on products
      // (migration 20261025100000); `select=*` fails with permission denied.
      .select(
        'id, category_id, name, description, price, is_active, created_at, updated_at, product_images(image_url, sort_order), categories(name)',
      )
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(FEATURED_LIMIT),
    supabase.from('categories').select('*'),
    supabase
      .from('product_images')
      .select('id, image_url, product_id, products!inner(name)')
      .eq('products.is_active', true)
      .order('created_at', { ascending: false })
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true })
      .limit(24),
  ]);

  const products = (featured.data ?? []) as unknown as LandingProduct[];
  const categories = getHomepageCategories((categoryRows.data ?? []) as Category[]);

  const heroImage =
    products
      .map((product) => {
        const cover = [...product.product_images].sort(
          (a, b) => a.sort_order - b.sort_order,
        )[0];
        return cover ? { url: cover.image_url, alt: product.name } : null;
      })
      .find((image): image is { url: string; alt: string } => image !== null) ??
    null;

  const allGalleryImages: GalleryImage[] = (
    (galleryRows.data ?? []) as unknown as GalleryRow[]
  ).map((row) => ({
    url: row.image_url,
    productId: row.product_id,
    productName: row.products?.name ?? 'Dekorasi balon',
  }));
  // Show one photo per product first for variety, then fill with extra photos.
  const coverImages = allGalleryImages.filter(
    (image, index) =>
      allGalleryImages.findIndex((other) => other.productId === image.productId) === index,
  );
  const galleryImages = [
    ...coverImages,
    ...allGalleryImages.filter((image) => !coverImages.includes(image)),
  ].slice(0, 8);

  return (
    <main>
      <Hero image={heroImage} hasPackages={products.length > 0} />
      {products.length > 0 && <PackagesSection products={products} />}
      {categories.length > 0 && <CategoryShowcase categories={categories} />}
      <HowToOrder />
      {galleryImages.length > 0 && <GallerySection images={galleryImages} />}
      <FaqSection />
      <CtaBand />
    </main>
  );
}
