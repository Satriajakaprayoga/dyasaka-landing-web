import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase-server";
import { getSessionProfile } from "@/lib/admin-auth";
import type { ChecklistPhase, ChecklistStatus, ProjectStatus } from "@/lib/types";
import {
  Badge,
  Breadcrumbs,
  Card,
  PageHeader,
  ProjectStatusBadge,
  formatDate,
} from "@/components/admin/ui";
import { ChevronRightIcon } from "@/components/admin/icons";

type FieldworkRow = {
  id: string;
  customer_name: string;
  celebrant_name: string | null;
  event_date: string;
  project_status: ProjectStatus;
  product_name: string | null;
};

type Progress = { done: number; total: number };

function ProgressBadge({ progress }: { progress: Progress }) {
  if (progress.total === 0) {
    return <Badge tone="gray">Belum ada baris</Badge>;
  }
  return (
    <Badge tone={progress.done === progress.total ? "green" : "amber"}>
      Persiapan {progress.done}/{progress.total}
    </Badge>
  );
}

function Row({
  row,
  progress,
}: {
  row: FieldworkRow;
  progress: Progress;
}) {
  return (
    <Link
      href={`/admin/fieldwork/${row.id}`}
      className="flex min-h-16 items-center gap-3 px-4 py-3 transition hover:bg-muted/40 active:bg-muted/60"
    >
      <span className="w-20 shrink-0 text-xs text-muted-foreground">
        {formatDate(row.event_date)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">
          {row.customer_name}
          {row.celebrant_name && (
            <span className="font-normal text-muted-foreground">
              {" "}
              · {row.celebrant_name}
            </span>
          )}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {row.product_name ?? "Booking custom"}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <ProgressBadge progress={progress} />
        <ProjectStatusBadge status={row.project_status} />
      </div>
      <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

export default async function FieldworkPage() {
  const supabase = await createServerSupabase();
  const profile = await getSessionProfile(supabase);

  if (profile?.role === "staff") {
    const { data: assigned, error } = await supabase
      .from("staff_assigned_bookings")
      .select("*")
      .not("dp_received_at", "is", null)
      .neq("status", "cancelled")
      .order("event_date", { ascending: true })
      .limit(200);

    const rows = (assigned ?? []) as unknown as FieldworkRow[];
    const progress = new Map<string, Progress>();

    if (rows.length > 0) {
      const { data: checklistRows } = await supabase
        .from("staff_checklist_items")
        .select("booking_id, status")
        .in(
          "booking_id",
          rows.map((row) => row.id),
        )
        .eq("phase", "stock_check");

      for (const row of checklistRows ?? []) {
        const current = progress.get(row.booking_id) ?? { done: 0, total: 0 };
        current.total += 1;
        if (row.status === "done") current.done += 1;
        progress.set(row.booking_id, current);
      }
    }

    return (
      <div>
        <div className="mb-4">
          <Breadcrumbs items={[{ label: "Kerja Lapangan" }]} />
        </div>
        <PageHeader
          title="Kerja Lapangan"
          subtitle="Checklist persiapan acara yang ditugaskan kepadamu — ketuk untuk mengisi."
        />

        {error ? (
          <Card className="p-6">
            <p className="text-center text-sm text-destructive">
              Gagal memuat daftar acara. Muat ulang halaman untuk mencoba lagi.
            </p>
          </Card>
        ) : rows.length === 0 ? (
          <Card className="p-6">
            <p className="text-center text-sm font-medium text-foreground">
              Belum ada acara yang siap disiapkan
            </p>
            <p className="mt-1 text-center text-sm text-muted-foreground">
              Acara muncul di sini setelah persiapan dimulai dan kamu ditugaskan.
            </p>
          </Card>
        ) : (
          <Card className="divide-y divide-border overflow-hidden">
            {rows.map((row) => (
              <Row
                key={row.id}
                row={row}
                progress={progress.get(row.id) ?? { done: 0, total: 0 }}
              />
            ))}
          </Card>
        )}
      </div>
    );
  }

  const { data, error } = await supabase
    .from("bookings")
    .select(
      "id, customer_name, celebrant_name, event_date, project_status, products(name), checklist_items(phase, status)",
    )
    .not("dp_received_at", "is", null)
    .neq("status", "cancelled")
    .order("event_date", { ascending: true })
    .limit(200);

  const rows = (data ?? []) as unknown as (FieldworkRow & {
    products: { name: string } | null;
    checklist_items: { phase: ChecklistPhase; status: ChecklistStatus }[] | null;
  })[];

  return (
    <div>
      <div className="mb-4">
        <Breadcrumbs
          items={[{ label: "Dasbor", href: "/admin" }, { label: "Kerja Lapangan" }]}
        />
      </div>
      <PageHeader
        title="Kerja Lapangan"
        subtitle="Checklist persiapan semua acara yang sudah disiapkan. Bagikan halaman ini ke staf lapangan; status proyek ikut diperbarui otomatis."
      />

      {error ? (
        <Card className="p-6">
          <p className="text-center text-sm text-destructive">
            Gagal memuat daftar acara. Muat ulang halaman untuk mencoba lagi.
          </p>
        </Card>
      ) : rows.length === 0 ? (
        <Card className="p-6">
          <p className="text-center text-sm text-muted-foreground">
            Belum ada acara yang disiapkan. Checklist persiapan dibuat setelah
            persiapan dimulai.
          </p>
        </Card>
      ) : (
        <Card className="divide-y divide-border overflow-hidden">
          {rows.map((row) => {
            const prep = (row.checklist_items ?? []).filter(
              (item) => item.phase === "stock_check",
            );
            return (
              <Row
                key={row.id}
                row={{ ...row, product_name: row.products?.name ?? null }}
                progress={{
                  done: prep.filter((item) => item.status === "done").length,
                  total: prep.length,
                }}
              />
            );
          })}
        </Card>
      )}
    </div>
  );
}
