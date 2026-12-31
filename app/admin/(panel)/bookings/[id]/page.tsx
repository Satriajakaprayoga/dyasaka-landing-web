import { Suspense } from "react";
import { createServerSupabase } from "@/lib/supabase-server";
import { notFound } from "next/navigation";
import type {
  Booking,
  BookingStatus,
  ChecklistItem,
  Product,
  ProductCostSource,
} from "@/lib/types";
import Link from "next/link";
import BookingItemsPanel, {
  type BookingCatalogItem,
  type BookingItemRow,
} from "@/components/admin/BookingItemsPanel";
import ChecklistPanel from "@/components/admin/ChecklistPanel";
import BookingDetailActions, {
  type InvoiceRef,
} from "@/components/admin/BookingDetailActions";
import BookingStaffPanel, {
  type StaffAssignmentRow,
} from "@/components/admin/BookingStaffPanel";
import {
  BackLink,
  Badge,
  BookingStatusBadge,
  Breadcrumbs,
  Card,
  PageHeader,
  ProjectStatusBadge,
  btnSecondary,
  formatDate,
  formatDateTime,
  formatRupiah,
  formatTime,
} from "@/components/admin/ui";
import { ClipboardIcon } from "@/components/admin/icons";
import BookingLocationMap from "@/components/admin/BookingLocationMap";
import BookingDesignPanel from "@/components/admin/BookingDesignPanel";
import BookingConfirmButton from "@/components/admin/BookingConfirmButton";
import BookingCardMenu from "@/components/admin/BookingCardMenu";
import { BookingPanelsSkeleton } from "@/components/admin/skeletons";
import { summarizeInvoiceCosts } from "@/lib/invoice-costs";
import { packageMarginCosts } from "@/lib/product-source";
import { bookingMapHref } from "@/lib/map-location";

type BookingWithProduct = Booking & {
  products:
    | (Pick<Product, "name" | "price" | "vendor_price" | "cost_source"> & {
        product_images: { image_url: string; sort_order: number }[] | null;
      })
    | null;
};

