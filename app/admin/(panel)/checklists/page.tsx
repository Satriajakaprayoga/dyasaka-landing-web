import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase-server";
import { getSessionProfile } from "@/lib/admin-auth";
import type {
  ChecklistPhase,
  ChecklistStatus,
  ProjectStatus,
} from "@/lib/types";
import {
  Badge,
  Breadcrumbs,
  Card,
  PageHeader,
  ProjectStatusBadge,
  formatDate,
} from "@/components/admin/ui";
import { ChevronRightIcon } from "@/components/admin/icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";

type Filter = "open" | "need_order" | "done" | "all";

type ListBooking = {
  id: string;
  customer_name: string;
  celebrant_name: string | null;
  event_date: string;
  installation_date: string;
  project_status: ProjectStatus;
  products: { name: string } | null;
  checklist_items:
    | { phase: ChecklistPhase; status: ChecklistStatus }[]
    | null;
};

function filterHref(filter: Filter, query: string) {
  const params = new URLSearchParams();
  if (filter !== "open") params.set("f", filter);
  if (query) params.set("q", query);
  const qs = params.toString();
  return qs ? `/admin/checklists?${qs}` : "/admin/checklists";
}

function dateParts(iso: string) {
  const date = new Date(`${iso}T00:00:00`);
  return {
    day: date.toLocaleDateString("id-ID", { day: "2-digit" }),
    month: date.toLocaleDateString("id-ID", { month: "short" }),
  };
}

