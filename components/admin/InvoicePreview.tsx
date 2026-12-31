import type {
  Booking,
  CompanyBankAccount,
  Invoice,
  InvoiceItem,
} from "@/lib/types";
import { formatBankAccountsSnapshot } from "@/lib/invoice-bank";
import { dpBreakdown } from "@/lib/invoice-payments";
import { Card, InvoiceStatusBadge, formatDate, formatRupiah } from "./ui";
import { Badge } from "@/components/ui/badge";

type BookingRef = Pick<
  Booking,
  "id" | "customer_name" | "phone" | "event_date"
>;

export type PreviewLine = {
  description: string;
  quantity: number;
  unit_price: number;
  line_total: number;
};

export type InvoicePreviewProps = {
  invoice: Invoice;
  booking: BookingRef;
  items: InvoiceItem[];
  draftLines?: PreviewLine[];
  dueDate: string | null;
  bankAccounts: CompanyBankAccount[];
  notes: string | null;
  paid: number;
  companyName: string | null;
  logoUrl: string | null;
  /** Draft DP invoice: live deposit amount + label from the editor. */
  dpAmount?: number | null;
  dpLabel?: string | null;
};

export default function InvoicePreview({
  invoice,
  booking,
  items,
  draftLines,
  dueDate,
  bankAccounts,
  notes,
  paid,
  companyName,
  logoUrl,
  dpAmount,
  dpLabel,
}: InvoicePreviewProps) {
  const isDraft = draftLines !== undefined;

  const rows: PreviewLine[] =
    draftLines ??
    items.map((item) => ({
      description: item.description,
      quantity: Number(item.quantity),
      unit_price: Number(item.unit_price),
      line_total: Number(item.line_total),
    }));

  const subtotal = isDraft
    ? rows.reduce((sum, line) => sum + line.line_total, 0)
    : Number(invoice.subtotal);
  // A DP invoice shows the event breakdown (subtotal) but bills only the
  // deposit (total). In a draft those two come live from the editor.
  const isDp = invoice.invoice_type === "dp";
  const total = isDraft
    ? isDp && dpAmount != null
      ? dpAmount
      : subtotal
    : Number(invoice.total);
  const breakdown = dpBreakdown({
    invoice_type: invoice.invoice_type,
    subtotal,
    total,
    dp_label: isDraft ? dpLabel : invoice.dp_label,
  });
  const balance = Math.max(total - paid, 0);
  const customerName =
    invoice.customer_name_snapshot ?? booking.customer_name;
  const phone = invoice.phone_snapshot ?? booking.phone;
  const eventDate =
    invoice.event_date_snapshot ?? booking.event_date;
  const address = invoice.event_address_snapshot;
  // Bank details follow the active accounts in company settings for
  // both drafts and issued invoices — they are not stored on the invoice.
  const bankText =
    bankAccounts.length > 0 ? formatBankAccountsSnapshot(bankAccounts) : null;

  return (
    <Card className="p-6 shadow-sm">
      {isDraft && (
        <div className="mb-4 flex items-center gap-2">
          <Badge variant="secondary">Draf</Badge>
          <span className="text-xs text-muted-foreground">
            Pratinjau admin — belum diterbitkan
          </span>
        </div>
      )}

      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          {logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoUrl}
              alt={companyName ?? "Logo"}
              className="h-11 w-11 shrink-0 rounded-lg border border-border object-contain"
            />
          )}
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-foreground">
              {invoice.company_name_snapshot ?? companyName ?? "—"}
            </p>
            <p className="text-xs text-muted-foreground">
              {invoice.invoice_type === "dp"
                ? "Invoice DP"
                : "Invoice Final"}
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-sm font-medium text-foreground">
            {invoice.invoice_number ?? "—"}
          </p>
          {!isDraft && (
            <div className="mt-1 flex justify-end">
              <InvoiceStatusBadge status={invoice.status} />
            </div>
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Ditagihkan kepada
          </p>
          <p className="mt-1 font-medium text-foreground">{customerName}</p>
          <p className="text-muted-foreground">{phone}</p>
          {address && (
            <p className="mt-1 whitespace-pre-line text-muted-foreground">
              {address}
            </p>
          )}
        </div>
        <div className="text-left sm:text-right">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Tanggal acara
          </p>
          <p className="mt-1 font-medium text-foreground">
            {formatDate(eventDate)}
          </p>
          <div className="mt-2 space-y-0.5 text-xs text-muted-foreground">
            {invoice.issue_date && (
              <p>Terbit {formatDate(invoice.issue_date)}</p>
            )}
            {dueDate && <p>Jatuh tempo {formatDate(dueDate)}</p>}
          </div>
        </div>
      </div>

      <div className="mt-6 border-t border-border pt-4">
        {rows.length > 0 ? (
          <div className="divide-y divide-border">
            {rows.map((line, index) => (
              <div
                key={index}
                className="flex items-start justify-between gap-4 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-sm text-foreground">
                    {line.description || "—"}
                  </p>
                  <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                    {line.quantity} × {formatRupiah(line.unit_price)}
                  </p>
                </div>
                <p className="shrink-0 text-sm tabular-nums text-foreground">
                  {formatRupiah(line.line_total)}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="py-4 text-center text-sm text-muted-foreground">
            Belum ada baris invoice.
          </p>
        )}
      </div>

      <div className="mt-4 ml-auto w-full max-w-xs space-y-1.5 border-t border-border pt-4 text-sm">
        {breakdown ? (
          <>
            <div className="flex justify-between text-muted-foreground">
              <span>Total Biaya Acara</span>
              <span className="tabular-nums">
                {formatRupiah(breakdown.eventTotal)}
              </span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>{breakdown.label}</span>
              <span className="tabular-nums">
                {formatRupiah(breakdown.deposit)}
              </span>
            </div>
            {breakdown.remainingAfterDp > 0 && (
              <div className="flex justify-between text-muted-foreground">
                <span>Sisa setelah DP</span>
                <span className="tabular-nums">
                  {formatRupiah(breakdown.remainingAfterDp)}
                </span>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="flex justify-between text-muted-foreground">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatRupiah(subtotal)}</span>
            </div>
            <div className="flex justify-between font-medium text-foreground">
              <span>Total</span>
              <span className="tabular-nums">{formatRupiah(total)}</span>
            </div>
          </>
        )}
        <div className="flex justify-between text-muted-foreground">
          <span>Dibayar</span>
          <span className="tabular-nums">{formatRupiah(paid)}</span>
        </div>
        <div className="flex justify-between text-base font-semibold text-foreground">
          <span>Sisa Tagihan</span>
          <span className="tabular-nums">{formatRupiah(balance)}</span>
        </div>
      </div>

      {(bankText || notes) && (
        <div className="mt-6 space-y-2 border-t border-border pt-4 text-xs">
          {bankText && (
            <p className="text-muted-foreground">
              <span className="font-medium text-foreground">Pembayaran ke:</span>{" "}
              <span className="whitespace-pre-line">{bankText}</span>
            </p>
          )}
          {notes && (
            <p className="whitespace-pre-line text-muted-foreground">
              <span className="font-medium text-foreground">Catatan:</span>{" "}
              {notes}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
