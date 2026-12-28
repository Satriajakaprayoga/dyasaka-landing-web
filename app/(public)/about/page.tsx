import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { supabase } from "@/lib/supabase";
import type { Category, ProductImage } from "@/lib/types";
import { getHomepageCategories } from "@/lib/featured-categories";
import {
  getPublicCompanyProfile,
  getWhatsAppNumber,
} from "@/lib/company-profile";
import { buildGeneralWhatsAppLink } from "@/lib/booking-helpers";
import { GununganIcon } from "@/components/GununganIcon";
import { WhatsAppIcon } from "@/components/landing/WhatsAppIcon";

export const metadata: Metadata = {
  title: { absolute: "Tentang Kami — Dyasaka Decoration" },
  description:
    "Dyasaka Decoration dari Grati, Pasuruan. Dekorasi balon, bunga, dan backdrop untuk ulang tahun, tedhak siten, syukuran, lamaran, dan acara lainnya.",
};

type ProductPhotoRow = {
  id: string;
  name: string;
  product_images: Pick<ProductImage, "image_url" | "sort_order">[];
};

const FACTS = [
  {
    title: "Konsultasi tema",
    body: "Ceritakan tema yang Anda inginkan via WhatsApp. Kami bantu dari warna balon, bentuk instalasi, sampai aksesori tambahan.",
  },
  {
    title: "Booking dan DP",
    body: "Pilih paket di katalog, lakukan booking dan pembayaran DP. Tanggal acara Anda kami amankan setelah DP diterima.",
  },
  {
    title: "Pemasangan di lokasi",
    body: "Tim kami datang lebih awal dan memasang dekorasi di lokasi acara. Pemasangan biasanya 1–3 jam, tergantung skala paket.",
  },
  {
    title: "Pembongkaran",
    body: "Untuk paket dengan peralatan sewa seperti backdrop atau rangka balon, tim kami kembali membongkar dan menjemput peralatan sesuai jadwal.",
  },
] as const;

const GUNUNGAN_MASK = {
  WebkitMask: "url(/brand/gunungan-mask.svg) center / contain no-repeat",
  mask: "url(/brand/gunungan-mask.svg) center / contain no-repeat",
} as const;

function isHttpUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export default async function AboutPage() {
  const [productRows, categoryRows, profile, whatsappNumber] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, product_images(image_url, sort_order)")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(6),
    supabase.from("categories").select("*"),
    getPublicCompanyProfile(),
    getWhatsAppNumber(),
  ]);

  const products = (productRows.data ?? []) as unknown as ProductPhotoRow[];
  const photo =
    products
      .map((product) => {
        const cover = [...product.product_images].sort(
          (a, b) => a.sort_order - b.sort_order,
        )[0];
        return cover ? { url: cover.image_url, alt: product.name } : null;
      })
      .find((item): item is { url: string; alt: string } => item !== null) ??
    null;

  const categories = getHomepageCategories(
    (categoryRows.data ?? []) as Category[],
  );
  const waLink = buildGeneralWhatsAppLink(whatsappNumber);
  const address = profile?.address?.trim();
  const email = profile?.email?.trim();
  const socialLinks = [
    { label: "Instagram", url: profile?.instagram_url ?? null },
    { label: "Facebook", url: profile?.facebook_url ?? null },
    { label: "TikTok", url: profile?.tiktok_url ?? null },
  ].filter(
    (social): social is { label: string; url: string } => isHttpUrl(social.url),
  );

  return (
    <main>
      {/* Intro */}
      <section className="mx-auto max-w-6xl px-4 pb-14 pt-8 sm:px-6 sm:pt-12 lg:py-16">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8a5a12]">
              Tentang Kami
            </p>
            <h1 className="mt-3 max-w-xl font-display text-4xl leading-[1.05] text-[#352513] sm:text-5xl lg:text-[3.5rem]">
              Dari Grati, Pasuruan, untuk acara yang ingin Anda rayakan.
            </h1>
            <p className="mt-5 max-w-lg text-[15px] leading-relaxed text-[#5c4a35] sm:text-base">
              Dyasaka Decoration menata balon, bunga, dan backdrop sesuai tema
              acara Anda: ulang tahun, tedhak siten, syukuran, lamaran,
              pernikahan, aqiqah, khitan, dan acara lainnya.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link
                href="/catalog"
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#352513] px-6 py-3.5 text-sm font-semibold text-[#F6EEDF] transition hover:bg-[#4a3823] sm:w-auto"
              >
                Lihat paket
              </Link>
              <Link
                href="/gallery"
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#352513]/30 px-6 py-3.5 text-sm font-semibold text-[#352513] transition hover:border-[#352513]/60 hover:bg-[#352513]/5 sm:w-auto"
              >
                Lihat galeri foto
              </Link>
            </div>
          </div>

          {photo && (
            <div className="flex justify-center">
              <div className="relative aspect-[289/406] w-full max-w-[280px] sm:max-w-[340px] lg:max-w-[400px]">
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-[#c8902a]"
                  style={GUNUNGAN_MASK}
                />
                <div className="absolute inset-[3px]" style={GUNUNGAN_MASK}>
                  <Image
                    src={photo.url}
                    alt={`Dekorasi ${photo.alt} oleh Dyasaka Decoration`}
                    fill
                    priority
                    sizes="(max-width: 640px) 280px, (max-width: 1024px) 340px, 400px"
                    className="object-cover"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Story */}
      <section className="mx-auto max-w-6xl px-4 pb-14 sm:px-6 sm:pb-20">
        <div className="grid gap-6 border-t border-[#352513]/10 pt-12 sm:pt-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8a5a12]">
              Cerita Kami
            </p>
            <h2 className="mt-3 font-display text-3xl leading-tight text-[#352513] sm:text-4xl">
              Dekorasi yang disiapkan untuk momen Anda
            </h2>
          </div>
          <div className="space-y-4 text-[15px] leading-relaxed text-[#5c4a35] sm:text-base">
            <p>
              Dyasaka Decoration lahir dari kebiasaan sederhana: merayakan momen
              penting bersama orang-orang terdekat. Kami membantu menyiapkan
              dekorasi balon, bunga, dan backdrop supaya acara terasa hangat dan
              siap menyambut tamu.
            </p>
            <p>
              Setiap acara punya kebutuhan yang berbeda. Ada yang cukup dengan
              dekorasi sederhana di rumah, ada yang ingin backdrop dan rangka
              balon untuk acara yang lebih besar. Kami mulai dari tema dan warna
              yang Anda sukai, lalu menyesuaikan paket, bentuk instalasi, dan
              aksesori.
            </p>
            <p>
              Karena itu paket bisa dipilih di katalog, tema bisa dikonsultasikan
              lewat WhatsApp, dan dekorasi dipasang langsung di lokasi acara.
              Untuk paket dengan peralatan sewa, tim kami kembali membongkar dan
              menjemputnya setelah acara selesai.
            </p>
          </div>
        </div>
      </section>

      {/* Categories */}
      {categories.length > 0 && (
        <section className="bg-[#f7efdf]/60 py-14 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8a5a12]">
                Yang Kami Kerjakan
              </p>
              <h2 className="mt-3 font-display text-3xl leading-tight text-[#352513] sm:text-4xl">
                Dekorasi untuk setiap acara
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#5c4a35] sm:text-base">
                Pilih kategori untuk melihat paket yang tersedia di katalog.
              </p>
            </div>
            <div className="mt-9 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
              {categories.map((category) => (
                <Link
                  key={category.id}
                  href={`/catalog?category=${category.id}`}
                  className="group flex items-center gap-3 rounded-2xl border border-[#352513]/10 bg-white px-4 py-4 transition hover:border-[#8a5a12]/40 hover:shadow-md"
                >
                  <GununganIcon className="h-7 w-7 shrink-0 text-[#c8902a] transition duration-300 group-hover:scale-110" />
                  <span className="font-semibold text-[#352513] transition group-hover:text-[#8a5a12]">
                    {category.name}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* How we work */}
      <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#8a5a12]">
            Cara Kami Bekerja
          </p>
          <h2 className="mt-3 font-display text-3xl leading-tight text-[#352513] sm:text-4xl">
            Dari konsultasi sampai dekorasi terpasang
          </h2>
        </div>
        <ol className="mt-9 grid gap-4 sm:grid-cols-2">
          {FACTS.map((fact, index) => (
            <li
              key={fact.title}
              className="rounded-2xl border border-[#352513]/10 bg-white p-6"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#f3e6cd] text-sm font-semibold text-[#6e4610]">
                {index + 1}
              </span>
              <h3 className="mt-4 font-semibold text-[#352513]">
                {fact.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5c4a35]">
                {fact.body}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* Contact */}
      {(waLink || address || email || socialLinks.length > 0) && (
        <section className="px-4 pb-16 sm:px-6 sm:pb-20">
          <div className="relative mx-auto max-w-6xl overflow-hidden rounded-4xl bg-[#352513] px-6 py-10 text-[#F6EEDF] sm:px-12 sm:py-14">
            <div
              aria-hidden="true"
              className="batik-kawung pointer-events-none absolute inset-0 opacity-20 invert"
            />
            <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center">
              <div>
                <h2 className="font-display text-3xl leading-tight sm:text-4xl">
                  Punya acara yang sedang direncanakan?
                </h2>
                <p className="mt-3 max-w-md text-sm leading-relaxed text-[#d8c8ad] sm:text-base">
                  Konsultasikan tema, tanggal, dan kebutuhan dekorasi langsung
                  dengan admin kami.
                </p>
                {waLink && (
                  <a
                    href={waLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#F6EEDF] px-6 py-3.5 text-sm font-semibold text-[#352513] transition hover:bg-white active:scale-95"
                  >
                    <WhatsAppIcon className="h-[18px] w-[18px]" />
                    Tanya via WhatsApp
                  </a>
                )}
              </div>

              <div className="space-y-3 text-sm">
                {address && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#c8902a]">
                      Alamat
                    </p>
                    <p className="mt-1.5 whitespace-pre-line leading-relaxed text-[#F6EEDF]">
                      {address}
                    </p>
                  </div>
                )}
                {email && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#c8902a]">
                      Email
                    </p>
                    <a
                      href={`mailto:${email}`}
                      className="mt-1.5 inline-block text-[#F6EEDF] underline-offset-4 hover:underline"
                    >
                      {email}
                    </a>
                  </div>
                )}
                {socialLinks.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#c8902a]">
                      Sosial Media
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                      {socialLinks.map((social) => (
                        <a
                          key={social.label}
                          href={social.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#F6EEDF] underline-offset-4 hover:underline"
                        >
                          {social.label}
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
