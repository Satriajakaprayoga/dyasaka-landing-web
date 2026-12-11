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
} from "@/components/admin/ui";
import { ChevronRightIcon, ExternalLinkIcon } from "@/components/admin/icons";
import { bookingMapHref, toMapPoint } from "@/lib/map-location";

type ProjectRow = {
  id: string;
  customer_name: string;
  celebrant_name: string | null;
  event_date: string;
  project_status: ProjectStatus;
  dp_received_at: string | null;
  event_address: string | null;
  event_latitude: number | null;
  event_longitude: number | null;
  event_map_url: string | null;
  products: { name: string } | null;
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

/** Satu baris lokasi ringkas: alamat terpotong + tautan peta di kanan. */
function RowLocation({
  address,
  latitude,
  longitude,
  mapUrl,
}: {
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  mapUrl: string | null;
}) {
  const point = toMapPoint(latitude, longitude);
  if (!address && !point && !mapUrl) return null;

  const href = bookingMapHref({
    address: address ?? "",
    latitude,
    longitude,
    mapUrl,
  });

  return (
    <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
      {address && <span className="truncate">{address}</span>}
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Buka lokasi acara ${address ?? ""} di Google Maps`.trim()}
        className="relative z-10 inline-flex shrink-0 items-center gap-0.5 font-medium text-foreground underline decoration-border underline-offset-2 transition hover:decoration-foreground"
      >
        Peta
        <ExternalLinkIcon className="h-3 w-3" />
      </a>
    </p>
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
      event_address: string | null;
      event_latitude: number | null;
      event_longitude: number | null;
      event_map_url: string | null;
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
                <div
                  key={row.id}
                  className="relative grid grid-cols-[4.75rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-3 transition hover:bg-muted/40 sm:flex sm:flex-wrap sm:gap-x-4"
                >
                  <Link
                    href={`/admin/projects/${row.id}`}
                    aria-label={`Buka project ${row.customer_name}`}
                    className="absolute inset-0 z-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
                  />
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatDate(row.event_date)}
                  </span>
                  <div className="min-w-0 sm:flex-1">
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
                    <RowLocation
                      address={row.event_address}
                      latitude={row.event_latitude}
                      longitude={row.event_longitude}
                      mapUrl={row.event_map_url}
                    />
                  </div>
                  <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-1.5 sm:col-span-1 sm:ml-auto sm:justify-end">
                    <ProjectStatusBadge status={row.project_status} />
                    <Badge tone={p.done === p.total && p.total > 0 ? "green" : "amber"}>
                      Checklist {p.done}/{p.total}
                    </Badge>
                  </div>
                </div>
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
      "id, customer_name, celebrant_name, event_date, project_status, dp_received_at, event_address, event_latitude, event_longitude, event_map_url, products(name), checklist_items(phase, status), booking_staff(status)",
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
                  <div
                    key={p.id}
                    className="relative grid grid-cols-[4.75rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 px-4 py-3 transition hover:bg-muted/40 sm:flex sm:flex-wrap sm:gap-x-4"
                  >
                    <Link
                      href={`/admin/projects/${p.id}`}
                      aria-label={`Buka project ${p.customer_name}`}
                      className="absolute inset-0 z-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary"
                    />
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {formatDate(p.event_date)}
                    </span>
                    <div className="min-w-0 sm:flex-1">
                      <p className="truncate text-sm font-medium text-foreground">
                        {p.customer_name}
                        {p.celebrant_name && (
                          <span className="font-normal text-muted-foreground">
                            {" "}
                            · {p.celebrant_name}
                          </span>
                        )}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {p.products?.name ?? "Booking custom"}
                      </p>
                      <RowLocation
                        address={p.event_address}
                        latitude={p.event_latitude}
                        longitude={p.event_longitude}
                        mapUrl={p.event_map_url}
                      />
                    </div>
                    <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-1.5 sm:col-span-1 sm:ml-auto sm:justify-end">
                      <ProjectStatusBadge status={p.project_status} />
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
                ))}
              </Card>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
