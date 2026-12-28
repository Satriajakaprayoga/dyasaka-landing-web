import PageTransition from "@/components/admin/PageTransition";
import AttributionTracker from "@/components/AttributionTracker";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { PublicHeader } from "@/components/landing/PublicHeader";
import { buildGeneralWhatsAppLink } from "@/lib/booking-helpers";
import {
  getPublicCompanyProfile,
  getWhatsAppNumber,
} from "@/lib/company-profile";

export default async function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [profile, whatsappNumber] = await Promise.all([
    getPublicCompanyProfile(),
    getWhatsAppNumber(),
  ]);
  const waLink = buildGeneralWhatsAppLink(whatsappNumber);

  return (
    <div className="theme-brown min-h-screen bg-[#F6EEDF]">
      <AttributionTracker />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-gray-900 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Lewati ke konten
      </a>
      <PublicHeader
        waLink={waLink}
        phone={profile?.phone ?? null}
        address={profile?.address ?? null}
      />
      <PageTransition>{children}</PageTransition>
      <SiteFooter />
    </div>
  );
}
