type ErrorLike = {
  code?: unknown;
  message?: unknown;
};

/**
 * PostgREST/Postgres errors that mean the access-control schema has not been
 * applied yet. They are configuration errors, not "inactive account" errors.
 */
const SETUP_ERROR_CODES = new Set([
  "PGRST205", // table not found in the schema cache
  "PGRST204", // column not found in the schema cache
  "PGRST202", // function not found in the schema cache
  "42P01", // undefined_table
  "42703", // undefined_column
  "42501", // insufficient_privilege
]);

export const DATABASE_SETUP_MESSAGE =
  "Database akses belum siap. Jalankan migrasi 20261204100000_profiles_and_access.sql lalu 20261204110000_role_aware_rls.sql, kemudian coba lagi.";

export function isDatabaseSetupError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;

  const { code, message } = error as ErrorLike;
  if (typeof code === "string" && SETUP_ERROR_CODES.has(code)) return true;
  if (typeof message !== "string") return false;

  return (
    /could not find the table/i.test(message) ||
    /could not find the .* in the schema cache/i.test(message) ||
    /relation .* does not exist/i.test(message) ||
    /column .* does not exist/i.test(message) ||
    /permission denied/i.test(message)
  );
}
