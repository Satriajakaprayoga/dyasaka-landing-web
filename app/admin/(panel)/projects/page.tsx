import Link from "next/link";
import { createServerSupabase } from "@/lib/supabase-server";
import { getSessionProfile } from "@/lib/admin-auth";
import type {
  BookingStaffStatus,
  ChecklistPhase,
  ChecklistStatus,
  ProjectStatus,
} from "@/lib/types";
import {
  assessProjectReadiness,
  projectDateGroup,
  type ProjectDateGroup,
  type ReadinessBlocker,
} from "@/lib/project-readiness";
import { addDaysKey, todayKey } from "@/lib/date";
import {
  Badge,
  Breadcrumbs,
  Card,
  PageHeader,
  ProjectStatusBadge,
  formatDate,
  formatTime,
} from "@/components/admin/ui";
import { ChevronRightIcon, PackageIcon } from "@/components/admin/icons";

type ProjectRow = {
  id: string;
  customer_name: string;
  celebrant_name: string | null;
  event_date: string;
  event_time?: string | null;
  project_status: ProjectStatus;
  dp_received_at: string | null;
  products: {
    name: string;
    product_images?: { image_url: string; sort_order: number }[] | null;
  } | null;
  theme: string | null;
  checklist_items: { phase: ChecklistPhase; status: ChecklistStatus }[] | null;
  booking_staff: { status: BookingStaffStatus }[] | null;
};

const HORIZONS = [
  { value: "7", label: "7 hari" },
  { value: "30", label: "30 hari" },
  { value: "all", label: "Semua aktif" },
] as const;

type Horizon = (typeof HORIZONS)[number]["value"];

const GROUP_ORDER: ProjectDateGroup[] = [
  "overdue",
  "today",
  "tomorrow",
  "this_week",
  "later",
];

const GROUP_LABEL: Record<ProjectDateGroup, string> = {
  overdue: "Terlewat",
  today: "Hari ini",
  tomorrow: "Besok",
  this_week: "Minggu ini",
  later: "Berikutnya",
};

function hrefFor(horizon: Horizon, showReady: boolean) {
  const sp = new URLSearchParams();
  if (horizon !== "30") sp.set("horizon", horizon);
  if (showReady) sp.set("ready", "1");
  const qs = sp.toString();
  return qs ? `/admin/projects?${qs}` : "/admin/projects";
}

/** Booked product cover, same shape as the booking card photo. */
function ProjectPhoto({
  name,
  images,
}: {
  name: string;
  images?: { image_url: string; sort_order: number }[] | null;
}) {
  const cover = [...(images ?? [])].sort(
    (a, b) => a.sort_order - b.sort_order,
  )[0];
  return (
    <div className="relative aspect-[5/6] w-16 shrink-0 overflow-hidden rounded-xl border border-border bg-muted sm:w-20">
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={cover.image_url}
          alt={name}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center">
          <PackageIcon className="h-5 w-5 text-muted-foreground" />
        </span>
      )}
    </div>
  );
}

function BlockerChip({ blocker }: { blocker: ReadinessBlocker }) {
  switch (blocker.code) {
    case "checklist_missing":
      return <Badge tone="amber">Checklist belum dibuat</Badge>;
    case "checklist_incomplete":
      return (
        <Badge tone="amber">
          Checklist {blocker.done}/{blocker.total}
        </Badge>
      );
    case "stock_need_order":
      return (
        <Badge tone="red">
          {blocker.count} item perlu dipesan
        </Badge>
      );
    case "staff_planned":
      return (
        <Badge tone="red">
          {blocker.count} staff belum konfirmasi
        </Badge>
      );
  }
}

