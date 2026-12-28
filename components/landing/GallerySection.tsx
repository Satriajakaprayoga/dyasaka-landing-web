import Image from "next/image";
import Link from "next/link";
import { SectionHeading } from "./SectionHeading";

export type GalleryImage = {
  url: string;
  productId: string;
  productName: string;
};

export function GallerySection({ images }: { images: GalleryImage[] }) {
  return (
    <section className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14 sm:py-20">
      <SectionHeading
        eyebrow="Galeri"
        title="Foto asli dekorasi kami"
        description="Semua foto di sini adalah dokumentasi dekorasi Dyasaka, bukan foto stok. Ketuk foto untuk membuka paketnya."
      />
      <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {images.map((image, index) => (
          <Link
            key={`${image.productId}-${image.url}`}
            href={`/product/${image.productId}`}
            className="group relative aspect-4/5 overflow-hidden rounded-2xl bg-[#f2e9d9] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8a5a12]"
          >
            <Image
              src={image.url}
              alt={image.productName}
              fill
              sizes="(max-width: 640px) 50vw, 25vw"
              className="object-cover transition duration-300 group-hover:scale-105"
            />
          </Link>
        ))}
      </div>
      <div className="mt-8 text-center">
        <Link
          href="/gallery"
          className="inline-flex items-center gap-1.5 rounded-full border border-[#352513]/20 px-5 py-3 text-sm font-semibold text-[#352513] transition hover:border-[#352513]/50 hover:bg-[#352513]/5"
        >
          Lihat galeri lengkap <span aria-hidden="true">&rarr;</span>
        </Link>
      </div>
    </section>
  );
}
