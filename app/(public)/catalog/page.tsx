import { supabase } from '@/lib/supabase';
import { unstable_cache } from 'next/cache';
import type { Category, Product, ProductImage } from '@/lib/types';
import Link from 'next/link';
import { ProductCard } from '@/components/landing/ProductCard';
import type { Metadata } from 'next';
import SortSelect from './SortSelect';
import { SORT_OPTIONS } from './sort-options';
import { GununganIcon } from '@/components/GununganIcon';
import { MoneyInput } from '@/components/ui/money-input';

// Cannot use the Full Route Cache: this page awaits searchParams
// (filters, sort, pagination), which forces per-request rendering.
// What IS cached is the data layer — the two Supabase queries below
// run through unstable_cache under the 'catalog-data' tag, so repeat
// views skip the DB roundtrips. Every admin mutation calls
// revalidateTag('catalog-data') via revalidatePublicCatalog()
// (lib/revalidate-public.ts), so cached combinations never outlive
// the data they came from — no time-based staleness.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: { absolute: 'Katalog — Dyasaka Decoration' },
  description:
    'Jelajahi koleksi dekorasi balon Dyasaka Decoration untuk ulang tahun, wedding, dan acara spesial lainnya.',
};

type SearchParams = {
  category?: string;
  min_price?: string;
  max_price?: string;
  q?: string;
  sort?: string;
  page?: string;
};

type FilterKey = 'q' | 'category' | 'min_price' | 'max_price' | 'sort' | 'page';

type ProductRow = Product & {
  product_images: Pick<ProductImage, 'image_url' | 'sort_order'>[];
  categories: Pick<Category, 'name'>;
};

const PAGE_SIZE = 12;

/** Build a /catalog URL, keeping current filters and applying overrides (null = remove). */
function buildHref(
  params: SearchParams,
  overrides: Partial<Record<FilterKey, string | null>> = {},
): string {
  const merged = { ...params, ...overrides };
  const sp = new URLSearchParams();
  if (merged.q) sp.set('q', merged.q);
  if (merged.category) sp.set('category', merged.category);
  if (merged.min_price) sp.set('min_price', merged.min_price);
  if (merged.max_price) sp.set('max_price', merged.max_price);
  if (merged.sort) sp.set('sort', merged.sort);
  const page = Number(merged.page) || 1;
  if (page > 1) sp.set('page', String(page));
  const qs = sp.toString();
  return `/catalog${qs ? `?${qs}` : ''}`;
}

// Data-cache wrappers. unstable_cache folds the arguments into the
// cache key, so each filter combination gets its own entry; all of
// them share the 'catalog-data' tag for the mutation purge.
const getCategories = unstable_cache(
  async () => {
    const { data } = await supabase.from('categories').select('*').returns<Category[]>();
    return data ?? [];
  },
  ['catalog-categories'],
  { tags: ['catalog-data'] },
);

// Each page is queried with range() and counted in Postgres, so the
// catalog never loads the whole filtered set into memory. `page` is part
// of the cache key; every entry shares the 'catalog-data' tag and is
// purged by admin mutations.
const getProducts = unstable_cache(
  async (
    filters: Pick<SearchParams, 'q' | 'category' | 'min_price' | 'max_price' | 'sort'> & {
      page: number;
    },
  ) => {
    let query = supabase
      .from('products')
      // Explicit columns — anon only has column-level SELECT on products
      // (migration 20261025100000); `select=*` fails with permission denied.
      .select(
        'id, category_id, name, description, price, is_active, created_at, updated_at, product_images(image_url, sort_order), categories(name)',
        { count: 'exact' },
      )
      .eq('is_active', true);

    if (filters.category) {
      query = query.eq('category_id', filters.category);
    }

    const minPrice = Number(filters.min_price);
    if (filters.min_price && Number.isFinite(minPrice)) {
      query = query.gte('price', minPrice);
    }
    const maxPrice = Number(filters.max_price);
    if (filters.max_price && Number.isFinite(maxPrice)) {
      query = query.lte('price', maxPrice);
    }

    // Keep only letters/numbers/spaces so the or() filter syntax can't be broken
    const q = filters.q?.replace(/[^\p{L}\p{N}\s-]/gu, ' ').trim();
    if (q) {
      const conditions = q
        .split(/\s+/)
        .flatMap((term) => [`name.ilike.%${term}%`, `description.ilike.%${term}%`])
        .join(',');
      query = query.or(conditions);
    }

    switch (filters.sort) {
      case 'price_asc':
        query = query.order('price', { ascending: true }).order('created_at', { ascending: false });
        break;
      case 'price_desc':
        query = query.order('price', { ascending: false }).order('created_at', { ascending: false });
        break;
      case 'name':
        query = query.order('name', { ascending: true }).order('created_at', { ascending: false });
        break;
      default:
        query = query.order('created_at', { ascending: false });
    }

    const from = (filters.page - 1) * PAGE_SIZE;
    const { data, count } = await query.range(from, from + PAGE_SIZE - 1);
    return {
      items: (data ?? []) as unknown as ProductRow[],
      total: count ?? 0,
    };
  },
  ['catalog-products'],
  { tags: ['catalog-data'] },
);

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4-4" />
    </svg>
  );
}

