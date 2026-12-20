import Image from 'next/image';
import Link from 'next/link';
import type { Metadata } from 'next';
import { supabase } from '@/lib/supabase';
import { getGalleryPage } from '@/lib/gallery-pagination';

type GallerySearchParams = {
  page?: string | string[];
};

type GalleryRow = {
  id: string;
  image_url: string;
  sort_order: number;
  product_id: string;
  products: { name: string } | null;
};

export const metadata: Metadata = {
  title: { absolute: 'Galeri — Dyasaka Decoration' },
  description: 'Lihat hasil dekorasi balon Dyasaka Decoration dari berbagai acara.',
};

function pageHref(page: number) {
  return page <= 1 ? '/gallery' : `/gallery?page=${page}`;
}

export default async function GalleryPage(props: {
  searchParams: Promise<GallerySearchParams>;
}) {
  const searchParams = await props.searchParams;
  const requestedPage = Array.isArray(searchParams.page)
    ? searchParams.page[0]
    : searchParams.page;

  const countResult = await supabase
    .from('product_images')
    .select('id, products!inner(id)', { count: 'exact', head: true })
    .eq('products.is_active', true);

  const total = countResult.count ?? 0;
  const pagination = getGalleryPage(requestedPage, total);
  const { data, error } = await supabase
    .from('product_images')
    .select('id, image_url, sort_order, product_id, products!inner(name)')
    .eq('products.is_active', true)
    .order('created_at', { ascending: true })
    .order('product_id', { ascending: true })
    .order('sort_order', { ascending: true })
    .order('id', { ascending: true })
    .range(pagination.from, pagination.to);

  const images = (data ?? []) as unknown as GalleryRow[];
  const galleryError = countResult.error ?? error;

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-pink-600">Dyasaka Decoration</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">
            Galeri Hasil Karya
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-gray-600 sm:text-base">
            Lihat dekorasi dari berbagai acara. Pilih foto untuk membuka detail paketnya.
          </p>
        </div>
        <Link href="/catalog" className="text-sm font-semibold text-pink-700 hover:underline">
          Lihat katalog
        </Link>
      </div>

      {galleryError ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          Galeri tidak dapat dimuat. Silakan coba lagi.
        </p>
      ) : images.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-300 bg-white/70 px-6 py-16 text-center">
          <h2 className="text-lg font-semibold text-gray-900">Belum ada foto galeri</h2>
          <p className="mt-2 text-sm text-gray-600">Foto produk aktif akan tampil di halaman ini.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {images.map((image, index) => (
              <Link
                key={image.id}
                href={`/product/${image.product_id}`}
                className="group relative aspect-[4/5] overflow-hidden rounded-xl bg-pink-50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-pink-600"
              >
                <Image
                  src={image.image_url}
                  alt={image.products?.name ?? 'Dekorasi balon'}
                  fill
                  sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                  priority={index < 4}
                  className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/75 via-black/20 to-transparent px-3 pb-3 pt-10 text-sm font-medium text-white">
                  {image.products?.name ?? 'Lihat detail produk'}
                </span>
              </Link>
            ))}
          </div>

          <nav className="mt-9 flex items-center justify-center gap-3" aria-label="Navigasi halaman galeri">
            {pagination.page > 1 ? (
              <Link href={pageHref(pagination.page - 1)} className="rounded-xl border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-800 hover:border-pink-400 hover:text-pink-700">
                Sebelumnya
              </Link>
            ) : (
              <span aria-disabled="true" className="rounded-xl border border-gray-200 px-4 py-2 text-sm text-gray-400">
                Sebelumnya
              </span>
            )}
            <span className="text-sm text-gray-600" aria-live="polite">
              Halaman {pagination.page} dari {pagination.totalPages}
            </span>
            {pagination.page < pagination.totalPages ? (
              <Link href={pageHref(pagination.page + 1)} className="rounded-xl border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-800 hover:border-pink-400 hover:text-pink-700">
                Selanjutnya
              </Link>
            ) : (
              <span aria-disabled="true" className="rounded-xl border border-gray-200 px-4 py-2 text-sm text-gray-400">
                Selanjutnya
              </span>
            )}
          </nav>
        </>
      )}
    </main>
  );
}