export default async function ProjectsPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await props.searchParams;
  const rawHorizon = sp.horizon;
  const horizon: Horizon =
    rawHorizon === "7" || rawHorizon === "all" ? rawHorizon : "30";
  const showReady = sp.ready === "1";
  const today = todayKey();

  const supabase = await createServerSupabase();
  const profile = await getSessionProfile(supabase);

  // Staff lapangan hanya melihat acara yang ditugaskan, lewat view aman
  // tanpa harga/margin. Readiness tidak dihitung: datanya bukan haknya.
  if (profile?.role === "staff") {
    const { data: assigned, error: assignedError } = await supabase
      .from("staff_assigned_bookings")
      .select("*")
      .order("event_date", { ascending: true })
      .limit(200);

    const rows = (assigned ?? []) as unknown as {
      id: string;
      customer_name: string;
      celebrant_name: string | null;
      event_date: string;
      project_status: ProjectStatus;
      product_name: string | null;
    }[];

    const progress = new Map<string, { done: number; total: number }>();
    if (rows.length > 0) {
      const { data: checklistRows } = await supabase
        .from("staff_checklist_items")
        .select("booking_id, status")
        .in(
          "booking_id",
          rows.map((row) => row.id),
        );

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
          <Breadcrumbs items={[{ label: "Project" }]} />
        </div>

        <PageHeader
          title="Project Saya"
          subtitle="Acara yang ditugaskan kepadamu — terdekat lebih dulu."
        />

        {assignedError ? (
          <Card className="p-6">
            <p className="text-center text-sm text-destructive">
              Gagal memuat project. Muat ulang halaman untuk mencoba lagi.
            </p>
          </Card>
        ) : rows.length === 0 ? (
          <Card className="p-6">
            <p className="text-center text-sm text-muted-foreground">
              Belum ada acara yang ditugaskan kepadamu.
            </p>
          </Card>
        ) : (
          <Card className="overflow-hidden divide-y divide-border">
            {rows.map((row) => {
              const p = progress.get(row.id) ?? { done: 0, total: 0 };
              return (
                <Link
                  key={row.id}
                  href={`/admin/projects/${row.id}`}
                  className="flex gap-3 p-3 transition hover:bg-muted/40 md:p-4"
                >
                  <ProjectPhoto name={row.product_name ?? "Produk"} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 truncate text-sm font-semibold leading-snug text-foreground">
                        {row.customer_name}
                      </p>
                      <ProjectStatusBadge status={row.project_status} />
                    </div>
                    <div className="mt-0.5 flex items-baseline justify-between gap-2">
                      <p className="min-w-0 truncate text-xs text-muted-foreground">
                        {row.product_name ?? "Booking custom"}
                      </p>
                      <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                        {formatDate(row.event_date)}
                      </span>
                    </div>
                    {row.celebrant_name && (
                      <p className="truncate text-xs text-muted-foreground">
                        Untuk {row.celebrant_name}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <Badge tone={p.done === p.total && p.total > 0 ? "green" : "amber"}>
                        Checklist {p.done}/{p.total}
                      </Badge>
                    </div>
                  </div>
                </Link>
              );
            })}
          </Card>
        )}
      </div>
    );
  }

  let query = supabase
    .from("bookings")
    .select(
      "id, customer_name, celebrant_name, event_date, event_time, project_status, dp_received_at, theme, products(name, product_images(image_url, sort_order)), checklist_items(phase, status), booking_staff(status)",
    )
    // Entry gate: a booking becomes a project when its DP is received.
    .not("dp_received_at", "is", null)
    .neq("status", "cancelled")
    .neq("project_status", "completed")
    .order("event_date", { ascending: true })
    .limit(200);

  if (horizon !== "all") {
    // Past events stay on the board: an unfinished project from yesterday
    // is more urgent than one next week, so only the end is capped.
    const end = addDaysKey(today, horizon === "7" ? 7 : 30);
    query = query.lte("event_date", end);
  }

  const { data, error } = await query.returns<ProjectRow[]>();
  const rows = error ? [] : (data ?? []);

  const projects = rows.map((row) => {
    const readiness = assessProjectReadiness({
      checklist: row.checklist_items ?? [],
      staff: row.booking_staff ?? [],
    });
    return {
      ...row,
      ready: readiness.ready,
      blockers: readiness.blockers,
      group: projectDateGroup(row.event_date, today),
    };
  });

  const notReady = projects.filter((p) => !p.ready).length;
  const visible = showReady ? projects : projects.filter((p) => !p.ready);
  const grouped = GROUP_ORDER.map((group) => ({
    group,
    rows: visible.filter((p) => p.group === group),
  })).filter((g) => g.rows.length > 0);

  const capped = rows.length === 200;

  return (
    <div>
      <div className="mb-4">
        <Breadcrumbs
          items={[{ label: "Dashboard", href: "/admin" }, { label: "Project" }]}
        />
      </div>

      <PageHeader
        title="Project"
        subtitle="Acara ber-DP yang sedang dikerjakan — terdekat dan belum siap lebih dulu."
      >
        <Link
          href="/admin/bookings"
          className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground transition hover:text-foreground"
        >
          Booking
          <ChevronRightIcon className="h-4 w-4" />
        </Link>
      </PageHeader>

      <p className="mb-3 text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">{projects.length}</span>{" "}
        project ·{" "}
        <span className="font-semibold text-foreground">{notReady}</span> belum
        siap
        {capped && (
          <span className="text-muted-foreground"> · menampilkan 200 teratas</span>
        )}
      </p>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {HORIZONS.map((h) => (
          <Link
            key={h.value}
            href={hrefFor(h.value, showReady)}
            className={
              "inline-flex min-h-9 items-center rounded-full border px-3 py-2 text-xs font-medium transition " +
              (horizon === h.value
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background text-muted-foreground hover:border-input hover:text-foreground")
            }
          >
            {h.label}
          </Link>
        ))}

        <Link
          href={hrefFor(horizon, !showReady)}
          className={
            "inline-flex w-full items-center justify-center gap-2 rounded-full border px-3 py-2 text-xs font-medium transition sm:ml-auto sm:w-auto " +
            (showReady
              ? "border-emerald-600 bg-emerald-600 text-white"
              : "border-border bg-background text-muted-foreground hover:border-input hover:text-foreground")
          }
        >
          <span
            className={
              "flex h-3.5 w-3.5 items-center justify-center rounded-sm border " +
              (showReady ? "border-white bg-background/20" : "border-input")
            }
            aria-hidden="true"
          >
            {showReady ? "✓" : ""}
          </span>
          Tampilkan yang sudah siap
        </Link>
      </div>

      {error ? (
        <Card className="p-6">
          <p className="text-center text-sm text-destructive">
            Gagal memuat project. Muat ulang halaman untuk mencoba lagi.
          </p>
        </Card>
      ) : visible.length === 0 ? (
        <Card className="p-6">
          {projects.length === 0 ? (
            <div className="space-y-1 text-center text-sm text-muted-foreground">
              <p className="font-medium text-foreground">
                Tidak ada project pada rentang ini
              </p>
              <p>
                Booking muncul di sini setelah DP-nya ditandai diterima. Booking
                yang belum DP ada di daftar Booking.
              </p>
            </div>
          ) : (
            <div className="space-y-2 text-center text-sm text-muted-foreground">
              <p className="font-medium text-foreground">
                Semua project sudah siap
              </p>
              <p>Tidak ada yang perlu dikerjakan pada rentang ini.</p>
              <Link
                href={hrefFor(horizon, true)}
                className="inline-block text-sm font-medium text-foreground underline underline-offset-4"
              >
                Tampilkan yang sudah siap
              </Link>
            </div>
          )}
        </Card>
      ) : (
        <div className="space-y-5">
          {grouped.map(({ group, rows: groupRows }) => (
            <section key={group}>
              <h2 className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {GROUP_LABEL[group]}
                <span className="text-muted-foreground">{groupRows.length}</span>
              </h2>
              <Card className="overflow-hidden divide-y divide-border">
                {groupRows.map((p) => (
                  <Link
                    key={p.id}
                    href={`/admin/projects/${p.id}`}
                    className="flex gap-3 p-3 transition hover:bg-muted/40 md:p-4"
                  >
                    <ProjectPhoto
                      name={p.products?.name ?? "Produk"}
                      images={p.products?.product_images}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 truncate text-sm font-semibold leading-snug text-foreground">
                          {p.customer_name}
                        </p>
                        <ProjectStatusBadge status={p.project_status} />
                      </div>
                      <div className="mt-0.5 flex items-baseline justify-between gap-2">
                        <p className="min-w-0 truncate text-xs text-muted-foreground">
                          {p.products?.name ?? "Booking custom"}
                        </p>
                        <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                          {formatDate(p.event_date)}
                          {p.event_time ? ` · ${formatTime(p.event_time)}` : ""}
                        </span>
                      </div>
                      {p.theme && (
                        <p className="truncate text-xs text-muted-foreground">
                          Tema: {p.theme}
                        </p>
                      )}
                      {p.celebrant_name && (
                        <p className="truncate text-xs text-muted-foreground">
                          Untuk {p.celebrant_name}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {p.ready ? (
                          <Badge tone="green">Siap</Badge>
                        ) : (
                          p.blockers.map((blocker) => (
                            <BlockerChip
                              key={blocker.code}
                              blocker={blocker}
                            />
                          ))
                        )}
                      </div>
                    </div>
                  </Link>
                ))}
              </Card>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
