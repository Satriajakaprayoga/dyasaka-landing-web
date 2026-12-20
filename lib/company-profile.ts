import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { cache } from "react";

/**
 * Public favicon URL from company_profile, cached under the
 * "company-profile" tag. Returns null when unset (use the default
 * wayang icon) or when the column/migration is not applied yet.
 */
export const getFaviconUrl = unstable_cache(
  async (): Promise<string | null> => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return null;

    const supabase = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data } = await supabase
      .from("company_profile")
      .select("favicon_url")
      .limit(1)
      .maybeSingle();

    return (data?.favicon_url as string | null) ?? null;
  },
  ["company-profile-favicon"],
  { tags: ["company-profile"] },
);

/** "0812-3456-7890" / "812..." / "+62 812..." -> "6281234567890". */
function normalizeWhatsAppNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

/** Public contact fields already stored in the single company_profile row. */
export type PublicCompanyProfile = {
  company_name: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  instagram_url: string | null;
  facebook_url: string | null;
  tiktok_url: string | null;
};

/** Public company details cached under the shared "company-profile" tag. */
export const getPublicCompanyProfile = cache(
  unstable_cache(
    async (): Promise<PublicCompanyProfile | null> => {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      if (!url || !key) return null;

      const supabase = createClient(url, key, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data, error } = await supabase
        .from("company_profile")
        .select("company_name, address, phone, email, instagram_url, facebook_url, tiktok_url")
        .limit(1)
        .maybeSingle();

      if (error || !data) return null;
      return data as unknown as PublicCompanyProfile;
    },
    ["company-profile-public-details"],
    { tags: ["company-profile"] },
  ),
);

/** Normalized public WhatsApp number; company phone is the single contact number. */
export async function getWhatsAppNumber(): Promise<string | null> {
  const raw = (await getPublicCompanyProfile())?.phone?.trim();
  if (!raw) return null;

  const normalized = normalizeWhatsAppNumber(raw);
  return normalized.length >= 8 ? normalized : null;
}
