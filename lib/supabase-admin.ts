import { createClient } from "@supabase/supabase-js";

/**
 * Server-only client for the Supabase Admin API (creating accounts,
 * setting roles, banning users). The service role key bypasses RLS, so
 * this module must never be imported from a client component.
 *
 * Lazy on purpose: importing the module during build must not fail when
 * the key is absent; the error appears only when an admin action runs.
 */
export function createAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error(
      "SUPABASE_SERVICE_ROLE_KEY belum diatur. Tambahkan key service role di environment server.",
    );
  }

  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
