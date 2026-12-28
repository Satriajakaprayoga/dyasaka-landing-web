/** Free-tier quotas from Supabase pricing (per project for DB, per org for MAU). */
export const FREE_TIER_LIMITS = {
  databaseBytes: 500 * 1024 * 1024,
  storageBytes: 1024 * 1024 * 1024,
  mau: 50_000,
} as const;

export type UsageMetric = {
  used: number;
  limit: number;
  remaining: number;
  percent: number;
};

export function usageMetric(used: number, limit: number): UsageMetric {
  const safeUsed = Math.max(0, used);
  const remaining = Math.max(0, limit - safeUsed);
  const percent =
    limit > 0 ? Math.min(100, Math.round((safeUsed / limit) * 100)) : 0;
  return { used: safeUsed, limit, remaining, percent };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = value >= 100 ? 0 : 1;
  return `${value.toLocaleString("id-ID", { maximumFractionDigits: digits })} ${units[unit]}`;
}

export function formatCount(value: number): string {
  return value.toLocaleString("id-ID");
}
