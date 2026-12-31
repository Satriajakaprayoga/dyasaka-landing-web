"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { buildWhatsAppLink, normalizePhoneToWa } from "@/lib/booking-helpers";
import { formatBankAccountLine } from "@/lib/invoice-bank";
import { dpBreakdown } from "@/lib/invoice-payments";

const emptySubscribe = () => () => {};
import type {
  Booking,
  CompanyBankAccount,
  Invoice,
  InvoiceItem,
  InvoiceLineSource,
  Product,
  Vendor,
} from "@/lib/types";
import { Card, formatRupiah } from "./ui";
import { PlusIcon, TrashIcon } from "./icons";
import ConfirmModal from "./ConfirmModal";
import InvoicePreview, { type PreviewLine } from "./InvoicePreview";
import type { BookingCatalogItem } from "./BookingItemsPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { MoneyInput } from "@/components/ui/money-input";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type BookingRef = Pick<Booking, "id" | "customer_name" | "phone" | "event_date">;

// Active product tagged with a vendor — feeds the picker's Vendor group.
export type VendorProductRef = Pick<
  Product,
  "id" | "name" | "price" | "vendor_price" | "vendor_id"
> & { vendors: Pick<Vendor, "name"> };

function variantTitle(
  itemName: string | undefined,
  color: string | null | undefined,
  size: string | null | undefined,
) {
  const details = [color, size].filter(Boolean).join(", ");
  return details ? `${itemName} (${details})` : (itemName ?? "Varian");
}

type EditableLine = {
  description: string;
  quantity: string;
  unit_price: string;
  // Internal cost per unit (margin only). "" = unknown; never printed.
  cost_snapshot: string;
  source_type: InvoiceLineSource;
};

function toEditableLines(items: InvoiceItem[]): EditableLine[] {
  return items.map((i) => ({
    description: i.description,
    quantity: String(i.quantity),
    unit_price: String(i.unit_price),
    cost_snapshot: i.cost_snapshot == null ? "" : String(i.cost_snapshot),
    source_type: i.source_type,
  }));
}

type Props = {
  booking: BookingRef;
  invoice: Invoice;
  initialItems: InvoiceItem[];
  bankAccounts: CompanyBankAccount[];
  catalog: BookingCatalogItem[];
  vendorProducts: VendorProductRef[];
  companyName: string | null;
  logoUrl: string | null;
  /** Ledger-derived net of this invoice: `in` − reversal `out`. */
  initialPaid: number;
  /** Ledger-derived net of the booking's invoice payments (DP etc). */
  bookingPaid: number;
};

