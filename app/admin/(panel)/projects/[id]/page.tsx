import Link from "next/link";
import { notFound } from "next/navigation";
import { createServerSupabase } from "@/lib/supabase-server";
import { getSessionProfile } from "@/lib/admin-auth";
import StaffFieldworkView, {
  type StaffBooking,
  type StaffChecklistRow,
  type StaffItem,
} from "@/components/admin/StaffFieldworkView";
import type {
  Booking,
  BookingStaffStatus,
  ChecklistItem,
  InvoiceStatus,
  InvoiceType,
  Product,
} from "@/lib/types";
import {
  buildChecklistFlow,
  phaseOrder,
  phaseTitles,
} from "@/lib/checklist-phases";
import { assessProjectReadiness } from "@/lib/project-readiness";
import {
  balanceDue,
  effectivePaid,
  netPaid,
  type PaymentRow,
} from "@/lib/invoice-payments";
import {
  Badge,
  BookingStatusBadge,
  Breadcrumbs,
  Card,
  ProjectStatusBadge,
  formatDate,
  formatDateTime,
  formatRupiah,
  formatTime,
} from "@/components/admin/ui";
import { ArrowLeftIcon, PackageIcon } from "@/components/admin/icons";
import { Button } from "@/components/ui/button";

type BookingWithProduct = Booking & {
  products:
    | (Pick<Product, "name"> & {
        product_images?: { image_url: string; sort_order: number }[] | null;
      })
    | null;
};

type StaffRow = {
  id: string;
  role: string | null;
  planned_pay: number;
  status: BookingStaffStatus;
  staff: { name: string } | null;
};

type InvoiceRow = {
  id: string;
  invoice_type: InvoiceType;
  status: InvoiceStatus;
  invoice_number: string | null;
  total: number;
  due_date: string | null;
};

const staffStatusLabel: Record<
  BookingStaffStatus,
  { label: string; tone: "amber" | "green" | "gray" }
> = {
  planned: { label: "Rencana", tone: "amber" },
  confirmed: { label: "Dikonfirmasi", tone: "green" },
  cancelled: { label: "Dibatalkan", tone: "gray" },
};

const invoiceStatusLabel: Record<
  InvoiceStatus,
  { label: string; tone: "gray" | "amber" | "green" | "red" }
> = {
  draft: { label: "Draft", tone: "gray" },
  issued: { label: "Terbit", tone: "amber" },
  paid: { label: "Lunas", tone: "green" },
  void: { label: "Dibatalkan", tone: "red" },
};

const invoiceTypeLabel: Record<InvoiceType, string> = {
  dp: "DP",
  final: "Pelunasan",
};

function rowStatusLabel(item: ChecklistItem) {
  if (item.status === "done") return "Selesai";
  if (item.status === "in_stock") return "Disiapkan";
  if (item.status === "printed") return "Sudah dicetak";
  if (item.status === "need_order") return "Perlu pesan";
  return "Menunggu";
}