const pillActive =
  'whitespace-nowrap rounded-full bg-[#352513] px-4 py-2 text-sm font-semibold text-[#F6EEDF]';
const pillIdle =
  'whitespace-nowrap rounded-full border border-[#352513]/15 bg-white px-4 py-2 text-sm text-[#4a3823] transition hover:border-[#8a5a12]/50 hover:text-[#8a5a12]';
const chip =
  'inline-flex items-center gap-1 rounded-full bg-[#f7efdf] px-3 py-1.5 text-xs font-medium text-[#6e4610] transition hover:bg-[#f3e6cd]';

export default async function CatalogPage(props: {
  searchParams: Promise<SearchParams>;
}) {
  const searchParams = await props.searchParams;
  const filters = {
    q: searchParams.q,
    category: searchParams.category,
    min_price: searchParams.min_price,
    max_price: searchParams.max_price,
    sort: searchParams.sort,
  };

  const requestedPage = Math.max(1, Number(searchParams.page) || 1);
  const [categories, firstResult] = await Promise.all([
    getCategories(),
    getProducts({ ...filters, page: requestedPage }),
  ]);

  const totalPages = Math.max(1, Math.ceil(firstResult.total / PAGE_SIZE));
  const page = Math.min(requestedPage, totalPages);
  // ?page=99 is clamped to the last page instead of rendering an empty list.
  const result =
    page === requestedPage
      ? firstResult
      : await getProducts({ ...filters, page });
  const pageItems = result.items;

  const activeCategory = categories.find((c) => c.id === searchParams.category);
  const sortLabel = SORT_OPTIONS.find((o) => o.value === searchParams.sort)?.label;
  const hasFilters = Boolean(
    searchParams.q ||
      searchParams.category ||
      searchParams.min_price ||
      searchParams.max_price ||
      searchParams.sort,
  );

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
      {/* Header */}
      <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl leading-none text-[#352513] sm:text-5xl">
            Katalog
          </h1>
          <p className="mt-2 text-sm text-[#5c4a35]">
            Dekorasi balon untuk setiap momen spesial Anda
          </p>
        </div>
        <p className="text-sm text-[#5c4a35]" aria-live="polite">
          {result.total} produk ditemukan
        </p>
      </div>

      {/* Search, sort, price */}
      <form method="get" className="mb-4 space-y-2">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <SearchIcon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8a5a12]" />
            <input
              type="search"
              name="q"
              defaultValue={searchParams.q}
              placeholder="Cari dekorasi balon…"
              aria-label="Cari produk"
              className="w-full rounded-full border border-[#352513]/15 bg-white py-3 pl-11 pr-4 text-sm text-[#352513] outline-hidden transition placeholder:text-[#a8957c] focus:border-[#8a5a12] focus:ring-2 focus:ring-[#e3cfa8]"
            />
          </div>
          <button
            type="submit"
            className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#352513] px-5 py-3 text-sm font-semibold text-[#F6EEDF] transition hover:bg-[#4a3823] active:scale-95"
          >
            <SearchIcon className="h-4 w-4 sm:hidden" />
            <span className="hidden sm:inline">Cari</span>
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SortSelect defaultValue={searchParams.sort ?? ''} />
          <details className="relative">
            <summary className="inline-flex cursor-pointer list-none select-none items-center gap-1.5 rounded-full border border-[#352513]/15 bg-white px-4 py-2.5 text-sm text-[#4a3823] outline-hidden transition hover:border-[#8a5a12]/50 hover:text-[#8a5a12] [&::-webkit-details-marker]:hidden">
              Harga
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-3.5 w-3.5 text-[#a8957c]"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </summary>
            <div className="absolute left-0 z-10 mt-2 w-64 rounded-2xl border border-[#352513]/10 bg-white p-3 shadow-lg">
              <div className="flex items-center gap-2">
                <MoneyInput
                  name="min_price"
                  min={0}
                  placeholder="Min"
                  defaultValue={searchParams.min_price}
                  aria-label="Harga minimum"
                  className="h-auto w-full rounded-xl border border-[#352513]/15 px-3 py-2 text-sm outline-hidden transition focus:border-[#8a5a12] focus:ring-2 focus:ring-[#e3cfa8]"
                />
                <span className="text-[#a8957c]">&ndash;</span>
                <MoneyInput
                  name="max_price"
                  min={0}
                  placeholder="Maks"
                  defaultValue={searchParams.max_price}
                  aria-label="Harga maksimum"
                  className="h-auto w-full rounded-xl border border-[#352513]/15 px-3 py-2 text-sm outline-hidden transition focus:border-[#8a5a12] focus:ring-2 focus:ring-[#e3cfa8]"
                />
              </div>
              <button
                type="submit"
                className="mt-3 w-full rounded-full bg-[#352513] py-2 text-sm font-semibold text-[#F6EEDF] transition hover:bg-[#4a3823]"
              >
                Terapkan
              </button>
            </div>
          </details>
        </div>
      </form>

      {/* Category pills */}
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-none [&::-webkit-scrollbar]:hidden">
        <Link
          href={buildHref(searchParams, { category: null, page: null })}
          className={searchParams.category ? pillIdle : pillActive}
          aria-current={searchParams.category ? undefined : 'true'}
        >
          Semua
        </Link>
        {categories.map((c) => (
          <Link
            key={c.id}
            href={buildHref(searchParams, { category: c.id, page: null })}
            aria-current={searchParams.category === c.id ? 'true' : undefined}
            className={searchParams.category === c.id ? pillActive : pillIdle}
          >
            {c.name}
          </Link>
        ))}
      </div>

      {/* Active filter chips */}
      {hasFilters && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          {searchParams.q && (
            <Link href={buildHref(searchParams, { q: null, page: null })} className={chip} title="Hapus filter pencarian">
              &ldquo;{searchParams.q}&rdquo; <span aria-hidden="true">&times;</span>
            </Link>
          )}
          {activeCategory && (
            <Link href={buildHref(searchParams, { category: null, page: null })} className={chip} title="Hapus filter kategori">
              {activeCategory.name} <span aria-hidden="true">&times;</span>
            </Link>
          )}
          {searchParams.min_price && Number.isFinite(Number(searchParams.min_price)) && (
            <Link href={buildHref(searchParams, { min_price: null, page: null })} className={chip} title="Hapus harga minimum">
              Min Rp {Number(searchParams.min_price).toLocaleString('id-ID')} <span aria-hidden="true">&times;</span>
            </Link>
          )}
          {searchParams.max_price && Number.isFinite(Number(searchParams.max_price)) && (
            <Link href={buildHref(searchParams, { max_price: null, page: null })} className={chip} title="Hapus harga maksimum">
              Maks Rp {Number(searchParams.max_price).toLocaleString('id-ID')} <span aria-hidden="true">&times;</span>
            </Link>
          )}
          {searchParams.sort && sortLabel && (
            <Link href={buildHref(searchParams, { sort: null, page: null })} className={chip} title="Hapus urutan">
              {sortLabel} <span aria-hidden="true">&times;</span>
            </Link>
          )}
          <Link href="/catalog" className="ml-1 text-sm font-medium text-[#8a5a12] hover:underline">
            Reset semua
          </Link>
        </div>
      )}

      {/* Results */}
      {pageItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-[#352513]/20 bg-[#faf5eb] py-16 text-center">
          <GununganIcon className="h-12 w-12 text-[#b08432]" />
          <p className="mt-4 text-lg font-semibold text-[#352513]">Tidak ada produk yang cocok</p>
          <p className="mt-1 max-w-xs text-sm text-[#5c4a35]">
            Coba ubah kata kunci atau harga, atau lihat semua produk katalog.
          </p>
          {hasFilters && (
            <Link
              href="/catalog"
              className="mt-5 rounded-full bg-[#352513] px-5 py-2.5 text-sm font-semibold text-[#F6EEDF] transition hover:bg-[#4a3823]"
            >
              Reset semua filter
            </Link>
          )}
        </div>
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 md:grid-cols-3">
            {pageItems.map((product, index) => (
              <ProductCard
                key={product.id}
                product={product}
                priority={index < 3}
              />
            ))}
          </div>

          {totalPages > 1 && (
            <nav className="mt-8 flex items-center justify-center gap-3" aria-label="Navigasi halaman">
              {page > 1 ? (
                <Link
                  href={buildHref(searchParams, { page: String(page - 1) })}
                  className="rounded-full border border-[#352513]/15 bg-white px-4 py-2 text-sm font-medium text-[#352513] transition hover:border-[#8a5a12]/50 hover:text-[#8a5a12]"
                >
                  &lsaquo; Sebelumnya
                </Link>
              ) : (
                <span className="rounded-full border border-[#352513]/10 px-4 py-2 text-sm text-[#a8957c]">
                  &lsaquo; Sebelumnya
                </span>
              )}
              <span className="text-sm text-[#5c4a35]">
                Halaman {page} dari {totalPages}
              </span>
              {page < totalPages ? (
                <Link
                  href={buildHref(searchParams, { page: String(page + 1) })}
                  className="rounded-full border border-[#352513]/15 bg-white px-4 py-2 text-sm font-medium text-[#352513] transition hover:border-[#8a5a12]/50 hover:text-[#8a5a12]"
                >
                  Selanjutnya &rsaquo;
                </Link>
              ) : (
                <span className="rounded-full border border-[#352513]/10 px-4 py-2 text-sm text-[#a8957c]">
                  Selanjutnya &rsaquo;
                </span>
              )}
            </nav>
          )}
        </>
      )}
    </main>
  );
}
