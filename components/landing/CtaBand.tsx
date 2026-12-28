import Link from "next/link";
import { buildGeneralWhatsAppLink } from "@/lib/booking-helpers";
import { getWhatsAppNumber } from "@/lib/company-profile";

export async function CtaBand() {
  const waLink = buildGeneralWhatsAppLink(await getWhatsAppNumber());
  return (
    <section className="mx-auto max-w-6xl px-4 py-14 sm:py-20">
      <div className="relative overflow-hidden rounded-4xl bg-[#352513] px-6 py-12 text-center text-[#F6EEDF] sm:px-12 sm:py-16">
        <div
          aria-hidden="true"
          className="batik-kawung pointer-events-none absolute inset-0 opacity-20 invert"
        />
        <h2 className="relative font-display text-3xl sm:text-4xl">
          Siap dekorasi momen spesial Anda?
        </h2>
        <p className="relative mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[#d8c8ad] sm:text-base">
          Konsultasikan kebutuhan dekorasi Anda sekarang — tim kami siap
          membantu mewujudkannya.
        </p>
        <div className="relative mt-8 flex flex-wrap justify-center gap-3">
          {waLink && (
            <a
              href={waLink}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full bg-[#F6EEDF] px-7 py-3 text-sm font-semibold text-[#352513] shadow-lg transition hover:bg-white active:scale-95"
            >
              Chat via WhatsApp
            </a>
          )}
          <Link
            href="/availability"
            className="rounded-full border border-[#F6EEDF]/40 px-7 py-3 text-sm font-semibold text-[#F6EEDF] transition hover:bg-[#F6EEDF]/10 active:scale-95"
          >
            Cek Ketersediaan
          </Link>
        </div>
      </div>
    </section>
  );
}
