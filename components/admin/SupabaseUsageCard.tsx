import { createAdminSupabase } from "@/lib/supabase-admin";
import {
  FREE_TIER_LIMITS,
  formatBytes,
  formatCount,
  usageMetric,
} from "@/lib/supabase-usage";
import { Badge, Card } from "@/components/admin/ui";
import { Progress } from "@/components/ui/progress";

type UsageRow = {
  database_bytes: number | string;
  storage_bytes: number | string;
  auth_user_count: number | string;
};

function toneFor(percent: number): "green" | "amber" | "red" {
  if (percent >= 90) return "red";
  if (percent >= 75) return "amber";
  return "green";
}

function UsageItem({
  label,
  note,
  usedText,
  remainingText,
  limitText,
  used,
  limit,
}: {
  label: string;
  note: string;
  usedText: string;
  remainingText: string;
  limitText: string;
  used: number;
  limit: number;
}) {
  const metric = usageMetric(used, limit);

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-foreground">{label}</span>
        <Badge tone={toneFor(metric.percent)}>{metric.percent}%</Badge>
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-foreground">
        {remainingText}
      </p>
      <p className="text-xs text-muted-foreground">sisa dari {limitText}</p>
      <Progress
        value={metric.percent}
        className="mt-3 h-1.5"
        aria-label={`${label}: ${metric.percent}% terpakai`}
      />
      <p className="mt-1.5 text-xs text-muted-foreground">
        Terpakai {usedText} · {note}
      </p>
    </div>
  );
}

export default async function SupabaseUsageCard() {
  let row: UsageRow | null = null;
  let error: string | null = null;

  try {
    const admin = createAdminSupabase();
    const { data, error: rpcError } = await admin.rpc("get_supabase_usage");
    if (rpcError) {
      console.error("[supabase-usage] Gagal memuat pemakaian.", rpcError.message);
      error = rpcError.message;
    } else {
      const rows = (Array.isArray(data) ? data : [data]) as UsageRow[];
      row = rows[0] ?? null;
    }
  } catch (err) {
    console.error(
      "[supabase-usage] Gagal memuat pemakaian.",
      err instanceof Error ? err.message : err,
    );
    error = err instanceof Error ? err.message : "Gagal memuat pemakaian.";
  }

  if (error || !row) {
    return (
      <Card className="p-5">
        <p className="text-sm text-muted-foreground">
          Pemakaian Supabase belum bisa dimuat. Pastikan migrasi
          20261228100000_supabase_usage.sql sudah dijalankan dan
          SUPABASE_SERVICE_ROLE_KEY sudah diatur di server.
        </p>
      </Card>
    );
  }

  const databaseBytes = Number(row.database_bytes) || 0;
  const storageBytes = Number(row.storage_bytes) || 0;
  const userCount = Number(row.auth_user_count) || 0;

  return (
    <Card className="p-5">
      <p className="text-sm text-muted-foreground">
        Kuota free tier · angka dihitung langsung dari database
      </p>
      <div className="mt-4 grid gap-6 sm:grid-cols-3">
        <UsageItem
          label="Database"
          note="batas 500 MB per proyek"
          used={databaseBytes}
          limit={FREE_TIER_LIMITS.databaseBytes}
          usedText={formatBytes(databaseBytes)}
          remainingText={formatBytes(
            usageMetric(databaseBytes, FREE_TIER_LIMITS.databaseBytes).remaining,
          )}
          limitText={formatBytes(FREE_TIER_LIMITS.databaseBytes)}
        />
        <UsageItem
          label="Storage"
          note="batas 1 GB"
          used={storageBytes}
          limit={FREE_TIER_LIMITS.storageBytes}
          usedText={formatBytes(storageBytes)}
          remainingText={formatBytes(
            usageMetric(storageBytes, FREE_TIER_LIMITS.storageBytes).remaining,
          )}
          limitText={formatBytes(FREE_TIER_LIMITS.storageBytes)}
        />
        <UsageItem
          label="Akun pengguna"
          note="perkiraan aman untuk kuota MAU"
          used={userCount}
          limit={FREE_TIER_LIMITS.mau}
          usedText={`${formatCount(userCount)} akun`}
          remainingText={formatCount(
            usageMetric(userCount, FREE_TIER_LIMITS.mau).remaining,
          )}
          limitText={`${formatCount(FREE_TIER_LIMITS.mau)} MAU`}
        />
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        Jumlah akun adalah batas atas MAU bulan ini; MAU sebenarnya bisa lebih
        kecil. Egress, Edge Function, dan Realtime tidak dihitung di sini —
        lihat Supabase Dashboard → Usage.
      </p>
    </Card>
  );
}
