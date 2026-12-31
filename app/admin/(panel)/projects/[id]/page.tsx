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
  BackLink,
  Badge,
  Breadcrumbs,
  Card,
  PageHeader,
  PanelHeader,
  ProjectStatusBadge,
  formatDate,
  formatDateTime,
  formatRupiah,
  formatTime,
} from "@/components/admin/ui";
import BookingDesignPanel from "@/components/admin/BookingDesignPanel";
import ProjectPhasePanel from "@/components/admin/ProjectPhasePanel";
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
  draft: { label: "Draf", tone: "gray" },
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
  // Current phase decides which work panel shows on this page: the
  // design phase shows the design chooser / upload.
  const productImageUrl =
    [...(booking.products?.product_images ?? [])].sort(
      (a, b) => a.sort_order - b.sort_order,
    )[0]?.image_url ?? null;
  // All five phases are always shown in the tracker: green when done,
  // blue for the current phase, gray for phases not reached yet (and
  // phases with no rows, which are skipped by the flow).
  const steps = phaseOrder.map((key, i) => {
    const phase = flow.phases.find((p) => p.key === key)!;
    const state: "complete" | "current" | "upcoming" =
      phase.state === "complete"
        ? "complete"
        : phase.state === "current"
          ? "current"
          : "upcoming";
    return { ...phase, index: i, state };
  });

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <Breadcrumbs
          items={[
            { label: "Dasbor", href: "/admin" },
            { label: "Proyek", href: "/admin/projects" },
            { label: booking.customer_name },
          ]}
        />
        <BackLink href="/admin/projects" />
      </div>

      <PageHeader
        title="Detail Proyek"
        subtitle="Ringkasan persiapan dan kesiapan acara"
      />

      <Card className="mb-6">
        <PanelHeader
          title="Informasi Proyek"
          description="Data acara, produk, dan status proyek."
          actions={
            <Button asChild size="sm">
              <Link href={`/admin/bookings/${booking.id}`}>Buka Booking</Link>
            </Button>
          }
        />
        <div className="p-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 break-words text-base font-semibold text-foreground">
                {booking.customer_name}
              </p>
              <ProjectStatusBadge status={booking.project_status} />
              {booking.dp_received_at ? (
                <Badge tone="green">
                  Disiapkan {formatDateTime(booking.dp_received_at)}
                </Badge>
              ) : (
                <Badge tone="amber">Belum Disiapkan</Badge>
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
      </Card>

      <Card className="mb-6">
        <PanelHeader
          title="Fase Proyek"
          description="Tahap persiapan dari desain sampai bongkar. Hijau selesai, biru sedang berjalan, abu-abu belum."
        />
        <ol className="flex items-start gap-1 overflow-x-auto p-4 sm:gap-2">
          {steps.map((step) => {
            const complete = step.state === "complete";
            const current = step.state === "current";
            const nextDone =
              step.index < steps.length - 1 &&
              steps[step.index + 1].state !== "upcoming";
            return (
              <li
                key={step.key}
                className="flex min-w-16 flex-1 flex-col items-center text-center"
              >
                <div className="flex w-full items-center">
                  <span
                    aria-hidden
                    className={
                      "h-0.5 flex-1 " +
                      (step.index === 0
                        ? "bg-transparent"
                        : complete || current
                          ? "bg-emerald-500"
                          : "bg-border")
                    }
                  />
                  <span
                    className={
                      "flex size-8 shrink-0 items-center justify-center rounded-full border text-xs font-semibold " +
                      (complete
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : current
                          ? "border-blue-600 bg-blue-600 text-white ring-4 ring-blue-600/15"
                          : "border-border bg-muted text-muted-foreground")
                    }
                  >
                    {complete ? "✓" : step.index + 1}
                  </span>
                  <span
                    aria-hidden
                    className={
                      "h-0.5 flex-1 " +
                      (step.index === steps.length - 1
                        ? "bg-transparent"
                        : nextDone
                          ? "bg-emerald-500"
                          : "bg-border")
                    }
                  />
                </div>
                <p
                  className={
                    "mt-2 text-[11px] font-medium leading-tight sm:text-xs " +
                    (complete
                      ? "text-emerald-700 dark:text-emerald-400"
                      : current
                        ? "text-blue-700 dark:text-blue-400"
                        : "text-muted-foreground")
                  }
                >
                  {phaseTitles[step.key]}
                </p>
                <p className="mt-0.5 text-[10px] tabular-nums text-muted-foreground">
                  {step.total > 0 ? `${step.done}/${step.total}` : "—"}
                </p>
              </li>
            );
          })}
        </ol>
      </Card>

      <Card className="mb-6">
        <PanelHeader
          title="Kesiapan"
          description="Syarat agar acara siap dikerjakan."
        />
        <div className="flex flex-wrap items-start justify-between gap-3 p-4">
          <div>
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
        {flow.currentKey === "design" && (
          <div className="lg:col-span-2">
            <BookingDesignPanel
              bookingId={booking.id}
              productName={booking.products?.name ?? null}
              productImageUrl={productImageUrl}
              initialSource={booking.design_source ?? null}
              initialReferenceUrl={booking.design_reference_url ?? null}
              initialResultUrl={booking.design_result_url ?? null}
            />
          </div>
        )}
        {flow.currentKey && flow.currentKey !== "design" && (
          <ProjectPhasePanel
            bookingId={booking.id}
            phase={flow.currentKey}
            rows={checklist.filter((r) => r.phase === flow.currentKey)}
            finalInvoice={
              finalInvoice
                ? { id: finalInvoice.id, status: finalInvoice.status }
                : null
            }
          />
        )}
        {/* Checklist progress */}
        <Card>
          <PanelHeader
            title="Checklist"
            description="Progres persiapan per fase dan baris yang belum selesai."
            actions={
              <span className="text-xs text-muted-foreground">
                {flow.phases.reduce((n, p) => n + p.done, 0)}/
                {flow.phases.reduce((n, p) => n + p.total, 0)} selesai
              </span>
            }
          />
          <div className="p-4">
          {phaseRows.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Checklist belum dibuat. Checklist otomatis dibuat saat persiapan
              dimulai.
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
                  href={`/admin/checklists/${booking.id}`}
                  className="text-xs font-medium text-foreground underline underline-offset-4"
                >
                  Checklist persiapan di HP →
                </Link>
              </div>
            </>
          )}
          </div>
        </Card>

        <div className="space-y-6">
          {/* Staff */}
          <Card>
            <PanelHeader
              title="Staff"
              description="Helper yang ditugaskan dan status konfirmasinya."
              actions={
                staffPlanned > 0 ? (
                  <Badge tone="red">{staffPlanned} belum konfirmasi</Badge>
                ) : undefined
              }
            />
            <div className="p-4">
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
                          {row.staff?.name ?? "Staf"}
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
            </div>
          </Card>

          {/* Payment */}
          <Card>
            <PanelHeader
              title="Pembayaran"
              description="Tagihan, yang sudah dibayar, dan sisa."
            />
            <div className="p-4">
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
            </div>
          </Card>
        </div>

        {/* Event info */}
        <Card className="lg:col-span-2">
          <PanelHeader
            title="Acara"
            description="Detail acara untuk tim lapangan."
          />
          <div className="p-4">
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
          </div>
        </Card>
      </div>
    </div>
  );
}
