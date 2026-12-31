import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase-server';
import { apiErrorMessage } from '@/lib/api-error';
import { revalidateInvoices } from '@/lib/revalidate-public';
import { todayKey } from '@/lib/date';
import {
  balanceDue as computeBalance,
  canVoidInvoice,
  effectivePaid,
  netPaid,
  statusFromPayments,
} from '@/lib/invoice-payments';
import {
  formatBankAccountLine,
  formatBankAccountsSnapshot,
} from '@/lib/invoice-bank';
import type { InvoiceLineSource, InvoiceStatus, InvoiceType } from '@/lib/types';

/**
 * Admin-only invoice state machine (§9). Several invoices per booking:
 * `dp` (deposit) and `final`, at most one non-void of each type
 * (partial unique index invoices_booking_type_live).
 *
 * Issued invoices are FROZEN — lines, totals and snapshots. The only
 * correction is void + reissue. Paid amount and balance due are NOT
 * stored: they are calculated from ledger `in` rows carrying
 * invoice_id, exactly like stock_quantity from stock_movements.
 *
 * POST   { booking_id, invoice_type, amount? } → create draft
 *          (final = prefilled from booking lines; dp = one typed line)
 * PATCH  { id, action, … }                     → action dispatch:
 *          save-lines (draft only) | issue | record-payment | void
 * DELETE ?id=                                  → delete draft
 */

function pad(n: number, len: number) {
  return String(n).padStart(len, '0');
}

/** "Name (Color, Size)" — mirrors the checklist label format. */
function describeVariant(v: {
  color: string | null;
  size: string | null;
  items: { name: string } | null;
} | null): string {
  if (!v) return 'Item';
  const detail =
    v.color || v.size ? ` (${[v.color, v.size].filter(Boolean).join(', ')})` : '';
  return `${v.items?.name ?? 'Item'}${detail}`;
}

type LineInput = {
  description?: unknown;
  quantity?: unknown;
  unit_price?: unknown;
  source_type?: unknown;
  cost_snapshot?: unknown;
};

function parseLines(raw: unknown): { lines: {
  description: string;
  quantity: number;
  unit_price: number;
  source_type: InvoiceLineSource;
  cost_snapshot: number | null;
  sort_order: number;
}[] } | { error: string } {
  if (!Array.isArray(raw)) return { error: 'Lines harus berupa array' };

  const lines = [];
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i] as LineInput;
    const description = typeof row.description === 'string' ? row.description.trim() : '';
    if (!description) return { error: `Baris ${i + 1}: deskripsi wajib diisi` };
    if (description.length > 200) {
      return { error: `Baris ${i + 1}: deskripsi maksimal 200 karakter` };
    }

    const quantity = Number(row.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      return { error: `Baris ${i + 1}: jumlah harus bilangan bulat > 0` };
    }

    const unit_price = Number(row.unit_price);
    if (!Number.isFinite(unit_price) || unit_price < 0) {
      return { error: `Baris ${i + 1}: harga tidak boleh negatif` };
    }

    const rawSource = typeof row.source_type === 'string' ? row.source_type : '';
    const source_type: InvoiceLineSource =
      rawSource === 'item' || rawSource === 'vendor' || rawSource === 'transport'
        ? rawSource
        : 'custom';

    // Internal cost, sent by the draft editor. Empty/NULL means "unknown".
    let cost_snapshot: number | null = null;
    if (row.cost_snapshot !== undefined && row.cost_snapshot !== null && row.cost_snapshot !== '') {
      const cost = Number(row.cost_snapshot);
      if (!Number.isFinite(cost) || cost < 0) {
        return { error: `Baris ${i + 1}: harga pokok tidak boleh negatif` };
      }
      cost_snapshot = cost;
    }

    lines.push({
      description,
      quantity,
      unit_price,
      source_type,
      cost_snapshot,
      sort_order: i * 10,
    });
  }
  return { lines };
}

type ServerClient = Awaited<ReturnType<typeof createServerSupabase>>;

/** Net money received on one invoice: `in` minus reversal `out` rows. */
async function netInvoicePaid(
  supabase: ServerClient,
  invoiceId: string,
): Promise<number> {
  const { data } = await supabase
    .from('transactions')
    .select('direction, amount')
    .eq('invoice_id', invoiceId);

  return netPaid(data ?? []);
}