export default async function BookingDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const params = await props.params;
  const supabase = await createServerSupabase();

  const { data: booking } = await supabase
    .from("bookings")
    .select(
      "*, products(name, price, vendor_price, cost_source, product_images(image_url, sort_order))",
    )
    .eq("id", params.id)
    .single();

  if (!booking) {
    notFound();
  }

  // Several invoices per booking (dp + final) — the action buttons show
  // one slot per type, so fetch every invoice's type and status.
  const { data: invoiceRefs } = await supabase
    .from("invoices")
    .select("id, status, invoice_type")
    .eq("booking_id", params.id)
    .order("created_at");

  // Header-level totals for the DP shortcut: billed total mirrors the
  // final-invoice builder, paid is net money already in the ledger.
  const [{ data: headerItems }, { data: headerTx }] = await Promise.all([
    supabase
      .from("booking_items")
      .select("quantity, unit_price, is_included")
      .eq("booking_id", params.id),
    supabase
      .from("transactions")
      .select("direction, amount, invoice_id")
      .eq("booking_id", params.id)
      .not("invoice_id", "is", null),
  ]);
  const bookingTotal =
    Number(booking.package_price ?? 0) +
    (headerItems ?? [])
      .filter((it) => !it.is_included)
      .reduce((sum, it) => sum + Number(it.unit_price) * it.quantity, 0) +
    Number(booking.transport_fee ?? 0);
  const bookingPaid = (headerTx ?? []).reduce(
    (sum, t) => sum + (t.direction === "in" ? Number(t.amount) : -Number(t.amount)),
    0,
  );
  const bookingProductPrice = Number(
    booking.package_price ?? booking.products?.price ?? 0,
  );
  const bookingRemaining = Math.max(bookingTotal - bookingPaid, 0);

  const b = booking as BookingWithProduct;
  const needsConfirmation = b.status !== "confirmed" && b.status !== "done";
  const productDesignUrl =
    b.products?.product_images
      ?.slice()
      .sort((a, z) => a.sort_order - z.sort_order)[0]?.image_url ?? null;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-4">
        <Breadcrumbs
          items={[
            { label: "Dasbor", href: "/admin" },
            { label: "Booking", href: "/admin/bookings" },
            { label: b.customer_name },
          ]}
        />
        <BackLink
          href="/admin/bookings"
          className="h-10 justify-center rounded-lg border border-input bg-background px-3 sm:h-auto sm:border-transparent sm:bg-transparent"
        />
      </div>

      <PageHeader title="Detail Booking" subtitle="Informasi lengkap booking acara">
        <Link
          href={`/admin/checklists/${b.id}`}
          className={`${btnSecondary} h-10 justify-center sm:h-8`}
        >
          <ClipboardIcon className="size-4" />
          Checklist Persiapan
        </Link>
      </PageHeader>

      {needsConfirmation && (
        <Card className="mb-6 border-amber-200 bg-amber-500/10 p-4">
          <p className="text-sm font-medium text-amber-800">
            Booking {b.products ? "dari katalog" : "ini"} belum dikonfirmasi
            {b.status === "cancelled" ? " (dibatalkan)" : ""}.
          </p>
          <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
            {b.status === "cancelled"
              ? "Booking yang dibatalkan tidak bisa dibuatkan invoice."
              : "Klik Konfirmasi Booking untuk mengisi ongkir. Setelah disimpan, status otomatis menjadi Dikonfirmasi. Invoice baru bisa dibuat setelah booking dikonfirmasi."}
          </p>
          {b.status !== "cancelled" && (
            <div className="mt-3">
              <BookingConfirmButton
                bookingId={b.id}
                transportFee={b.transport_fee ?? null}
              />
            </div>
          )}
        </Card>
      )}

      <Card className="mb-6 p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-sm font-bold text-foreground">Informasi Booking</p>
          <BookingCardMenu
            bookingId={b.id}
            customerName={b.customer_name}
            phone={b.phone}
          />
        </div>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Customer
            </p>
            <p className="mt-0.5 text-lg font-semibold text-foreground">
              {b.customer_name}
            </p>
            <p className="mt-0.5 text-sm font-semibold text-foreground">
              {formatDate(b.event_date)}
            </p>
            <p className="mt-2">
              <span className="block text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Produk &amp; Tema
              </span>
              <span className="mt-0.5 block text-sm text-foreground">
                {b.products?.name ?? "Booking custom"}
                {b.theme?.trim() && (
                  <span className="text-muted-foreground">
                    {" "}
                    ({b.theme})
                  </span>
                )}
              </span>
            </p>
            <p className="mt-4">
              <span className="block text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Pemasangan
              </span>
              <span className="mt-0.5 block text-sm font-medium text-foreground">
                {formatDate(b.installation_date)}
                {b.installation_time
                  ? ` · ${formatTime(b.installation_time)}`
                  : ""}
              </span>
            </p>
            <p className="mt-4">
              <span className="block text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Nama yang Dirayakan
              </span>
              <span className="mt-0.5 block text-sm font-medium text-foreground">
                {b.celebrant_name?.trim() ? b.celebrant_name : "-"}
              </span>
            </p>
            <p className="mt-4">
              <span className="block text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Catatan
              </span>
              <span className="mt-0.5 block whitespace-pre-line text-sm font-medium text-foreground">
                {b.message?.trim() ? b.message : "-"}
              </span>
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Status Booking
            </p>
            <div className="mt-0.5">
              <BookingStatusBadge status={b.status} />
            </div>
            <p className="mt-3 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Status Proyek
            </p>
            <div className="mt-0.5 flex justify-end">
              <ProjectStatusBadge status={b.project_status} />
            </div>
          </div>
        </div>
        <div className="mt-4">
          <p className="block text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Lokasi Acara
          </p>
          <div className="mt-0.5 flex w-full items-start justify-between gap-3">
            <p className="min-w-0 flex-1 whitespace-pre-line text-sm font-medium text-foreground">
              {b.event_address}
            </p>
            <a
              href={bookingMapHref({
                address: b.event_address,
                latitude: b.event_latitude ?? null,
                longitude: b.event_longitude ?? null,
                mapUrl: b.event_map_url ?? null,
              })}
              target="_blank"
              rel="noopener noreferrer"
              className="shrink-0 text-right text-xs font-medium text-foreground underline decoration-border underline-offset-2 transition hover:decoration-foreground"
            >
              Lihat Google Maps
            </a>
          </div>
          <BookingLocationMap
            address={b.event_address}
            latitude={b.event_latitude ?? null}
            longitude={b.event_longitude ?? null}
            mapUrl={b.event_map_url ?? null}
            hideLink
          />
        </div>
      </Card>

      <Card className="mb-6 p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-sm font-bold text-foreground">
            Informasi Pembayaran
          </p>
          <BookingDetailActions
            bookingId={b.id}
            bookingStatus={b.status}
            dpReceivedAt={b.dp_received_at}
            invoices={(invoiceRefs ?? []) as InvoiceRef[]}
            total={bookingTotal}
            paid={bookingPaid}
          />
        </div>
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Harga Produk
            </p>
            <p className="mt-0.5 text-sm font-medium text-foreground">
              {formatRupiah(bookingProductPrice)}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Status DP
            </p>
            <div className="mt-0.5 flex items-center justify-end gap-2">
              {b.dp_received_at ? (
                <>
                  <Badge tone="green">DP Diterima</Badge>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(b.dp_received_at)}
                  </span>
                </>
              ) : (
                <Badge tone="amber">DP Belum</Badge>
              )}
            </div>
          </div>
        </div>
        <div className="min-w-0">
          <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Biaya Transport
          </p>
          <p className="mt-0.5 text-sm font-medium text-foreground">
            {b.transport_fee != null ? formatRupiah(b.transport_fee) : "-"}
          </p>
          {(b.transport_fuel_cost != null ||
            b.transport_toll_cost != null) && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              Trip: bensin {formatRupiah(b.transport_fuel_cost ?? 0)} · toll{" "}
              {formatRupiah(b.transport_toll_cost ?? 0)}
            </p>
          )}
        </div>
        <div className="mt-4 border-t border-border pt-4">
          <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Total Keseluruhan
          </p>
          <p className="mt-0.5 text-sm font-semibold text-foreground">
            {formatRupiah(bookingTotal)}
          </p>
          <p className="mt-3 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            Total yang Harus Dibayar
          </p>
          <p className="mt-0.5 text-base font-bold text-foreground">
            {formatRupiah(bookingRemaining)}
          </p>
        </div>
      </Card>

      <Suspense fallback={<BookingPanelsSkeleton />}>
        <BookingPanelsSection
          bookingId={b.id}
          eventDate={b.event_date}
          dpReceivedAt={b.dp_received_at}
          transportFee={b.transport_fee}
          transportFuelCost={b.transport_fuel_cost}
          transportTollCost={b.transport_toll_cost}
          productId={b.product_id ?? null}
          productName={b.products?.name ?? null}
          productDesignUrl={productDesignUrl}
          designSource={b.design_source ?? null}
          designReferenceUrl={b.design_reference_url ?? null}
          designResultUrl={b.design_result_url ?? null}
          productPrice={b.package_price ?? b.products?.price ?? null}
          productVendorPrice={
            b.package_vendor_price ?? b.products?.vendor_price ?? null
          }
          packageCostSource={
            b.package_cost_source ?? b.products?.cost_source ?? null
          }
          customerName={b.customer_name}
          bookingStatus={b.status}
        />
      </Suspense>
    </div>
  );
}

