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
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8a5a12]">
            Galeri
          </p>
          <h1 className="mt-2 font-display text-4xl leading-tight text-[#352513] sm:text-5xl">
            Galeri Hasil Karya
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#5c4a35] sm:text-base">
            Lihat dekorasi dari berbagai acara. Pilih foto untuk membuka detail paketnya.
          </p>
        </div>
        <Link
          href="/catalog"
          className="rounded-full border border-[#352513]/20 px-4 py-2 text-sm font-semibold text-[#352513] transition hover:border-[#352513]/50 hover:bg-[#352513]/5"
        >
          Lihat katalog
        </Link>
      </div>

      {galleryError ? (
        <p role="alert" className="rounded-xl border border-[#ecc4b7] bg-[#f7e3dc] px-4 py-3 text-sm text-[#8f3f2a]">
          Galeri tidak dapat dimuat. Silakan coba lagi.
        </p>
      ) : images.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[#352513]/20 bg-white/70 px-6 py-16 text-center">
          <h2 className="font-display text-2xl text-[#352513]">Belum ada foto galeri</h2>
          <p className="mt-2 text-sm text-[#5c4a35]">Foto produk aktif akan tampil di halaman ini.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {images.map((image, index) => (
              <Link
                key={image.id}
                href={`/product/${image.product_id}`}
                className="group relative aspect-4/5 overflow-hidden rounded-2xl bg-[#f2e9d9] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8a5a12]"
              >
                <Image
                  src={image.image_url}
                  alt={image.products?.name ?? 'Dekorasi balon'}
                  fill
                  sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 25vw"
                  priority={index < 4}
                  className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <span className="absolute inset-x-0 bottom-0 hidden translate-y-2 bg-linear-to-t from-[#1f1408]/80 via-[#1f1408]/20 to-transparent px-4 pb-4 pt-12 text-sm font-medium text-[#fffdf8] opacity-0 transition duration-200 group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100 sm:block">
                  {image.products?.name ?? 'Lihat detail produk'}
                </span>
              </Link>
            ))}
          </div>

          <nav className="mt-9 flex items-center justify-center gap-3" aria-label="Navigasi halaman galeri">
            {pagination.page > 1 ? (
              <Link href={pageHref(pagination.page - 1)} className="rounded-full border border-[#352513]/15 bg-white px-4 py-2 text-sm font-medium text-[#352513] transition hover:border-[#8a5a12]/50 hover:text-[#8a5a12]">
                Sebelumnya
              </Link>
            ) : (
              <span aria-disabled="true" className="rounded-full border border-[#352513]/10 px-4 py-2 text-sm text-[#a8957c]">
                Sebelumnya
              </span>
            )}
            <span className="text-sm text-[#5c4a35]" aria-live="polite">
              Halaman {pagination.page} dari {pagination.totalPages}
            </span>
            {pagination.page < pagination.totalPages ? (
              <Link href={pageHref(pagination.page + 1)} className="rounded-full border border-[#352513]/15 bg-white px-4 py-2 text-sm font-medium text-[#352513] transition hover:border-[#8a5a12]/50 hover:text-[#8a5a12]">
                Selanjutnya
              </Link>
            ) : (
              <span aria-disabled="true" className="rounded-full border border-[#352513]/10 px-4 py-2 text-sm text-[#a8957c]">
                Selanjutnya
              </span>
            )}
          </nav>
        </>
      )}
    </main>
  );
}