export default async function ChecklistsPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await props.searchParams;
  const filter: Filter =
    sp.f === "done" || sp.f === "need_order" || sp.f === "all"
      ? (sp.f as Filter)
      : "open";
  const query = typeof sp.q === "string" ? sp.q.trim() : "";

  const supabase = await createServerSupabase();
  const profile = await getSessionProfile(supabase);

  if (!profile) redirect("/admin/login");
  // The writing workspace is for admin/owner; staff keep the simpler
  // fieldwork form (status + notes only).
  if (profile.role === "staff") redirect("/admin/fieldwork");

  const { data, error } = await supabase
    .from("bookings")
    .select(
      "id, customer_name, celebrant_name, event_date, installation_date, project_status, products(name), checklist_items(phase, status)",
    )
    .not("dp_received_at", "is", null)
    .neq("status", "cancelled")
    .neq("project_status", "completed")
    .order("event_date", { ascending: true })
    .limit(200);

  const bookings = ((data ?? []) as unknown as ListBooking[]).map((row) => {
    const prep = (row.checklist_items ?? []).filter(
      (item) => item.phase === "stock_check",
    );
    const total = prep.length;
    const done = prep.filter((item) => item.status === "done").length;
    return {
      ...row,
      product_name: row.products?.name ?? null,
      total,
      done,
      open: total - done,
      needOrder: prep.filter((item) => item.status === "need_order").length,
      percent: total > 0 ? Math.round((done / total) * 100) : 0,
    };
  });

  const needle = query.toLowerCase();
  const searched = needle
    ? bookings.filter((row) =>
        [row.customer_name, row.celebrant_name, row.product_name]
          .filter((value): value is string => Boolean(value))
          .some((value) => value.toLowerCase().includes(needle)),
      )
    : bookings;

  const openBookings = searched.filter(
    (row) => row.total === 0 || row.done < row.total,
  );
  const needOrderBookings = searched.filter((row) => row.needOrder > 0);
  const doneBookings = searched.filter(
    (row) => row.total > 0 && row.done === row.total,
  );
  const visible =
    filter === "open"
      ? openBookings
      : filter === "need_order"
        ? needOrderBookings
        : filter === "done"
          ? doneBookings
          : searched;
  const openItems = openBookings.reduce((sum, row) => sum + row.open, 0);

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: "open", label: "Perlu dikerjakan", count: openBookings.length },
    { key: "need_order", label: "Perlu pesan", count: needOrderBookings.length },
    { key: "done", label: "Selesai", count: doneBookings.length },
    { key: "all", label: "Semua", count: searched.length },
  ];

  const emptyTitle = query
    ? `Tidak ada acara yang cocok dengan “${query}”`
    : filter === "need_order"
      ? "Tidak ada item yang perlu dipesan"
      : filter === "open"
        ? "Semua checklist sudah selesai"
        : "Belum ada acara pada filter ini";
  const emptySubtitle = query
    ? "Coba kata kunci lain atau hapus pencarian."
    : filter === "need_order"
      ? "Semua kebutuhan sudah siap atau belum ada yang ditandai perlu pesan."
      : filter === "open"
        ? "Buka tab Selesai untuk memeriksa kembali item yang sudah dicentang."
        : "Pilih filter lain untuk melihat acara lainnya.";

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="mb-4">
        <Breadcrumbs
          items={[
            { label: "Dasbor", href: "/admin" },
            { label: "Checklist Persiapan" },
          ]}
        />
      </div>
      <PageHeader
        title="Checklist Persiapan"
        subtitle="Tulis dan kerjakan persiapan acara langsung dari HP — tanpa membuka halaman booking."
      />

      {error ? (
        <Card className="p-6">
          <p className="text-center text-sm text-destructive">
            Gagal memuat daftar checklist. Muat ulang halaman untuk mencoba
            lagi.
          </p>
        </Card>
      ) : bookings.length === 0 ? (
        <Card className="p-6">
          <p className="text-center text-sm font-medium text-foreground">
            Belum ada acara yang disiapkan
          </p>
          <p className="mt-1 text-center text-sm text-muted-foreground">
            Checklist persiapan muncul di sini setelah persiapan dimulai.
          </p>
        </Card>
      ) : (
        <>
          <form action="/admin/checklists" method="get" className="mb-3 flex gap-2">
            {filter !== "open" && (
              <input type="hidden" name="f" value={filter} />
            )}
            <Input
              type="search"
              name="q"
              defaultValue={query}
              placeholder="Cari nama acara, customer, atau paket…"
              aria-label="Cari acara"
              className="h-10 flex-1"
            />
            <Button type="submit" variant="outline" className="h-10 shrink-0">
              Cari
            </Button>
          </form>

          {query && (
            <div className="mb-3 flex items-center justify-between gap-3 text-sm">
              <p className="min-w-0 truncate text-muted-foreground">
                Hasil untuk “<span className="font-medium text-foreground">{query}</span>”
              </p>
              <Link
                href={filterHref(filter, "")}
                className="shrink-0 text-xs font-medium text-foreground underline underline-offset-4"
              >
                Hapus pencarian
              </Link>
            </div>
          )}

          <div className="mb-3 flex items-baseline justify-between gap-3 rounded-xl bg-muted/60 px-4 py-3">
            <p className="text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">
                {openBookings.length} acara
              </span>{" "}
              perlu dikerjakan
            </p>
            <p className="text-sm font-medium tabular-nums text-foreground">
              {openItems} item tersisa
            </p>
          </div>

          <div className="mb-3 flex items-center gap-1.5 overflow-x-auto pb-1">
            {filters.map((item) => {
              const active = filter === item.key;
              return (
                <Link
                  key={item.key}
                  href={filterHref(item.key, query)}
                  aria-current={active ? "page" : undefined}
                  className={
                    "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition " +
                    (active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground")
                  }
                >
                  {item.label}
                  <span className="tabular-nums opacity-70">{item.count}</span>
                </Link>
              );
            })}
          </div>

          {visible.length === 0 ? (
            <Card className="p-6">
              <p className="text-center text-sm font-medium text-foreground">
                {emptyTitle}
              </p>
              <p className="mt-1 text-center text-sm text-muted-foreground">
                {emptySubtitle}
              </p>
            </Card>
          ) : (
            <Card className="divide-y divide-border overflow-hidden">
              {visible.map((row) => {
                const date = dateParts(row.event_date);
                const complete = row.total > 0 && row.done === row.total;
                return (
                  <Link
                    key={row.id}
                    href={`/admin/checklists/${row.id}`}
                    className="flex items-start gap-3 px-4 py-3.5 transition hover:bg-muted/40 active:bg-muted/60"
                  >
                    <span className="flex w-11 shrink-0 flex-col items-center rounded-xl bg-muted py-1.5">
                      <span className="text-base font-semibold leading-tight tabular-nums text-foreground">
                        {date.day}
                      </span>
                      <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                        {date.month}
                      </span>
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {row.customer_name}
                          {row.celebrant_name && (
                            <span className="font-normal text-muted-foreground">
                              {" "}
                              · {row.celebrant_name}
                            </span>
                          )}
                        </p>
                        <ProjectStatusBadge status={row.project_status} />
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {row.product_name ?? "Booking custom"} · pasang{" "}
                        {formatDate(row.installation_date)}
                      </p>

                      <div className="mt-2 flex items-center gap-2">
                        <Progress
                          value={row.percent}
                          aria-label={`Persiapan ${row.percent}%`}
                          className={
                            "h-1.5 flex-1 " +
                            (complete
                              ? "[&>[data-slot=progress-indicator]]:bg-emerald-600"
                              : "")
                          }
                        />
                        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                          {row.done}/{row.total}
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {row.total === 0 ? (
                          <Badge tone="amber">Belum ada item</Badge>
                        ) : complete ? (
                          <Badge tone="green">Siap</Badge>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">
                            {row.open} item belum selesai
                          </span>
                        )}
                        {row.needOrder > 0 && (
                          <Badge tone="red">
                            {row.needOrder} perlu pesan
                          </Badge>
                        )}
                      </div>
                    </div>

                    <ChevronRightIcon className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" />
                  </Link>
                );
              })}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