async function BookingPanelsSection({
  bookingId,
  eventDate,
  dpReceivedAt,
  transportFee,
  transportFuelCost,
  transportTollCost,
  productId,
  productName,
  productDesignUrl,
  designSource,
  designReferenceUrl,
  designResultUrl,
  productPrice,
  productVendorPrice,
  packageCostSource,
  customerName,
  bookingStatus,
}: {
  bookingId: string;
  eventDate: string;
  dpReceivedAt: string | null;
  transportFee: number | null;
  transportFuelCost: number | null;
  transportTollCost: number | null;
  productId: string | null;
  productName: string | null;
  productDesignUrl: string | null;
  designSource: "product" | "custom" | null;
  designReferenceUrl: string | null;
  designResultUrl: string | null;
  productPrice: number | null;
  productVendorPrice: number | null;
  packageCostSource: ProductCostSource | null;
  customerName: string;
  bookingStatus: BookingStatus;
}) {
  const supabase = await createServerSupabase();

  const [
    itemsRes,
    checklistRes,
    sameDayRes,
    catalogRes,
    staffRes,
    assignmentsRes,
    categoriesRes,
    txRes,
    finalInvoiceRes,
  ] = await Promise.all([
    supabase
      .from("booking_items")
      .select(
        "*, item_variants(color, size, cost_price, items(name, type, quantity_owned, base_unit))",
      )
      .eq("booking_id", bookingId)
      .order("id"),
    supabase
      .from("checklist_items")
      .select("*")
      .eq("booking_id", bookingId)
      .order("sort_order"),
    supabase
      .from("bookings")
      .select("id")
      .eq("event_date", eventDate)
      .eq("status", "confirmed")
      .neq("id", bookingId),
    supabase
      .from("items")
      .select(
        // `*` keeps the catalog readable before the optional item-image
        // migration is applied; image_url appears automatically afterwards.
        "*, item_variants(*)",
      )
      .order("name"),
    supabase.from("staff").select("*").eq("is_active", true).order("name"),
    supabase
      .from("booking_staff")
      .select("*, staff:staff(name)")
      .eq("booking_id", bookingId)
      .order("created_at"),
    supabase
      .from("transaction_categories")
      .select("*")
      .eq("is_active", true)
      .eq("direction", "out")
      .order("sort_order"),
    supabase
      .from("transactions")
      .select(
        "direction, amount, purchase_order_id, booking_staff_id, reverses_transaction_id",
      )
      .eq("booking_id", bookingId),
    // Expected revenue prefers the live final invoice's frozen total.
    // Its lines carry the cost snapshots the margin uses (materials,
    // vendor extras, hand-typed costs) — including lines with no
    // booking_item at all.
    supabase
      .from("invoices")
      .select("id, status, total, invoice_items(source_type, quantity, cost_snapshot)")
      .eq("booking_id", bookingId)
      .eq("invoice_type", "final")
      .in("status", ["issued", "paid"])
      .maybeSingle(),
  ]);

  // Child→parent embeds come back as objects, not arrays.
  const items = (itemsRes.data ?? []) as unknown as BookingItemRow[];
  const checklist = (checklistRes.data ?? []) as ChecklistItem[];
  const catalog = (catalogRes.data ?? []) as unknown as BookingCatalogItem[];
  const assignments = (assignmentsRes.data ?? []) as unknown as StaffAssignmentRow[];
  const txRows = txRes.data ?? [];

  // Confirmed same-date demand per variant (other bookings only), so the
  // panel can warn when rentables are over-demanded.
  const sameDayIds = (sameDayRes.data ?? []).map((r) => r.id);
  const demand: Record<string, number> = {};
  if (sameDayIds.length > 0) {
    const { data: demandRows } = await supabase
      .from("booking_items")
      .select("item_variant_id, quantity")
      .in("booking_id", sameDayIds);

    for (const row of demandRows ?? []) {
      demand[row.item_variant_id] =
        (demand[row.item_variant_id] ?? 0) + row.quantity;
    }
  }

  // Package membership: variants of the booking's product recipe that
  // are flagged is_included default to Rp 0 in the add-item form.
  const includedVariantIds = new Set<string>();
  if (productId) {
    const { data: includedRows } = await supabase
      .from("product_items")
      .select("item_variant_id")
      .eq("product_id", productId)
      .eq("is_included", true);
    for (const row of includedRows ?? []) {
      includedVariantIds.add(row.item_variant_id);
    }
  }

  // Actual helper pay, read from the ledger — never typed by hand. A
  // reversal copies `booking_staff_id`, so `in` rows net it back down.
  const paidByAssignment: Record<string, number> = {};
  let helpersActual = 0;
  for (const t of txRows) {
    if (!t.booking_staff_id) continue;
    const signed =
      t.direction === "out" ? Number(t.amount) : -Number(t.amount);
    paidByAssignment[t.booking_staff_id] =
      (paidByAssignment[t.booking_staff_id] ?? 0) + signed;
    helpersActual += signed;
  }

  // Double-booking warning: the same person, same date, another
  // non-cancelled booking. Warning only — never blocks (doc §13).
  const doubleBooked: Record<string, string[]> = {};
  const staffIds = [...new Set(assignments.map((a) => a.staff_id))];
  if (staffIds.length > 0) {
    const { data: sameDateBookings } = await supabase
      .from("bookings")
      .select("id, customer_name")
      .eq("event_date", eventDate)
      .neq("id", bookingId)
      .neq("status", "cancelled");

    const otherIds = (sameDateBookings ?? []).map((b) => b.id);
    if (otherIds.length > 0) {
      const { data: otherAssignments } = await supabase
        .from("booking_staff")
        .select("staff_id, booking_id")
        .in("booking_id", otherIds)
        .in("staff_id", staffIds)
        .neq("status", "cancelled");

      const nameByBooking = new Map(
        (sameDateBookings ?? []).map((b) => [b.id, b.customer_name]),
      );
      for (const oa of otherAssignments ?? []) {
        const name = nameByBooking.get(oa.booking_id);
        if (!name) continue;
        (doubleBooked[oa.staff_id] ??= []).push(name);
      }
    }
  }

  // ---------- Margin per event (doc §14) ----------
  // Goods-purchase payments tied to a purchase order are cashflow-only:
  // material cost already enters here through the cost snapshot.
  // Booking total mirrors the final-invoice builder: package price +
  // add-on lines (is_included = false) + transport. Included recipe
  // lines ride inside the package price, so they contribute nothing.
  const bookingTotal =
    (productPrice ?? 0) +
    items
      .filter((it) => !it.is_included)
      .reduce((s, it) => s + Number(it.unit_price) * it.quantity, 0) +
    (transportFee ?? 0);
  const expectedRevenue =
    finalInvoiceRes.data?.total != null
      ? Number(finalInvoiceRes.data.total)
      : bookingTotal;

  // Once the final invoice is live, its lines ARE the plan: they cover
  // booking items plus anything typed while drafting. Before that, fall
  // back to the frozen booking snapshot. The package's vendor price is
  // counted at booking level, so its invoice line carries no cost.
  const invoiceLines =
    (finalInvoiceRes.data?.invoice_items as
      | { source_type: string; quantity: number; cost_snapshot: number | null }[]
      | null) ?? [];
  const invoiceCosts = summarizeInvoiceCosts(invoiceLines);
  const hasFinalInvoice = finalInvoiceRes.data != null;
  // Invoices issued before cost snapshots existed carry NULL costs. Only
  // trust the invoice's material cost when it has at least one item line
  // and every one of them carries a cost; otherwise keep the booking
  // snapshot (old behaviour) instead of silently dropping known costs.
  // The length check matters: if the admin removed every item row while
  // drafting, `every` on an empty list would report "all costs known"
  // and the materials actually consumed would read as Rp 0.
  const itemInvoiceLines = invoiceLines.filter(
    (l) => l.source_type === "item",
  );
  const invoiceMaterialsKnown =
    hasFinalInvoice &&
    itemInvoiceLines.length > 0 &&
    itemInvoiceLines.every((l) => l.cost_snapshot != null);

  // Recipe material cost, computed the same way as before the source
  // split. It only reaches the margin when the snapshotted source is
  // `recipe`; a vendor product's recipe is display/checklist only.
  const recipeMaterials = invoiceMaterialsKnown
    ? invoiceCosts.materials
    : items
        .filter((it) => it.item_variants?.items?.type === "consumable")
        .reduce(
          (s, it) =>
            s +
            it.quantity *
              Number(it.unit_cost ?? it.item_variants?.cost_price ?? 0),
          0,
        );
  const marginCosts = packageMarginCosts(
    packageCostSource,
    productVendorPrice,
    recipeMaterials,
  );
  const materialsExpected = marginCosts.materials;
  // Consumable rows whose cost was never filled in (no frozen unit_cost
  // and no catalog cost_price). Their material cost reads as 0, so the
  // panel says so instead of quietly overstating the margin. Only when
  // the booking snapshot is the source: once every invoice item line has
  // a cost, the number does not come from these rows at all and the
  // warning would be false.
  const unknownMaterialRows =
    packageCostSource === "vendor" || invoiceMaterialsKnown
    ? 0
    : items.filter(
        (it) =>
          it.item_variants?.items?.type === "consumable" &&
          it.unit_cost == null &&
          it.item_variants?.cost_price == null,
      ).length;
  const vendorExpected = marginCosts.vendor + invoiceCosts.vendor;
  // The trip costs fuel + toll/parking. A cost typed on the invoice's
  // transport line wins (an admin may override it there); otherwise the
  // booking's own fuel/toll figures. The transport CHARGE (transport_fee)
  // is revenue and is already part of the expected total.
  const transportPlan =
    Number(transportFuelCost ?? 0) + Number(transportTollCost ?? 0);
  const transportLines = invoiceLines.filter(
    (l) => l.source_type === "transport",
  );
  const invoiceTransportCost = transportLines.reduce(
    (s, l) => s + Number(l.quantity ?? 0) * Number(l.cost_snapshot ?? 0),
    0,
  );
  const transportCostKnown =
    transportLines.length > 0 &&
    transportLines.every((l) => l.cost_snapshot != null);
  const transportExpected = transportCostKnown
    ? invoiceTransportCost
    : transportPlan;
  // Hand-typed (custom) lines carry a cost only when the admin filled it
  // in; transport is shown on its own row above. Subtract only when the
  // invoice transport cost was actually used, so a partial NULL never
  // silently drops a typed cost.
  const otherExpected =
    invoiceCosts.other - (transportCostKnown ? invoiceTransportCost : 0);
  const helpersExpected = assignments
    .filter((a) => a.status !== "cancelled")
    .reduce((s, a) => s + Number(a.planned_pay), 0);
  const expectedCosts =
    materialsExpected +
    vendorExpected +
    transportExpected +
    otherExpected +
    helpersExpected;

  // Reversals carry `reverses_transaction_id` and flip the direction:
  // refunding a payment is an `out` row (reduces revenue, not a cost),
  // reversing an expense is an `in` row (reduces that cost). Without
  // this, a corrected payment inflated revenue AND added a fake cost.
  const reversalsIn = txRows
    .filter((t) => t.direction === "in" && t.reverses_transaction_id)
    .reduce((s, t) => s + Number(t.amount), 0);
  const reversalsOut = txRows
    .filter((t) => t.direction === "out" && t.reverses_transaction_id)
    .reduce((s, t) => s + Number(t.amount), 0);
  // Reversed expenses net against "biaya lain" — helper/PO reversals are
  // already handled by their own rows above.
  const reversalsInOther = txRows
    .filter(
      (t) =>
        t.direction === "in" &&
        t.reverses_transaction_id &&
        !t.booking_staff_id &&
        t.purchase_order_id == null,
    )
    .reduce((s, t) => s + Number(t.amount), 0);

  const actualRevenue =
    txRows
      .filter((t) => t.direction === "in")
      .reduce((s, t) => s + Number(t.amount), 0) -
    reversalsIn -
    reversalsOut;
  const otherActual =
    txRows
      .filter(
        (t) =>
          t.direction === "out" &&
          t.purchase_order_id == null &&
          !t.booking_staff_id &&
          !t.reverses_transaction_id,
      )
      .reduce((s, t) => s + Number(t.amount), 0) - reversalsInOther;
  // Actual margin subtracts every known cost of the event: cash paid
  // out (helpers, misc ledger rows) plus the snapshot costs that have no
  // ledger row of their own — materials, vendor and transport. Invoice
  // "other" costs are a plan only: once paid they already appear in the
  // ledger, so adding `otherExpected` here counted the same expense
  // twice and made the total disagree with the Aktual column above it.
  const actualCosts =
    helpersActual +
    otherActual +
    materialsExpected +
    vendorExpected +
    transportExpected;

  // Model Desain panel is hidden for now; finish the feature later.
  // Data (design_source, design_reference_url, design_result_url) is kept.
  const showDesignPanel = false;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {showDesignPanel && (
        <div className="lg:col-span-2">
          <BookingDesignPanel
            bookingId={bookingId}
            productName={productName}
            productImageUrl={productDesignUrl}
            initialSource={designSource}
            initialReferenceUrl={designReferenceUrl}
            initialResultUrl={designResultUrl}
          />
        </div>
      )}
      <BookingItemsPanel
        bookingId={bookingId}
        items={items}
        catalog={catalog}
        demand={demand}
        includedVariantIds={includedVariantIds}
      />
      <ChecklistPanel
        bookingId={bookingId}
        items={checklist}
        bookingItems={items}
        dpReceivedAt={dpReceivedAt}
        finalInvoice={
          finalInvoiceRes.data
            ? { id: finalInvoiceRes.data.id, status: finalInvoiceRes.data.status }
            : null
        }
      />
      <BookingStaffPanel
        bookingId={bookingId}
        bookingLabel={customerName}
        bookingStatus={bookingStatus}
        staff={staffRes.data ?? []}
        assignments={assignments}
        paidByAssignment={paidByAssignment}
        doubleBooked={doubleBooked}
        categories={categoriesRes.data ?? []}
      />
      <BookingMarginPanel
        expectedRevenue={expectedRevenue}
        actualRevenue={actualRevenue}
        materialsExpected={materialsExpected}
        vendorExpected={vendorExpected}
        transportExpected={transportExpected}
        unknownMaterialRows={unknownMaterialRows}
        isVendor={packageCostSource === "vendor"}
        otherExpected={otherExpected}
        helpersExpected={helpersExpected}
        helpersActual={helpersActual}
        otherActual={otherActual}
        expectedCosts={expectedCosts}
        actualCosts={actualCosts}
        hasFinalInvoice={hasFinalInvoice}
      />
    </div>
  );
}