export default async function ProjectDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const params = await props.params;
  const bookingId = params.id;
  const supabase = await createServerSupabase();
  const profile = await getSessionProfile(supabase);

  // Staff lapangan memakai tampilan kerja yang aman: tanpa invoice, gaji,
  // margin, atau harga. View hanya mengembalikan acara yang ditugaskan.
  if (profile?.role === "staff") {
    const [bookingRes, itemsRes, checklistRes] = await Promise.all([
      supabase
        .from("staff_assigned_bookings")
        .select("*")
        .eq("id", bookingId)
        .maybeSingle(),
      supabase
        .from("staff_booking_items")
        .select("*")
        .eq("booking_id", bookingId)
        .order("item_name"),
      supabase
        .from("staff_checklist_items")
        .select("*")
        .eq("booking_id", bookingId)
        .order("sort_order"),
    ]);

    if (!bookingRes.data) notFound();

    return (
      <StaffFieldworkView
        booking={bookingRes.data as unknown as StaffBooking}
        items={(itemsRes.data ?? []) as unknown as StaffItem[]}
        checklist={
          (checklistRes.data ?? []) as unknown as StaffChecklistRow[]
        }
      />
    );
  }

  const [bookingRes, checklistRes, staffRes, invoicesRes, txRes] =
    await Promise.all([
      supabase
        .from("bookings")
        .select("*, products(name, product_images(image_url, sort_order))")
        .eq("id", bookingId)
        .single(),
      supabase
        .from("checklist_items")
        .select("*")
        .eq("booking_id", bookingId)
        .order("sort_order"),
      supabase
        .from("booking_staff")
        .select("id, role, planned_pay, status, staff:staff(name)")
        .eq("booking_id", bookingId)
        .order("created_at"),
      supabase
        .from("invoices")
        .select("id, invoice_type, status, invoice_number, total, due_date")
        .eq("booking_id", bookingId)
        .order("created_at"),
      supabase
        .from("transactions")
        .select("invoice_id, direction, amount")
        .eq("booking_id", bookingId)
        .not("invoice_id", "is", null),
    ]);

  if (!bookingRes.data) {
    notFound();
  }

  const booking = bookingRes.data as unknown as BookingWithProduct;
  const checklist = (checklistRes.data ?? []) as unknown as ChecklistItem[];
  const staff = (staffRes.data ?? []) as unknown as StaffRow[];
  const invoices = (invoicesRes.data ?? []) as unknown as InvoiceRow[];
  const txRows = (txRes.data ?? []) as {
    invoice_id: string | null;
    direction: string;
    amount: number;
  }[];

  const flow = buildChecklistFlow(checklist);
  const readiness = assessProjectReadiness({
    checklist: checklist.map((r) => ({ phase: r.phase, status: r.status })),
    staff: staff.map((s) => ({ status: s.status })),
  });

  const txByInvoice = new Map<string, PaymentRow[]>();
  for (const tx of txRows) {
    if (!tx.invoice_id) continue;
    const list = txByInvoice.get(tx.invoice_id) ?? [];
    list.push({ direction: tx.direction, amount: tx.amount });
    txByInvoice.set(tx.invoice_id, list);
  }

  const bookingPaid = netPaid(
    txRows.map((t) => ({ direction: t.direction, amount: t.amount })),
  );

  const invoiceLines = invoices.map((inv) => {
    const paid = netPaid(txByInvoice.get(inv.id) ?? []);
    const effective = effectivePaid(inv.invoice_type, paid, bookingPaid);
    const total = Number(inv.total);
    return {
      ...inv,
      total,
      paid: effective,
      balance: balanceDue(total, effective),
    };
  });

  const liveInvoices = invoiceLines.filter((i) => i.status !== "void");
  const finalInvoice =
    liveInvoices.find((i) => i.invoice_type === "final") ?? null;
  // The final invoice bills the whole event; before it exists the DP
  // invoice is the only bill on record.
  const totalBilled = finalInvoice
    ? finalInvoice.total
    : liveInvoices.reduce((sum, i) => sum + i.total, 0);
  const outstanding = balanceDue(totalBilled, bookingPaid);

  const openRows = checklist
    .filter((row) => row.status !== "done")
    .sort(
      (a, b) =>
        phaseOrder.indexOf(a.phase) - phaseOrder.indexOf(b.phase) ||
        a.sort_order - b.sort_order,
    );
  const staffPlanned = staff.filter((s) => s.status === "planned").length;
  const phaseRows = flow.phases.filter((p) => p.state !== "empty");
  const productCover =
    [...(booking.products?.product_images ?? [])].sort(
      (a, b) => a.sort_order - b.sort_order,
    )[0] ?? null;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <Breadcrumbs
          items={[
            { label: "Dashboard", href: "/admin" },
            { label: "Project", href: "/admin/projects" },
            { label: booking.customer_name },
          ]}
        />
        <Link
          href="/admin/projects"
          aria-label="Kembali ke daftar project"
          className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-foreground"
        >
          <ArrowLeftIcon className="h-4 w-4" />
          <span className="hidden sm:inline">Project</span>
        </Link>
      </div>

      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-1 gap-3">
          <div className="relative aspect-[5/6] w-16 shrink-0 overflow-hidden rounded-xl border border-border bg-muted sm:w-20">
            {productCover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={productCover.image_url}
                alt={booking.products?.name ?? "Produk"}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="flex h-full w-full items-center justify-center">
                <PackageIcon className="h-5 w-5 text-muted-foreground" />
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="min-w-0 break-words text-xl font-semibold text-foreground sm:text-2xl">
                {booking.customer_name}
              </h1>
              <BookingStatusBadge status={booking.status} />
              <ProjectStatusBadge status={booking.project_status} />
              {booking.dp_received_at ? (
                <Badge tone="green">
                  DP {formatDateTime(booking.dp_received_at)}
                </Badge>
              ) : (
                <Badge tone="amber">DP Belum</Badge>
              )}
            </div>
            <p className="mt-1 text-sm font-medium text-foreground">
              {booking.products?.name ?? "Booking custom"}
              {booking.celebrant_name
                ? ` · Untuk ${booking.celebrant_name}`
                : ""}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Tema: {booking.theme || "--"}
              {" · "}
              {formatDate(booking.event_date)}
              {booking.event_time ? ` · ${formatTime(booking.event_time)}` : ""}
            </p>
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
              <span className="font-medium text-foreground">Catatan:</span>{" "}
              {booking.message?.trim() ? booking.message : "--"}
            </p>
          </div>
        </div>
        <Button asChild className="w-full sm:w-auto">
          <Link href={`/admin/bookings/${booking.id}`}>Buka Booking</Link>
        </Button>
      </div>

      <Card className="mb-6 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Kesiapan
            </p>
            {readiness.ready ? (
              <p className="mt-1 flex items-start gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                  ✓
                </span>
                Siap dikerjakan — desain, persiapan, dan loading selesai.
              </p>
            ) : (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {readiness.blockers.map((blocker) => {
                  switch (blocker.code) {
                    case "checklist_missing":
                      return (
                        <Badge key={blocker.code} tone="amber">
                          Checklist belum dibuat
                        </Badge>
                      );
                    case "checklist_incomplete":
                      return (
                        <Badge key={blocker.code} tone="amber">
                          Checklist {blocker.done}/{blocker.total}
                        </Badge>
                      );
                    case "stock_need_order":
                      return (
                        <Badge key={blocker.code} tone="red">
                          {blocker.count} item perlu dipesan
                        </Badge>
                      );
                    case "staff_planned":
                      return (
                        <Badge key={blocker.code} tone="red">
                          {blocker.count} staff belum konfirmasi
                        </Badge>
                      );
                  }
                })}
              </div>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Instalasi & bongkar tidak menghalangi keberangkatan.
          </p>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Checklist progress */}
        <Card className="p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-foreground">Checklist</h2>
            <span className="text-xs text-muted-foreground">
              {flow.phases.reduce((n, p) => n + p.done, 0)}/
              {flow.phases.reduce((n, p) => n + p.total, 0)} selesai
            </span>
          </div>

          {phaseRows.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Checklist belum dibuat. Checklist otomatis dibuat saat DP
              ditandai diterima.
            </p>
          ) : (
            <>
              <div className="mb-4 space-y-2.5">
                {phaseRows.map((phase) => {
                  const percent =
                    phase.total > 0
                      ? Math.round((phase.done / phase.total) * 100)
                      : 0;
                  return (
                    <div key={phase.key}>
                      <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-foreground">
                          {phaseTitles[phase.key]}
                          {phase.state === "current" && (
                            <span className="ml-1.5 text-muted-foreground">
                              · sedang dikerjakan
                            </span>
                          )}
                        </span>
                        <span className="tabular-nums text-muted-foreground">
                          {phase.done}/{phase.total}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div
                          className={
                            "h-full rounded-full " +
                            (phase.state === "complete"
                              ? "bg-emerald-500"
                              : "bg-primary")
                          }
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {openRows.length} baris terbuka
              </p>
              {openRows.length === 0 ? (
                <p className="text-sm text-emerald-700 dark:text-emerald-400">
                  Semua baris checklist selesai.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {openRows.slice(0, 8).map((row) => (
                    <li
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-1.5"
                    >
                      <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                        {row.label}
                      </span>
                      <span className="flex flex-wrap items-center justify-end gap-1.5">
                        <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
                          {phaseTitles[row.phase]}
                        </span>
                        <Badge
                          tone={
                            row.status === "need_order" ? "red" : "amber"
                          }
                        >
                          {rowStatusLabel(row)}
                        </Badge>
                        {row.damaged && <Badge tone="red">Rusak</Badge>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {openRows.length > 8 && (
                <p className="pt-1 text-xs text-muted-foreground">
                  +{openRows.length - 8} baris lain
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                <Link
                  href={`/admin/bookings/${booking.id}`}
                  className="text-xs font-medium text-foreground underline underline-offset-4"
                >
                  Kerjakan checklist di booking →
                </Link>
                <Link
                  href={`/admin/checklists/${booking.id}`}
                  className="text-xs font-medium text-foreground underline underline-offset-4"
                >
                  Checklist persiapan di HP →
                </Link>
              </div>
            </>
          )}
        </Card>

        <div className="space-y-6">
          {/* Staff */}
          <Card className="p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 className="font-semibold text-foreground">Staff</h2>
              {staffPlanned > 0 && (
                <Badge tone="red">{staffPlanned} belum konfirmasi</Badge>
              )}
            </div>
            {staff.length === 0 ? (
              <p className="py-2 text-sm text-muted-foreground">
                Belum ada staff yang ditugaskan.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {staff.map((row) => {
                  const status = staffStatusLabel[row.status];
                  return (
                    <li
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {row.staff?.name ?? "Staff"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {row.role ?? "Tanpa peran"} ·{" "}
                          {formatRupiah(Number(row.planned_pay))}
                        </p>
                      </div>
                      <Badge tone={status.tone}>{status.label}</Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          {/* Payment */}
          <Card className="p-4">
            <h2 className="mb-3 font-semibold text-foreground">Pembayaran</h2>

            <dl className="mb-3 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 sm:gap-2">
              <div className="min-w-0">
                <dt className="text-muted-foreground">Tagihan</dt>
                <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                  {formatRupiah(totalBilled)}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground">Dibayar</dt>
                <dd className="mt-0.5 font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {formatRupiah(bookingPaid)}
                </dd>
              </div>
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <dt className="text-muted-foreground">Sisa</dt>
                <dd
                  className={
                    "mt-0.5 font-semibold tabular-nums " +
                    (outstanding > 0 ? "text-destructive" : "text-foreground")
                  }
                >
                  {formatRupiah(outstanding)}
                </dd>
              </div>
            </dl>

            {!finalInvoice && totalBilled > 0 && (
              <p className="mb-2 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-700">
                Belum ada invoice pelunasan — angka di atas baru tagihan yang
                sudah diterbitkan, bukan total acara.
              </p>
            )}

            {invoiceLines.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Belum ada invoice. Buat invoice DP dari halaman booking.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {invoiceLines.map((inv) => {
                  const status = invoiceStatusLabel[inv.status];
                  return (
                    <li key={inv.id} className="py-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                          {invoiceTypeLabel[inv.invoice_type]}
                          {inv.invoice_number && (
                            <span className="text-xs font-normal text-muted-foreground">
                              {inv.invoice_number}
                            </span>
                          )}
                        </span>
                        <Badge tone={status.tone}>{status.label}</Badge>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span>
                          {formatRupiah(inv.total)} · dibayar{" "}
                          {formatRupiah(inv.paid)}
                          {inv.balance > 0
                            ? ` · sisa ${formatRupiah(inv.balance)}`
                            : ""}
                        </span>
                        <Link
                          href={`/admin/bookings/${booking.id}/invoice/${inv.id}`}
                          className="font-medium text-foreground underline underline-offset-4"
                        >
                          Buka
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        {/* Event info */}
        <Card className="p-4 lg:col-span-2">
          <h2 className="mb-3 font-semibold text-foreground">Acara</h2>
          <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs text-muted-foreground">Tanggal acara</dt>
              <dd className="mt-0.5 text-foreground">
                {formatDate(booking.event_date)}
                {booking.event_time ? ` · ${formatTime(booking.event_time)}` : ""}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Instalasi</dt>
              <dd className="mt-0.5 text-foreground">
                {formatDate(booking.installation_date)}
                {booking.installation_time
                  ? ` · ${formatTime(booking.installation_time)}`
                  : ""}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Telepon</dt>
              <dd className="mt-0.5 text-foreground">{booking.phone}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Tema</dt>
              <dd className="mt-0.5 text-foreground">
                {booking.theme || "--"}
              </dd>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <dt className="text-xs text-muted-foreground">Lokasi</dt>
              <dd className="mt-0.5 text-foreground">{booking.event_address}</dd>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <dt className="text-xs text-muted-foreground">Catatan</dt>
              <dd className="mt-0.5 whitespace-pre-line break-words text-foreground">
                {booking.message?.trim() ? booking.message : "--"}
              </dd>
            </div>
          </dl>
        </Card>
      </div>
    </div>
  );
}
