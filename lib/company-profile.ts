import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";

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

/**
 * Public business WhatsApp number from company_profile, cached under the
 * "company-profile" tag. Returns null when unset (the number or the
 * column is not there yet).
 */
export const getWhatsAppNumber = unstable_cache(
  async (): Promise<string | null> => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return null;

    const supabase = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data } = await supabase
      .from("company_profile")
      .select("whatsapp_number")
      .limit(1)
      .maybeSingle();

    const raw = (data?.whatsapp_number as string | null)?.trim();
    if (!raw) return null;

    const normalized = normalizeWhatsAppNumber(raw);
    return normalized.length >= 8 ? normalized : null;
  },
  ["company-profile-whatsapp"],
  { tags: ["company-profile"] },
);