function BookingMarginPanel({
  expectedRevenue,
  actualRevenue,
  materialsExpected,
  vendorExpected,
  transportExpected,
  unknownMaterialRows,
  isVendor,
  otherExpected,
  helpersExpected,
  helpersActual,
  otherActual,
  expectedCosts,
  actualCosts,
  hasFinalInvoice,
}: {
  expectedRevenue: number;
  actualRevenue: number;
  materialsExpected: number;
  vendorExpected: number;
  transportExpected: number;
  unknownMaterialRows: number;
  isVendor: boolean;
  otherExpected: number;
  helpersExpected: number;
  helpersActual: number;
  otherActual: number;
  expectedCosts: number;
  actualCosts: number;
  hasFinalInvoice: boolean;
}) {
  const expectedMargin = expectedRevenue - expectedCosts;
  const actualMargin = actualRevenue - actualCosts;

  const money = (n: number) => (
    <span className={n < 0 ? "text-destructive" : undefined}>{formatRupiah(n)}</span>
  );
  // Every cost row is an outgoing expense (materials, vendor, transport,
  // helpers, other) — red so it is not mistaken for revenue.
  const costMoney = (n: number) => (
    <span className={n > 0 ? "text-red-600" : "text-muted-foreground"}>
      {formatRupiah(n)}
    </span>
  );

  return (
    <Card>
      <div className="border-b border-border px-4 py-3">
        <p className="text-sm font-semibold text-foreground">Margin Acara</p>
        <p className="text-xs text-muted-foreground">
          Rencana (nilai kontrak) vs kas yang benar-benar masuk/keluar
        </p>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="px-4 py-2 font-medium">Pos</th>
            <th className="px-4 py-2 text-right font-medium">Diperkirakan</th>
            <th className="px-4 py-2 text-right font-medium">Kas aktual</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          <tr>
            <td className="px-4 py-2 text-foreground">
              Pendapatan
              {!hasFinalInvoice && (
                <span className="block text-xs text-muted-foreground">
                  dari total booking
                </span>
              )}
            </td>
            <td className="px-4 py-2 text-right">{money(expectedRevenue)}</td>
            <td className="px-4 py-2 text-right">{money(actualRevenue)}</td>
          </tr>
          <tr>
            <td className="px-4 py-2 text-foreground">
              Bahan (consumable)
              <span className="block text-xs text-muted-foreground">estimasi biaya</span>
            </td>
            <td className="px-4 py-2 text-right">
              {costMoney(materialsExpected)}
            </td>
            <td className="px-4 py-2 text-right">
              {costMoney(materialsExpected)}
            </td>
          </tr>
          <tr>
            <td className="px-4 py-2 text-foreground">
              Vendor
              <span className="block text-xs text-muted-foreground">estimasi biaya</span>
            </td>
            <td className="px-4 py-2 text-right">
              {costMoney(vendorExpected)}
            </td>
            <td className="px-4 py-2 text-right">
              {costMoney(vendorExpected)}
            </td>
          </tr>
          <tr>
            <td className="px-4 py-2 text-foreground">
              Transport (bensin + toll)
              <span className="block text-xs text-muted-foreground">
                biaya kendaraan, bukan yang ditagih
              </span>
            </td>
            <td className="px-4 py-2 text-right">
              {costMoney(transportExpected)}
            </td>
            <td className="px-4 py-2 text-right">
              {costMoney(transportExpected)}
            </td>
          </tr>
          <tr>
            <td className="px-4 py-2 text-foreground">Helper / staff</td>
            <td className="px-4 py-2 text-right">
              {costMoney(helpersExpected)}
            </td>
            <td className="px-4 py-2 text-right">
              {costMoney(helpersActual)}
            </td>
          </tr>
          <tr>
            <td className="px-4 py-2 text-foreground">Biaya lain terkait</td>
            <td className="px-4 py-2 text-right">
              {otherExpected > 0 ? costMoney(otherExpected) : "—"}
            </td>
            <td className="px-4 py-2 text-right">
              {costMoney(otherActual)}
            </td>
          </tr>
          <tr>
            <td className="px-4 py-2 font-medium text-foreground">Total biaya</td>
            <td className="px-4 py-2 text-right font-medium">
              {costMoney(expectedCosts)}
            </td>
            <td className="px-4 py-2 text-right font-medium">
              {costMoney(actualCosts)}
            </td>
          </tr>
        </tbody>
        <tfoot>
          <tr className="border-t border-border">
            <td className="px-4 py-3 font-semibold text-foreground">Margin</td>
            <td className="px-4 py-3 text-right font-semibold">
              {money(expectedMargin)}
            </td>
            <td
              className={`px-4 py-3 text-right font-semibold ${
                actualMargin < 0
                  ? "text-destructive"
                  : "text-emerald-700 dark:text-emerald-400"
              }`}
            >
              {money(actualMargin)}
            </td>
          </tr>
        </tfoot>
      </table>
      {isVendor && (
        <p className="border-t border-blue-100 bg-blue-50 px-4 py-3 text-xs text-blue-700">
          Produk ini bersumber dari vendor: isi paket hanya untuk tampilan &amp;
          checklist, biaya bahannya tidak dihitung di margin. Biaya paket diambil
          dari harga vendor.
        </p>
      )}
      {unknownMaterialRows > 0 && (
        <p className="border-t border-amber-100 bg-amber-500/10 px-4 py-3 text-xs text-amber-700">
          {unknownMaterialRows} baris bahan belum punya harga pokok, jadi
          biayanya dihitung Rp 0. Isi harga pokok di varian item agar margin
          akurat.
        </p>
      )}
      <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
        <strong className="font-medium text-red-600">Angka merah = biaya pengeluaran</strong>{" "}
        (bahan, vendor, transport, helper, dan biaya lain), bukan pendapatan.
      </p>
      <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
        <strong className="font-medium text-foreground">Aktual = kas.</strong>{" "}
        Pendapatan aktual hanya uang yang sudah tercatat masuk di Buku Kas
        (DP, pelunasan), bukan nilai kontrak — jadi selama tagihan belum lunas,
        angka ini memang lebih kecil dari kolom rencana. Biaya aktual = helper
        dan biaya lain yang sudah dibayar, ditambah bahan, vendor &amp;
        transport pada nilai snapshot yang diketahui. Pembelian barang via PO
        hanya dihitung di arus kas, tidak di margin, karena biaya bahan sudah
        masuk lewat harga pokok — jangan catat biaya yang sama dua kali di Buku
        Kas. Gaji tetap tidak dihitung kecuali ditautkan ke booking ini.
      </p>
    </Card>
  );
}