export default function InvoiceManager({
  booking,
  invoice: initialInvoice,
  initialItems,
  bankAccounts,
  catalog,
  vendorProducts,
  companyName,
  logoUrl,
  initialPaid,
  bookingPaid,
}: Props) {
  const router = useRouter();

  const [invoice, setInvoice] = useState(initialInvoice);
  const [items, setItems] = useState(initialItems);
  // Paid/balance are calculated from the ledger — never stored on the
  // invoice — so the manager carries them as plain state. A final invoice
  // bills the whole event, so the deposit already paid on the DP invoice
  // counts against it; a DP invoice only sees its own payments.
  const [paid, setPaid] = useState(
    initialInvoice.invoice_type === "final" ? bookingPaid : initialPaid,
  );

  const [lines, setLines] = useState<EditableLine[]>(() =>
    toEditableLines(initialItems),
  );
  const [dueDate, setDueDate] = useState(initialInvoice.due_date ?? "");
  const [notes, setNotes] = useState(initialInvoice.notes ?? "");
  // Several bank accounts can be shown on one invoice. A saved draft
  // stores the printed lines in bank_account_snapshot, so recover the
  // selection by matching lines; older drafts fall back to the single
  // legacy reference, and fresh drafts start with every active account.
  const [bankIds, setBankIds] = useState<string[]>(() => {
    const snapshot = initialInvoice.bank_account_snapshot;
    if (snapshot) {
      const lines = new Set(
        snapshot
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
      );
      const matched = bankAccounts
        .filter((account) => lines.has(formatBankAccountLine(account).trim()))
        .map((account) => account.id);
      if (matched.length > 0) return matched;
    }
    if (initialInvoice.bank_account_id) return [initialInvoice.bank_account_id];
    return bankAccounts
      .filter((account) => account.is_active)
      .map((account) => account.id);
  });

  const balance = Math.max(Number(invoice.total) - paid, 0);

  const [paymentAmount, setPaymentAmount] = useState(() =>
    initialInvoice.status === "issued" && balance > 0 ? String(balance) : "",
  );
  const [paymentDate, setPaymentDate] = useState(
    () => new Date().toISOString().slice(0, 10),
  );

  // Client-only value without setState-in-effect: the server snapshot is
  // empty, the client snapshot is the real origin.
  const origin = useSyncExternalStore(
    emptySubscribe,
    () => window.location.origin,
    () => "",
  );
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmVoid, setConfirmVoid] = useState(false);
  const [confirmIssue, setConfirmIssue] = useState(false);
  // DP invoice: the deposit billed now (total) and its row label. The
  // lines themselves are the event cost breakdown (subtotal).
  const [dpAmount, setDpAmount] = useState(
    initialInvoice.invoice_type === "dp" ? String(initialInvoice.total) : "",
  );
  const [dpLabel, setDpLabel] = useState(initialInvoice.dp_label ?? "");

  const isDraft = invoice.status === "draft";
  const isIssued = invoice.status === "issued";
  const isPaid = invoice.status === "paid";
  const isVoid = invoice.status === "void";
  const isDpInvoice = invoice.invoice_type === "dp";
  const issuedBreakdown = dpBreakdown(invoice);

  const publicLink = `${origin}/invoice/${invoice.access_token}`;

  const parsedLines = useMemo(
    () =>
      lines.map((l) => ({
        description: l.description.trim(),
        quantity: Number(l.quantity),
        unit_price: Number(l.unit_price),
        cost_snapshot:
          l.cost_snapshot.trim() === "" ? null : Number(l.cost_snapshot),
        source_type: l.source_type,
      })),
    [lines],
  );

  const draftPreviewLines: PreviewLine[] = parsedLines.map((line) => ({
    description: line.description,
    quantity: line.quantity || 0,
    unit_price: line.unit_price || 0,
    line_total: (line.quantity || 0) * (line.unit_price || 0),
  }));

  const draftTotal = draftPreviewLines.reduce((s, l) => s + l.line_total, 0);
  const dpAmountNumber = Number(dpAmount) || 0;
  const dpInvalid =
    isDpInvoice &&
    (!(dpAmountNumber > 0) || (draftTotal > 0 && dpAmountNumber > draftTotal));

  const selectedBanks = bankAccounts.filter((account) =>
    bankIds.includes(account.id),
  );

  const hasLineIssues = parsedLines.some(
    (l) =>
      !l.description ||
      l.description.length > 200 ||
      !Number.isInteger(l.quantity) ||
      l.quantity <= 0 ||
      !Number.isFinite(l.unit_price) ||
      l.unit_price < 0 ||
      (l.cost_snapshot != null &&
        (!Number.isFinite(l.cost_snapshot) || l.cost_snapshot < 0)),
  );

  const subtotal = items.reduce((s, i) => s + Number(i.line_total), 0);

  function updateLine(index: number, key: keyof EditableLine, value: string) {
    setLines((prev) =>
      prev.map((l, i) => (i === index ? { ...l, [key]: value } : l)),
    );
  }

  function addLine() {
    setLines((prev) => [
      ...prev,
      {
        description: "",
        quantity: "1",
        unit_price: "0",
        cost_snapshot: "",
        source_type: "custom" as const,
      },
    ]);
  }

  function removeLine(index: number) {
    setLines((prev) => prev.filter((_, i) => i !== index));
  }

  // ---------- Catalog picker (same grouping as BookingItemsPanel) ----------

  const [pickerId, setPickerId] = useState("");

  const variantById = useMemo(
    () =>
      new Map(
        catalog.flatMap((item) =>
          item.item_variants.map((v) => [v.id, { item, variant: v }]),
        ),
      ),
    [catalog],
  );

  const pickerGroups = useMemo(() => {
    const groups = new Map<string, { id: string; label: string }[]>();
    for (const item of catalog) {
      for (const v of item.item_variants) {
        const list = groups.get(item.item_category) ?? [];
        list.push({
          id: v.id,
          label: `${variantTitle(item.name, v.color, v.size)} — ${formatRupiah(v.current_price)}`,
        });
        groups.set(item.item_category, list);
      }
    }
    return [...groups.entries()];
  }, [catalog]);

  const vendorProductById = useMemo(
    () => new Map(vendorProducts.map((p) => [p.id, p])),
    [vendorProducts],
  );

  const pickerVendorGroups = useMemo(() => {
    const groups = new Map<string, { id: string; label: string }[]>();
    for (const p of vendorProducts) {
      const vendorName = p.vendors?.name ?? "Vendor";
      const list = groups.get(vendorName) ?? [];
      list.push({
        id: p.id,
        label: `${p.name} — ${formatRupiah(Number(p.price))}`,
      });
      groups.set(vendorName, list);
    }
    return [...groups.entries()];
  }, [vendorProducts]);

  function addFromPicker(id: string) {
    setPickerId("");
    // Vendor products come in at their selling price — admin adjusts.
    const vendorProduct = vendorProductById.get(id);
    if (vendorProduct) {
      setLines((prev) => [
        ...prev,
        {
          description: vendorProduct.name,
          quantity: "1",
          unit_price: String(vendorProduct.price),
          cost_snapshot: String(vendorProduct.vendor_price ?? 0),
          source_type: "vendor" as const,
        },
      ]);
      return;
    }
    const found = variantById.get(id);
    if (!found) return;
    setLines((prev) => [
      ...prev,
      {
        description: variantTitle(
          found.item.name,
          found.variant.color,
          found.variant.size,
        ),
        quantity: "1",
        unit_price: String(found.variant.current_price),
        // Unknown consumable cost stays blank (NULL), never 0 — a zero
        // would freeze "free material" into the invoice and hide the
        // missing cost from the margin panel.
        cost_snapshot:
          found.item.type === "consumable"
            ? found.variant.cost_price == null
              ? ""
              : String(found.variant.cost_price)
            : "0",
        source_type: "item" as const,
      },
    ]);
  }

  async function patchAction(
    action: string,
    payload: Record<string, unknown>,
  ): Promise<{
    invoice?: Invoice;
    items?: InvoiceItem[];
    paid?: number;
    balance_due?: number;
  } | null> {
    setBusy(true);
    setError(null);

    try {
      const res = await fetch("/api/admin/invoices", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: invoice.id, action, ...payload }),
      });

      if (!res.ok) {
        const body = await res.json();
        setError(body.error ?? "Gagal menyimpan");
        return null;
      }

      const body = await res.json();
      if (body.invoice) setInvoice(body.invoice);
      if (typeof body.paid === "number") setPaid(body.paid);
      if (body.items) {
        setItems(body.items);
        setLines(toEditableLines(body.items));
      }
      router.refresh();
      return body;
    } catch {
      setError("Gagal terhubung ke server. Coba lagi.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  function linesPayload() {
    return {
      lines: parsedLines,
      due_date: dueDate || null,
      notes: notes || null,
      bank_account_ids: bankIds,
      ...(isDpInvoice
        ? {
            dp_amount: dpAmountNumber,
            dp_label: dpLabel.trim() || null,
          }
        : {}),
    };
  }

  async function saveLines() {
    await patchAction("save-lines", linesPayload());
  }

  async function issue() {
    setConfirmIssue(false);
    // Persist the current edits first — issuing locks what's stored,
    // not what's still sitting in the form.
    const saved = await patchAction("save-lines", linesPayload());
    if (saved) await patchAction("issue", {});
  }

  async function recordPayment() {
    const body = await patchAction("record-payment", {
      amount: Number(paymentAmount),
      transaction_date: paymentDate,
    });
    if (body?.invoice) setPaymentAmount("");
  }

  async function voidInvoice() {
    setConfirmVoid(false);
    await patchAction("void", {});
  }

  async function deleteDraft() {
    setConfirmDelete(false);
    setBusy(true);
    setError(null);

    try {
      const res = await fetch(`/api/admin/invoices?id=${invoice.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const body = await res.json();
        setError(body.error ?? "Gagal menghapus draft");
        return;
      }
      router.push(`/admin/bookings/${booking.id}`);
    } catch {
      setError("Gagal terhubung ke server. Coba lagi.");
      setBusy(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(publicLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Gagal menyalin tautan");
    }
  }

  // Final draft: show what the customer already paid across the booking
  // (deposit included) and what remains after this invoice.
  const remainingAfterThis =
    invoice.invoice_type === "final"
      ? Math.max(Number(invoice.total) - bookingPaid, 0)
      : null;
  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(340px,0.75fr)]">
        <div className="min-w-0 space-y-6">
          {isDraft && (
            <Card className="space-y-5 p-5">
              <div>
                <h2 className="text-base font-semibold tracking-tight text-foreground">
                  Baris Invoice
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Harga pokok hanya untuk margin dan tidak pernah tampil di
                  invoice pelanggan.
                </p>
              </div>

              <div className="space-y-3">
                <div className="hidden grid-cols-[minmax(0,1fr)_4.5rem_8rem_7rem_7rem_2rem] gap-2 px-1 text-xs text-muted-foreground sm:grid">
                  <span>Deskripsi</span>
                  <span>Jml</span>
                  <span>Harga jual</span>
                  <span>Harga pokok</span>
                  <span className="text-right">Subtotal</span>
                  <span />
                </div>

                {lines.map((line, i) => (
                  <div
                    key={i}
                    className="space-y-2 rounded-lg border border-border p-3 sm:grid sm:grid-cols-[minmax(0,1fr)_4.5rem_8rem_7rem_7rem_2rem] sm:items-center sm:space-y-0 sm:rounded-none sm:border-0 sm:p-0"
                  >
                    <Field className="gap-1 sm:contents">
                      <FieldLabel
                        htmlFor={`line-description-${i}`}
                        className="text-xs text-muted-foreground sm:hidden"
                      >
                        Deskripsi
                      </FieldLabel>
                      <Input
                        id={`line-description-${i}`}
                        type="text"
                        placeholder="Deskripsi"
                        value={line.description}
                        onChange={(e) =>
                          updateLine(i, "description", e.target.value)
                        }
                        className="min-w-0"
                      />
                    </Field>
                    <Field className="gap-1 sm:contents">
                      <FieldLabel
                        htmlFor={`line-quantity-${i}`}
                        className="text-xs text-muted-foreground sm:hidden"
                      >
                        Jumlah
                      </FieldLabel>
                      <Input
                        id={`line-quantity-${i}`}
                        type="number"
                        min={1}
                        step={1}
                        value={line.quantity}
                        onChange={(e) =>
                          updateLine(i, "quantity", e.target.value)
                        }
                      />
                    </Field>
                    <Field className="gap-1 sm:contents">
                      <FieldLabel
                        htmlFor={`line-price-${i}`}
                        className="text-xs text-muted-foreground sm:hidden"
                      >
                        Harga jual
                      </FieldLabel>
                      <MoneyInput
                        id={`line-price-${i}`}
                        min={0}
                        allowDecimal
                        value={line.unit_price}
                        onValueChange={(value) =>
                          updateLine(i, "unit_price", value)
                        }
                      />
                    </Field>
                    <Field className="gap-1 sm:contents">
                      <FieldLabel
                        htmlFor={`line-cost-${i}`}
                        className="text-xs text-muted-foreground sm:hidden"
                      >
                        Harga pokok (internal)
                      </FieldLabel>
                      <MoneyInput
                        id={`line-cost-${i}`}
                        min={0}
                        allowDecimal
                        title="Biaya internal per unit — hanya untuk margin, tidak tercetak di invoice"
                        placeholder="Internal"
                        value={line.cost_snapshot}
                        onValueChange={(value) =>
                          updateLine(i, "cost_snapshot", value)
                        }
                      />
                    </Field>
                    <div className="flex items-center justify-between gap-2 sm:contents">
                      <span className="text-xs text-muted-foreground sm:hidden">
                        Subtotal
                      </span>
                      <span className="text-right text-sm tabular-nums text-muted-foreground sm:text-foreground">
                        {formatRupiah(
                          (Number(line.quantity) || 0) *
                            (Number(line.unit_price) || 0),
                        )}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Hapus baris ${i + 1}`}
                        onClick={() => removeLine(i)}
                        disabled={busy}
                        className="justify-self-end text-destructive hover:text-destructive"
                      >
                        <TrashIcon className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
                {lines.length === 0 && (
                  <p className="py-4 text-center text-sm text-muted-foreground">
                    Belum ada baris — tambahkan minimal satu baris.
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={addLine}
                  disabled={busy}
                >
                  <PlusIcon className="h-4 w-4" />
                  Tambah Baris
                </Button>
                <Select
                  value={pickerId}
                  onValueChange={addFromPicker}
                  disabled={busy}
                >
                  <SelectTrigger
                    className="w-full sm:w-72"
                    aria-label="Tambah dari katalog"
                  >
                    <SelectValue placeholder="Tambah dari Katalog…" />
                  </SelectTrigger>
                  <SelectContent>
                    {pickerGroups.map(([category, variants]) => (
                      <SelectGroup key={category}>
                        <SelectLabel>{category}</SelectLabel>
                        {variants.map((variant) => (
                          <SelectItem key={variant.id} value={variant.id}>
                            {variant.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    ))}
                    {pickerVendorGroups.map(([vendorName, products]) => (
                      <SelectGroup key={vendorName}>
                        <SelectLabel>{vendorName}</SelectLabel>
                        {products.map((product) => (
                          <SelectItem key={product.id} value={product.id}>
                            {product.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {isDpInvoice && (
                <FieldGroup className="grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="dp_amount">Nominal DP (Rp)</FieldLabel>
                    <MoneyInput
                      id="dp_amount"
                      min={1}
                      value={dpAmount}
                      onValueChange={setDpAmount}
                      placeholder="mis. 500.000"
                    />
                    <p className="text-xs text-muted-foreground">
                      Yang ditagih sekarang. Total biaya acara{" "}
                      {formatRupiah(draftTotal)}; sisa setelah DP{" "}
                      {formatRupiah(Math.max(draftTotal - dpAmountNumber, 0))}.
                      {draftTotal > 0 && dpAmountNumber > draftTotal && (
                        <span className="block text-destructive">
                          Nominal DP tidak boleh melebihi total biaya acara.
                        </span>
                      )}
                    </p>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="dp_label">Keterangan DP</FieldLabel>
                    <Input
                      id="dp_label"
                      type="text"
                      maxLength={200}
                      value={dpLabel}
                      onChange={(e) => setDpLabel(e.target.value)}
                      placeholder="Deposit (DP)"
                    />
                    <p className="text-xs text-muted-foreground">
                      Tampil sebagai nama baris uang muka. Kosongkan untuk
                      &ldquo;Deposit (DP)&rdquo;.
                    </p>
                  </Field>
                </FieldGroup>
              )}

              <FieldGroup className="grid gap-4 border-t border-border pt-5 sm:grid-cols-3">
                <Field>
                  <FieldLabel htmlFor="due_date">Jatuh Tempo</FieldLabel>
                  <Input
                    id="due_date"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel>Rekening Bank</FieldLabel>
                  <div className="max-h-44 space-y-2 overflow-y-auto rounded-lg border border-input p-2.5">
                    {bankAccounts.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Belum ada rekening aktif.
                      </p>
                    ) : (
                      bankAccounts.map((account) => {
                        const id = `invoice-bank-${account.id}`;
                        return (
                          <label
                            key={account.id}
                            htmlFor={id}
                            className="flex cursor-pointer items-start gap-2 text-sm text-foreground"
                          >
                            <Checkbox
                              id={id}
                              checked={bankIds.includes(account.id)}
                              onCheckedChange={(checked) =>
                                setBankIds((prev) =>
                                  checked === true
                                    ? prev.includes(account.id)
                                      ? prev
                                      : [...prev, account.id]
                                    : prev.filter((x) => x !== account.id),
                                )
                              }
                              className="mt-0.5"
                            />
                            <span>
                              {account.bank_name} a/n {account.account_holder} •{" "}
                              {account.account_number}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Bisa pilih lebih dari satu rekening. Semua rekening aktif
                    terpilih secara default.
                  </p>
                </Field>
                <Field>
                  <FieldLabel htmlFor="notes">Catatan</FieldLabel>
                  <Textarea
                    id="notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </Field>
              </FieldGroup>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
                <div className="text-sm text-muted-foreground">
                  {isDpInvoice ? (
                    <>
                      Total Biaya Acara:{" "}
                      <span className="text-base font-semibold text-foreground">
                        {formatRupiah(draftTotal)}
                      </span>
                      <span className="mt-0.5 block text-xs">
                        {dpLabel.trim() || "Deposit (DP)"}:{" "}
                        <span className="font-semibold text-foreground">
                          {formatRupiah(dpAmountNumber)}
                        </span>
                      </span>
                    </>
                  ) : (
                    <>
                      Total:{" "}
                      <span className="text-base font-semibold text-foreground">
                        {formatRupiah(subtotal)}
                      </span>
                    </>
                  )}
                  {remainingAfterThis != null && (
                    <span className="mt-0.5 block text-xs">
                      Sudah diterima dari pelanggan (termasuk DP):{" "}
                      {formatRupiah(bookingPaid)} · Sisa setelah invoice ini{" "}
                      <span className="font-semibold text-foreground">
                        {formatRupiah(remainingAfterThis)}
                      </span>
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setConfirmDelete(true)}
                    disabled={busy}
                    className="text-destructive hover:text-destructive"
                  >
                    Hapus Draft
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={saveLines}
                    disabled={busy || hasLineIssues || dpInvalid}
                  >
                    {busy ? "…" : "Simpan Draft"}
                  </Button>
                  <Button
                    type="button"
                    onClick={() => setConfirmIssue(true)}
                    disabled={
                      busy ||
                      hasLineIssues ||
                      dpInvalid ||
                      lines.length === 0 ||
                      bankIds.length === 0
                    }
                    title={
                      lines.length === 0
                        ? "Tambahkan minimal satu baris"
                        : bankIds.length === 0
                          ? "Pilih rekening bank"
                          : undefined
                    }
                  >
                    Terbitkan
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {!isDraft && (
            <>
              <Card className="overflow-hidden">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="h-10 px-3 text-xs uppercase tracking-wide text-muted-foreground sm:px-4">
                        Deskripsi
                      </TableHead>
                      <TableHead className="h-10 px-3 text-right text-xs uppercase tracking-wide text-muted-foreground sm:px-4">
                        Qty
                      </TableHead>
                      <TableHead className="hidden h-10 px-3 text-right text-xs uppercase tracking-wide text-muted-foreground sm:table-cell sm:px-4">
                        Harga
                      </TableHead>
                      <TableHead className="h-10 px-3 text-right text-xs uppercase tracking-wide text-muted-foreground sm:px-4">
                        Jumlah
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="px-3 py-2.5 whitespace-normal text-foreground sm:px-4">
                          {item.description}
                        </TableCell>
                        <TableCell className="px-3 py-2.5 text-right tabular-nums text-muted-foreground sm:px-4">
                          {item.quantity}
                        </TableCell>
                        <TableCell className="hidden px-3 py-2.5 text-right tabular-nums text-muted-foreground sm:table-cell sm:px-4">
                          {formatRupiah(Number(item.unit_price))}
                        </TableCell>
                        <TableCell className="px-3 py-2.5 text-right tabular-nums text-foreground sm:px-4">
                          {formatRupiah(Number(item.line_total))}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <div className="space-y-1.5 border-t border-border bg-muted/40 px-4 py-3 text-sm">
                  {issuedBreakdown ? (
                    <>
                      <div className="flex justify-between text-muted-foreground">
                        <span>Total Biaya Acara</span>
                        <span className="tabular-nums">
                          {formatRupiah(issuedBreakdown.eventTotal)}
                        </span>
                      </div>
                      <div className="flex justify-between text-muted-foreground">
                        <span>{issuedBreakdown.label}</span>
                        <span className="tabular-nums">
                          {formatRupiah(issuedBreakdown.deposit)}
                        </span>
                      </div>
                      {issuedBreakdown.remainingAfterDp > 0 && (
                        <div className="flex justify-between text-muted-foreground">
                          <span>Sisa setelah DP</span>
                          <span className="tabular-nums">
                            {formatRupiah(issuedBreakdown.remainingAfterDp)}
                          </span>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="flex justify-between text-muted-foreground">
                        <span>Subtotal</span>
                        <span className="tabular-nums">
                          {formatRupiah(Number(invoice.subtotal))}
                        </span>
                      </div>
                      <div className="flex justify-between font-medium text-foreground">
                        <span>Total</span>
                        <span className="tabular-nums">
                          {formatRupiah(Number(invoice.total))}
                        </span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between text-muted-foreground">
                    <span>
                      Dibayar
                      {invoice.invoice_type === "final" && (
                        <span className="block text-xs">
                          termasuk DP yang sudah masuk
                        </span>
                      )}
                    </span>
                    <span className="tabular-nums">{formatRupiah(paid)}</span>
                  </div>
                  <div className="flex justify-between text-base font-semibold text-foreground">
                    <span>Sisa Tagihan</span>
                    <span className="tabular-nums">
                      {formatRupiah(balance)}
                    </span>
                  </div>
                </div>
                {isIssued && (
                  <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
                    Invoice terbit bersifat permanen — baris dan total tidak
                    bisa diedit. Koreksi: batalkan (void), lalu terbitkan ulang
                    dari halaman booking.
                  </p>
                )}
              </Card>

              {(isIssued || isPaid) && (
                <Card className="space-y-5 p-5">
                  <h2 className="text-base font-semibold tracking-tight text-foreground">
                    Pembayaran &amp; Pengiriman
                  </h2>

                  {balance > 0 ? (
                    <FieldGroup className="grid gap-4 sm:grid-cols-[12rem_10rem_auto] sm:items-end">
                      <Field>
                        <div className="flex items-end justify-between gap-2">
                          <FieldLabel htmlFor="payment">
                            Nominal Pembayaran
                          </FieldLabel>
                          <button
                            type="button"
                            onClick={() => setPaymentAmount(String(balance))}
                            className="text-xs font-medium text-foreground underline underline-offset-2 hover:no-underline"
                          >
                            Bayar lunas
                          </button>
                        </div>
                        <MoneyInput
                          id="payment"
                          min={0.01}
                          max={balance}
                          allowDecimal
                          value={paymentAmount}
                          onValueChange={setPaymentAmount}
                        />
                      </Field>
                      <Field>
                        <FieldLabel htmlFor="payment_date">Tanggal</FieldLabel>
                        <Input
                          id="payment_date"
                          type="date"
                          value={paymentDate}
                          onChange={(e) => setPaymentDate(e.target.value)}
                        />
                      </Field>
                      <Button
                        type="button"
                        onClick={recordPayment}
                        disabled={
                          busy ||
                          !(Number(paymentAmount) > 0) ||
                          Number(paymentAmount) > balance
                        }
                      >
                        Catat Pembayaran
                      </Button>
                    </FieldGroup>
                  ) : (
                    <p className="text-sm text-success">
                      Invoice sudah lunas.
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Pembayaran tercatat sebagai transaksi masuk di Buku Kas —
                    dibayar dan sisa dihitung dari sana.
                  </p>

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Input
                      type="text"
                      readOnly
                      value={publicLink}
                      onFocus={(e) => e.target.select()}
                      aria-label="Tautan invoice publik"
                      className="flex-1 bg-muted/50"
                    />
                    <Button type="button" variant="outline" onClick={copyLink}>
                      {copied ? "Tersalin" : "Copy"}
                    </Button>
                    <Button asChild>
                      <a
                        href={buildWhatsAppLink(
                          normalizePhoneToWa(booking.phone),
                          `Halo ${booking.customer_name}, berikut invoice acara Anda: ${publicLink}`,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Kirim via WhatsApp
                      </a>
                    </Button>
                  </div>

                  <div>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setConfirmVoid(true)}
                      disabled={busy || paid > 0}
                      title={
                        paid > 0
                          ? "Balikkan pembayaran di Buku Kas terlebih dahulu — invoice yang sudah menerima uang tidak bisa dibatalkan"
                          : undefined
                      }
                      className="text-destructive hover:text-destructive"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                      Batalkan Invoice
                    </Button>
                    {paid > 0 && (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Invoice sudah menerima pembayaran. Balikkan
                        pembayarannya di Buku Kas dulu bila perlu dibatalkan.
                      </p>
                    )}
                  </div>
                </Card>
              )}

              {isVoid && (
                <Card className="p-5">
                  <p className="text-sm text-muted-foreground">
                    Invoice ini dibatalkan. Tautan lama pelanggan menampilkan
                    pemberitahuan pengganti. Terbitkan invoice pengganti dari
                    halaman booking — pembayaran yang salah bisa dibalikkan di
                    Buku Kas.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      router.push(`/admin/bookings/${booking.id}`)
                    }
                    className="mt-3"
                  >
                    Ke Halaman Booking
                  </Button>
                </Card>
              )}
            </>
          )}
        </div>

        <div className="min-w-0 xl:sticky xl:top-20 xl:self-start">
          <InvoicePreview
            invoice={invoice}
            booking={booking}
            items={items}
            draftLines={isDraft ? draftPreviewLines : undefined}
            dueDate={dueDate || null}
            bankAccounts={selectedBanks}
            notes={notes || null}
            paid={paid}
            companyName={companyName}
            logoUrl={logoUrl}
            dpAmount={isDpInvoice ? dpAmountNumber : null}
            dpLabel={dpLabel.trim() || null}
          />
        </div>
      </div>

      <ConfirmModal
        open={confirmDelete}
        title="Hapus draft invoice ini?"
        description="Draft yang dihapus tidak bisa dikembalikan. Booking tetap aman."
        busy={busy}
        onConfirm={deleteDraft}
        onClose={() => setConfirmDelete(false)}
      />

      <ConfirmModal
        open={confirmVoid}
        title="Batalkan invoice ini?"
        description="Tautan pelanggan hanya menampilkan pemberitahuan pengganti. Nomor tidak dipakai ulang."
        confirmLabel="Batalkan Invoice"
        busy={busy}
        onConfirm={voidInvoice}
        onClose={() => setConfirmVoid(false)}
      >
        <p className="text-muted-foreground">
          Invoice pengganti diterbitkan dari halaman booking setelah ini. Nomor
          invoice tidak dipakai ulang.
        </p>
      </ConfirmModal>

      <AlertDialog open={confirmIssue} onOpenChange={setConfirmIssue}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Terbitkan invoice?</AlertDialogTitle>
            <AlertDialogDescription>
              Nomor akan ditetapkan dan SEMUA baris serta total menjadi permanen
              (tidak bisa diedit). Untuk koreksi setelah terbit, invoice harus
              dibatalkan dan diterbitkan ulang.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Batal</AlertDialogCancel>
            <AlertDialogAction onClick={issue}>Terbitkan</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
