import Image from "next/image";
import Link from "next/link";
import { buildGeneralWhatsAppLink } from "@/lib/booking-helpers";
import { getWhatsAppNumber } from "@/lib/company-profile";
import { WhatsAppIcon } from "./WhatsAppIcon";

export type HeroImage = {
  url: string;
  alt: string;
};

const gununganMask = {
  WebkitMask: "url(/brand/gunungan-mask.svg) center / contain no-repeat",
  mask: "url(/brand/gunungan-mask.svg) center / contain no-repeat",
} as const;

export async function Hero({
  image = null,
  hasPackages = false,
}: {
  image?: HeroImage | null;
  hasPackages?: boolean;
}) {
  const waLink = buildGeneralWhatsAppLink(await getWhatsAppNumber());
  const secondaryHref = hasPackages ? "#paket" : "/catalog";

  return (
    <section className="relative">
      <div className="mx-auto max-w-6xl px-4 pb-14 pt-6 sm:px-6 sm:pt-10 lg:py-14">
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12">
          <div className="order-2 lg:order-1">
            <h1 className="max-w-[430px] text-[2.25rem] leading-[1.06] tracking-[-0.02em] text-[#352513] sm:text-5xl lg:text-[3.6rem]">
              Dekorasi balon untuk setiap acara yang ingin Anda rayakan.
            </h1>
            <p className="mt-5 max-w-md text-[15px] leading-relaxed text-[#5c4a35] sm:text-base">
              Dyasaka Decoration dari Grati, Pasuruan, menata balon, bunga dan
              backdrop sesuai tema: ulang tahun, tedhak siten, syukuran, lamaran
              dan acara lainnya.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              {waLink && (
                <a
                  href={waLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#352513] px-6 py-3.5 text-sm font-semibold text-[#F6EEDF] transition hover:bg-[#4a3823] sm:w-auto"
                >
                  <WhatsAppIcon className="h-[18px] w-[18px]" />
                  Tanya via WhatsApp
                </a>
              )}
              <Link
                href={secondaryHref}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#352513]/30 px-6 py-3.5 text-sm font-semibold text-[#352513] transition hover:border-[#352513]/60 hover:bg-[#352513]/5 sm:w-auto"
              >
                Lihat dekorasi
                <span aria-hidden="true">&darr;</span>
              </Link>
            </div>
          </div>

          {image && (
            <div className="order-1 flex justify-center lg:order-2">
              <div className="relative aspect-[289/406] w-full max-w-[300px] sm:max-w-[360px] lg:max-w-[520px]">
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-[#c8902a]"
                  style={gununganMask}
                />
                <div className="absolute inset-[3px]" style={gununganMask}>
                  <Image
                    src={image.url}
                    alt={image.alt}
                    fill
                    priority
                    sizes="(max-width: 640px) 300px, (max-width: 1024px) 360px, 520px"
                    className="object-cover"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
