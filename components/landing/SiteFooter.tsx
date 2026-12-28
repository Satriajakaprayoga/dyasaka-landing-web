import Image from "next/image";
import Link from "next/link";
import { buildGeneralWhatsAppLink } from "@/lib/booking-helpers";
import {
  getPublicCompanyProfile,
  getWhatsAppNumber,
} from "@/lib/company-profile";

function isHttpUrl(value: string | null): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export async function SiteFooter() {
  const [profile, whatsappNumber] = await Promise.all([
    getPublicCompanyProfile(),
    getWhatsAppNumber(),
  ]);
  const waLink = buildGeneralWhatsAppLink(whatsappNumber);
  const socialLinks = [
    { label: "Instagram", url: profile?.instagram_url ?? null },
    { label: "Facebook", url: profile?.facebook_url ?? null },
    { label: "TikTok", url: profile?.tiktok_url ?? null },
  ].filter(
    (social): social is { label: string; url: string } => isHttpUrl(social.url),
  );

  return (
    <>
    <footer className="border-t bg-linear-to-b from-white to-pink-50/50">
      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="grid gap-8 md:grid-cols-3">
          <div>
            <Image
              src="/brand/dyasaka-logo-ink.svg"
              alt="Dyasaka Decoration"
              width={105}
              height={47}
              unoptimized
            />
            <p className="mt-2 max-w-xs text-sm leading-relaxed text-gray-500">
              Dekorasi balon untuk ulang tahun, pernikahan, baby shower, dan
              acara spesial lainnya.
            </p>
          </div>

          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-gray-900">
              Jelajahi
            </p>
            <ul className="mt-3 space-y-2 text-sm text-gray-500">
              <li>
                <Link href="/" className="transition hover:text-pink-600">
                  Beranda
                </Link>
              </li>
              <li>
                <Link href="/catalog" className="transition hover:text-pink-600">
                  Katalog
                </Link>
              </li>
              <li>
                <Link href="/gallery" className="transition hover:text-pink-600">
                  Galeri
                </Link>
              </li>
              <li>
                <Link href="/about" className="transition hover:text-pink-600">
                  Tentang Kami
                </Link>
              </li>
              <li>
                <Link
                  href="/availability"
                  className="transition hover:text-pink-600"
                >
                  Ketersediaan
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-gray-900">
              Kontak
            </p>
            <ul className="mt-3 space-y-2 text-sm text-gray-500">
              {waLink && (
                <li>
                  <a
                    href={waLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition hover:text-pink-600"
                  >
                    WhatsApp{profile?.phone?.trim() ? ` · ${profile.phone}` : ""}
                  </a>
                </li>
              )}
              {profile?.address?.trim() && (
                <li className="whitespace-pre-line">{profile.address}</li>
              )}
              {profile?.email?.trim() && (
                <li>
                  <a href={`mailto:${profile.email}`} className="transition hover:text-pink-600">
                    {profile.email}
                  </a>
                </li>
              )}
              {socialLinks.map((social) => (
                <li key={social.label}>
                  <a
                    href={social.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition hover:text-pink-600"
                  >
                    {social.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-8 border-t border-gray-100 pt-6 text-center text-xs text-gray-500">
          &copy; {new Date().getFullYear()} Dyasaka Decoration. Semua hak
          dilindungi.
        </div>
      </div>
    </footer>
    {waLink && (
      <a
        href={waLink}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Tanya melalui WhatsApp"
        className="fixed bottom-5 right-5 z-50 hidden items-center gap-2 rounded-full bg-[#352513] px-4 py-3 text-sm font-semibold text-[#F6EEDF] shadow-lg shadow-[#352513]/20 transition hover:bg-[#4a3823] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8a5a12] sm:inline-flex"
      >
        <svg viewBox="0 0 24 24" fill="currentColor" className="size-5" aria-hidden="true">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
        </svg>
        Tanya via WhatsApp
      </a>
    )}
    </>
  );
}