/** Net invoice-linked payments across the whole booking (DP included). */
async function netBookingPaid(
  supabase: ServerClient,
  bookingId: string,
): Promise<number> {
  const { data } = await supabase
    .from('transactions')
    .select('direction, amount')
    .eq('booking_id', bookingId)
    .not('invoice_id', 'is', null);

  return netPaid(data ?? []);
}

export async function POST(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json();
  const { booking_id } = body;
  if (!booking_id) {
    return NextResponse.json({ error: 'Missing booking id' }, { status: 400 });
  }

  const invoice_type = body.invoice_type === 'dp' ? 'dp' : 'final';

  const { data: booking } = await supabase
    .from('bookings')
    .select(
      'id, status, transport_fee, product_id, package_price, products(name, price)',
    )
    .eq('id', booking_id)
    .maybeSingle();

  if (!booking) {
    return NextResponse.json({ error: 'Booking tidak ditemukan' }, { status: 404 });
  }
  if (booking.status === 'cancelled') {
    return NextResponse.json(
      { error: 'Booking yang dibatalkan tidak bisa dibuatkan invoice' },
      { status: 400 },
    );
  }

  // At most one non-void invoice per (booking, type). The partial
  // unique index is the referee if two requests race.
  const { data: existing } = await supabase
    .from('invoices')
    .select('id')
    .eq('booking_id', booking_id)
    .eq('invoice_type', invoice_type)
    .neq('status', 'void')
    .maybeSingle();

  if (existing) {
    return NextResponse.json(
      {
        error: `Booking ini sudah memiliki invoice ${invoice_type === 'dp' ? 'DP' : 'final'} — batalkan (void) yang lama untuk membuat yang baru`,
      },
      { status: 409 },
    );
  }

  // Child→parent embed comes back as an object, not an array; null
  // product = custom booking without a package.
  const { product_id, package_price, products: pkg } = booking as unknown as {
    product_id: string | null;
    package_price: number | null;
    products: { name: string; price: number } | null;
  };

  type PrefillLine = {
    description: string;
    quantity: number;
    unit_price: number;
    source_type: InvoiceLineSource;
    cost_snapshot: number | null;
    sort_order: number;
  };

  // Event cost breakdown: package, items, transport. The final invoice
  // bills all of it; the DP invoice shows it on its lines as the cost
  // breakdown and bills only the deposit on top.
  const breakdown: PrefillLine[] = [];

  // The catalog price is only a default when an item is ADDED to a booking
  // later; it must never reprice an existing deal. Included lines keep
  // their frozen price — usually Rp 0 — so a free component can never
  // reappear as a chargeable line.
  const { data: bookingItems } = await supabase
    .from('booking_items')
    .select(
      'quantity, unit_price, is_included, unit_cost, item_variants(color, size, cost_price, items(name, type))',
    )
    .eq('booking_id', booking_id)
    .order('id');

  const rows = (bookingItems ?? []) as unknown as {
    quantity: number;
    unit_price: number;
    is_included: boolean;
    unit_cost: number | null;
    item_variants: {
      color: string | null;
      size: string | null;
      cost_price: number | null;
      items: { name: string; type: string } | null;
    } | null;
  }[];

  // 1) The package itself, first on the bill.
  if (product_id && pkg) {
    // The package's vendor price is counted at booking level by the
    // margin page, so its line carries no cost snapshot (no double count).
    breakdown.push({
      description: pkg.name,
      quantity: 1,
      // The frozen booking price wins; the catalog price is only a
      // fallback for bookings created before the snapshot existed.
      unit_price: Number(package_price ?? pkg.price),
      source_type: 'custom',
      cost_snapshot: null,
      sort_order: 0,
    });
  }

  // 2) Item lines at the booking's frozen price (included or add-on).
  rows.forEach((r, i) => {
    // Unknown cost stays NULL so the margin page can tell "not filled
    // in" apart from a genuine zero. Rentables are assets, cost 0.
    const isConsumable = r.item_variants?.items?.type === 'consumable';
    const knownCost = r.unit_cost ?? r.item_variants?.cost_price ?? null;
    const unitCost = isConsumable
      ? knownCost == null
        ? null
        : Number(knownCost)
      : 0;
    breakdown.push({
      description: describeVariant(r.item_variants),
      quantity: r.quantity,
      unit_price: Number(r.unit_price),
      source_type: 'item',
      cost_snapshot: unitCost,
      sort_order: (i + 1) * 10,
    });
  });

  // 3) Transport last.
  if (booking.transport_fee != null && Number(booking.transport_fee) > 0) {
    breakdown.push({
      description: 'Biaya Transport',
      quantity: 1,
      unit_price: Number(booking.transport_fee),
      source_type: 'transport',
      cost_snapshot: null,
      sort_order: breakdown.length * 10,
    });
  }

  let lines: PrefillLine[] = [];
  let subtotal = 0;
  let total = 0;
  let dp_label: string | null = null;

  if (invoice_type === 'dp') {
    // Deposit invoice: the lines are the event cost breakdown when the
    // booking has priced lines; total is the deposit billed now. The
    // admin types the amount and an optional deposit label.
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: 'Nominal DP harus lebih besar dari 0' },
        { status: 400 },
      );
    }
    dp_label =
      typeof body.description === 'string' && body.description.trim()
        ? body.description.trim().slice(0, 200)
        : 'Deposit (DP)';

    const eventTotal = breakdown.reduce(
      (s, l) => s + l.quantity * l.unit_price,
      0,
    );
    if (eventTotal > 0) {
      if (amount > eventTotal) {
        return NextResponse.json(
          {
            error: `Nominal DP tidak boleh melebihi total biaya acara (${eventTotal})`,
          },
          { status: 400 },
        );
      }
      lines = breakdown;
      subtotal = eventTotal;
      total = amount;
    } else {
      // Custom booking with no priced lines yet: fall back to a single
      // deposit line so the invoice still has something to bill.
      lines = [
        {
          description: dp_label ?? 'Deposit (DP)',
          quantity: 1,
          unit_price: amount,
          source_type: 'custom',
          cost_snapshot: null,
          sort_order: 0,
        },
      ];
      subtotal = amount;
      total = amount;
    }
  } else {
    lines = breakdown;
    subtotal = lines.reduce((s, l) => s + l.quantity * l.unit_price, 0);
    total = subtotal;
  }

  const { data: invoice, error } = await supabase
    .from('invoices')
    // access_token is generated by the DB default.
    .insert({ booking_id, invoice_type, subtotal, total, dp_label })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json(
        {
          error: `Booking ini sudah memiliki invoice ${invoice_type === 'dp' ? 'DP' : 'final'} yang aktif`,
        },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  if (lines.length > 0) {
    const { error: itemsError } = await supabase
      .from('invoice_items')
      .insert(lines.map((l) => ({ ...l, invoice_id: invoice.id })));

    if (itemsError) {
      return NextResponse.json({ error: apiErrorMessage(itemsError) }, { status: 500 });
    }
  }

  return NextResponse.json({ invoice }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await req.json();
  const { id, action } = body;

  if (!id || !action) {
    return NextResponse.json({ error: 'Missing id or action' }, { status: 400 });
  }

  const { data: invoice } = await supabase
    .from('invoices')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (!invoice) {
    return NextResponse.json({ error: 'Invoice tidak ditemukan' }, { status: 404 });
  }

  // ---------- save-lines (draft only — issued is frozen) ----------
  if (action === 'save-lines') {
    if (invoice.status !== 'draft') {
      return NextResponse.json(
        { error: 'Hanya draft yang dapat diubah — invoice terbit tidak bisa diedit' },
        { status: 409 },
      );
    }

    const parsed = parseLines(body.lines);
    if ('error' in parsed) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    // '' means "clear" for the nullable fields.
    const due_date = body.due_date ? body.due_date : null;
    const notes = body.notes ? body.notes : null;
    // Several accounts can be shown on one invoice. The printed lines
    // live in the existing bank_account_snapshot text column (one
    // account per line), so reading an invoice never needs a join. The
    // legacy single reference mirrors the first selected id.
    const bank_account_ids: string[] = Array.isArray(body.bank_account_ids)
      ? Array.from(
          new Set(
            body.bank_account_ids.filter(
              (v: unknown): v is string => typeof v === 'string' && v.trim() !== '',
            ),
          ),
        )
      : body.bank_account_id
        ? [String(body.bank_account_id)]
        : [];
    const bank_account_id = bank_account_ids[0] ?? null;

    let bankSnapshot: string | null = null;
    if (bank_account_ids.length > 0) {
      const { data: activeBanks } = await supabase
        .from('company_bank_accounts')
        .select('id, bank_name, account_holder, account_number')
        .eq('is_active', true)
        .order('sort_order');
      const selectedBanks = (activeBanks ?? []).filter((bank) =>
        bank_account_ids.includes(bank.id),
      );
      if (selectedBanks.length !== bank_account_ids.length) {
        return NextResponse.json(
          { error: 'Pilih rekening bank yang aktif' },
          { status: 400 },
        );
      }
      bankSnapshot = formatBankAccountsSnapshot(selectedBanks);
    }

    const subtotal = parsed.lines.reduce(
      (s, l) => s + l.quantity * l.unit_price,
      0,
    );

    // A DP invoice lists the event breakdown as its lines (subtotal) but
    // bills only the deposit (total). A final invoice's total is the line
    // sum.
    const isDp = invoice.invoice_type === 'dp';
    let total = subtotal;
    let dpLabel: string | null = null;
    if (isDp) {
      const rawDp = Number(body.dp_amount);
      if (!Number.isFinite(rawDp) || rawDp <= 0) {
        return NextResponse.json(
          { error: 'Nominal DP harus lebih besar dari 0' },
          { status: 400 },
        );
      }
      if (subtotal > 0 && rawDp > subtotal) {
        return NextResponse.json(
          {
            error: `Nominal DP tidak boleh melebihi total biaya acara (${subtotal})`,
          },
          { status: 400 },
        );
      }
      total = rawDp;
      const label = typeof body.dp_label === 'string' ? body.dp_label.trim() : '';
      dpLabel = label ? label.slice(0, 200) : null;
    }

    // Replace-all: rewriting the whole line set is simpler than diffing.
    const { error: delError } = await supabase
      .from('invoice_items')
      .delete()
      .eq('invoice_id', invoice.id);

    if (delError) {
      return NextResponse.json({ error: apiErrorMessage(delError) }, { status: 500 });
    }

    if (parsed.lines.length > 0) {
      const { error: insError } = await supabase.from('invoice_items').insert(
        parsed.lines.map((l) => ({ ...l, invoice_id: invoice.id })),
      );

      if (insError) {
        return NextResponse.json({ error: apiErrorMessage(insError) }, { status: 500 });
      }
    }

    const { data: updated, error: updError } = await supabase
      .from('invoices')
      .update({
        due_date,
        notes,
        bank_account_id,
        bank_account_snapshot: bankSnapshot,
        subtotal,
        total,
        dp_label: isDp ? dpLabel : null,
      })
      .eq('id', invoice.id)
      .select()
      .single();

    if (updError) {
      return NextResponse.json({ error: apiErrorMessage(updError) }, { status: 500 });
    }

    const { data: items } = await supabase
      .from('invoice_items')
      .select('*')
      .eq('invoice_id', invoice.id)
      .order('sort_order');

    return NextResponse.json({ invoice: updated, items: items ?? [] });
  }

  // ---------- issue (draft only — freezing) ----------
  if (action === 'issue') {
    if (invoice.status !== 'draft') {
      return NextResponse.json(
        { error: 'Invoice sudah diterbitkan' },
        { status: 409 },
      );
    }

    // Full rows — these same items are echoed back in the response,
    // and the client rebuilds its editable lines from them.
    const { data: items } = await supabase
      .from('invoice_items')
      .select('*')
      .eq('invoice_id', invoice.id)
      .order('sort_order');

    if (!items || items.length === 0) {
      return NextResponse.json(
        { error: 'Invoice minimal harus memiliki satu baris' },
        { status: 400 },
      );
    }

    // The lines were saved into bank_account_snapshot by save-lines.
    // Older drafts only carry the single legacy reference, so build the
    // snapshot from that account when the text is still empty.
    let bankSnapshot = (invoice.bank_account_snapshot as string | null) ?? null;
    if (!bankSnapshot && invoice.bank_account_id) {
      const { data: bank } = await supabase
        .from('company_bank_accounts')
        .select('bank_name, account_holder, account_number')
        .eq('id', invoice.bank_account_id)
        .eq('is_active', true)
        .maybeSingle();
      if (!bank) {
        return NextResponse.json(
          { error: 'Pilih rekening bank yang aktif' },
          { status: 400 },
        );
      }
      bankSnapshot = formatBankAccountLine(bank);
    }

    if (!bankSnapshot) {
      return NextResponse.json(
        { error: 'Pilih rekening bank terlebih dahulu' },
        { status: 400 },
      );
    }

    const { data: booking } = await supabase
      .from('bookings')
      .select('status, customer_name, phone, event_address, event_date')
      .eq('id', invoice.booking_id)
      .maybeSingle();

    if (!booking || !['confirmed', 'done'].includes(booking.status)) {
      return NextResponse.json(
        { error: 'Booking belum dikonfirmasi' },
        { status: 400 },
      );
    }

    const { data: profile } = await supabase
      .from('company_profile')
      .select('company_name')
      .limit(1)
      .maybeSingle();

    const subtotal = items.reduce((s, r) => s + Number(r.line_total), 0);
    // A DP invoice bills only its deposit; its lines are the event cost
    // breakdown. A final invoice bills the full line sum.
    const total =
      invoice.invoice_type === 'dp' ? Number(invoice.total) : subtotal;
    const issueDate = todayKey();
    const [year, month] = issueDate.split('-');
    const lastDay = new Date(
      Date.UTC(Number(year), Number(month), 0),
    ).getUTCDate();
    const monthEnd = `${year}-${month}-${pad(lastDay, 2)}`;

    // Per-month sequence: every invoice issued that month counts,
    // including voided ones — numbers are never reused.
    const { count } = await supabase
      .from('invoices')
      .select('id', { count: 'exact', head: true })
      .gte('issue_date', `${year}-${month}-01`)
      .lte('issue_date', monthEnd);

    // Concurrent issues can race for the same sequence — the unique
    // constraint on invoice_number is the referee; retry with the next
    // number up to 5 times.
    for (let attempt = 1; attempt <= 5; attempt++) {
      const invoiceNumber = `INV/${year}/${month}/${pad((count ?? 0) + attempt, 4)}`;

      const { data: updated, error: issueError } = await supabase
        .from('invoices')
        .update({
          status: 'issued',
          issue_date: issueDate,
          invoice_number: invoiceNumber,
          company_name_snapshot: profile?.company_name ?? null,
          bank_account_snapshot: bankSnapshot,
          customer_name_snapshot: booking.customer_name,
          phone_snapshot: booking.phone,
          event_address_snapshot: booking.event_address,
          event_date_snapshot: booking.event_date,
          subtotal,
          total,
        })
        .eq('id', invoice.id)
        .select()
        .single();

      if (!issueError) {
        // Issue flips the public page from 404 (drafts are invisible)
        // to a live invoice — purge the cached 404.
        await revalidateInvoices();
        return NextResponse.json({ invoice: updated, items });
      }
      if (issueError.code !== '23505' || attempt === 5) {
        return NextResponse.json({ error: apiErrorMessage(issueError) }, { status: 500 });
      }
    }

    return NextResponse.json(
      { error: 'Gagal mengambil nomor invoice, coba lagi' },
      { status: 500 },
    );
  }

  // ---------- record-payment (issued only — writes a ledger row) ----------
  if (action === 'record-payment') {
    if (invoice.status !== 'issued') {
      return NextResponse.json(
        { error: 'Pembayaran hanya dicatat pada invoice yang terbit' },
        { status: 409 },
      );
    }

    const amount = Number(body.amount);
    const invoicePaid = await netInvoicePaid(supabase, invoice.id);
    const bookingPaid = await netBookingPaid(supabase, invoice.booking_id);
    // A final invoice bills the whole event, so the DP paid earlier on
    // another invoice reduces what can still be collected here.
    const paid = effectivePaid(
      invoice.invoice_type as InvoiceType,
      invoicePaid,
      bookingPaid,
    );
    const balance = computeBalance(Number(invoice.total), paid);

    if (!Number.isFinite(amount) || amount <= 0 || amount > balance) {
      return NextResponse.json(
        { error: `Nominal pembayaran harus di antara 0 dan sisa tagihan (${balance})` },
        { status: 400 },
      );
    }

    // Payments land in the ledger as `in` rows under the Customer
    // payment category — seeded with the ledger, so it exists.
    const { data: category } = await supabase
      .from('transaction_categories')
      .select('id')
      .eq('name', 'Customer payment')
      .eq('direction', 'in')
      .limit(1)
      .maybeSingle();

    if (!category) {
      return NextResponse.json(
        { error: 'Kategori "Customer payment" tidak ditemukan — tambahkan di pengaturan Kas' },
        { status: 400 },
      );
    }

    const { data: transaction, error: txError } = await supabase
      .from('transactions')
      .insert({
        direction: 'in',
        amount,
        transaction_date:
          typeof body.transaction_date === 'string' &&
          /^\d{4}-\d{2}-\d{2}$/.test(body.transaction_date)
            ? body.transaction_date
            : todayKey(),
        category_id: category.id,
        account: typeof body.account === 'string' && body.account.trim() !== ''
          ? body.account.trim()
          : null,
        description: `Pembayaran invoice ${invoice.invoice_number ?? ''}`.trim(),
        booking_id: invoice.booking_id,
        invoice_id: invoice.id,
      })
      .select()
      .single();

    if (txError) {
      return NextResponse.json({ error: apiErrorMessage(txError) }, { status: 500 });
    }

    // Money against a DP invoice IS the deposit: mark it received so the
    // checklist trigger fires. Without this the normal path (record the
    // DP payment here) never generated any prep work. Best-effort — the
    // payment is already recorded and must not be rolled back for this.
    if (invoice.invoice_type === 'dp') {
      await supabase
        .from('bookings')
        .update({ dp_received_at: new Date().toISOString() })
        .eq('id', invoice.booking_id)
        .is('dp_received_at', null);
    }

    // Settled → paid; otherwise the invoice stays issued. The row is
    // never edited — status follows the ledger, nothing else changes.
    const newPaid = paid + amount;
    const { data: updated, error: updError } = await supabase
      .from('invoices')
      .update({
        status: statusFromPayments(
          invoice.status as InvoiceStatus,
          Number(invoice.total),
          newPaid,
        ),
      })
      .eq('id', invoice.id)
      .select()
      .single();

    if (updError) {
      return NextResponse.json({ error: apiErrorMessage(updError) }, { status: 500 });
    }

    // amount_paid / balance_due / status render live on the public
    // page — purge so it can't keep showing the pre-payment figures.
    await revalidateInvoices();
    return NextResponse.json({
      invoice: updated,
      transaction,
      paid: newPaid,
      balance_due: computeBalance(Number(invoice.total), newPaid),
    });
  }

  // ---------- void (issued | paid — the correction path) ----------
  if (action === 'void') {
    if (invoice.status !== 'issued' && invoice.status !== 'paid') {
      return NextResponse.json(
        { error: 'Hanya invoice terbit atau lunas yang dapat dibatalkan' },
        { status: 409 },
      );
    }

    // The ledger row is the money; it cannot be moved onto a replacement
    // invoice later. Refund it in Buku Kas (reversal) first, then void.
    const invoicePaid = await netInvoicePaid(supabase, invoice.id);
    if (!canVoidInvoice(invoice.status as InvoiceStatus, invoicePaid)) {
      return NextResponse.json(
        {
          error:
            'Invoice ini sudah menerima pembayaran. Balikkan pembayarannya di Buku Kas terlebih dahulu, baru batalkan invoice.',
        },
        { status: 409 },
      );
    }

    const { data: updated, error } = await supabase
      .from('invoices')
      .update({ status: 'void' })
      .eq('id', invoice.id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
    }

    // Void turns the old token's page into the "replaced" notice —
    // purge the cached full invoice.
    await revalidateInvoices();
    return NextResponse.json({ invoice: updated });
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const id = new URL(req.url).searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Missing invoice id' }, { status: 400 });
  }

  const { data: invoice } = await supabase
    .from('invoices')
    .select('id, status')
    .eq('id', id)
    .maybeSingle();

  if (!invoice) {
    return NextResponse.json({ error: 'Invoice tidak ditemukan' }, { status: 404 });
  }
  if (invoice.status !== 'draft') {
    return NextResponse.json(
      { error: 'Hanya draft yang dapat dihapus' },
      { status: 409 },
    );
  }

  const { error } = await supabase.from('invoices').delete().eq('id', id);

  if (error) {
    return NextResponse.json({ error: apiErrorMessage(error) }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
