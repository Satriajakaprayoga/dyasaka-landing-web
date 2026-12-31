"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  ChecklistItem,
  ChecklistPhase,
  ChecklistStatus,
  InvoiceStatus,
} from "@/lib/types";
import { buildChecklistFlow, phaseOrder } from "@/lib/checklist-phases";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Badge,
  Card,
  RentalStatusBadge,
  formatDateTime,
} from "./ui";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ExternalLinkIcon,
  PlusIcon,
  XIcon,
} from "./icons";
import ConfirmModal from "./ConfirmModal";
import type { BookingItemRow } from "./BookingItemsPanel";

const btnPrimarySm =
  "inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90 disabled:opacity-50";
const btnSecondarySm =
  "inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground shadow-xs transition hover:bg-muted disabled:opacity-50";
const btnGhostSm =
  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground disabled:opacity-50";
type PhaseMeta = {
  title: string;
  /** Stepper label — short enough to fit on one line. */
  short: string;
  description: string;
  hint: string;
};

const phaseMeta: Record<ChecklistPhase, PhaseMeta> = {
  design: {
    title: "Desain",
    short: "Desain",
    description: "Pilih desain yang dipakai atau buat desain baru.",
    hint: "Unggah model acuan di panel Model Desain; tambah baris bila customer minta revisi.",
  },
  stock_check: {
    title: "Persiapan",
    short: "Persiapan",
    description: "Siapkan, beli, atau cetak semua bahan dan perlengkapan.",
    hint: "Item bertanda perlu pesan muncul di pesanan. Cetak item produksi sebelum ditutup.",
  },
  pickup: {
    title: "Muat Barang",
    short: "Muat",
    description: "Angkut barang dan cek alat menuju lokasi acara.",
    hint: "Jangan lupa pompa balon, lem tembak, dan bahan styrofoam.",
  },
  installation: {
    title: "Instalasi",
    short: "Instalasi",
    description: "Pasang dekorasi di lokasi acara.",
    hint: "Tandai selesai setelah dekorasi terpasang dan dicek.",
  },
  return: {
    title: "Bongkar & Cek",
    short: "Bongkar",
    description: "Bongkar, periksa kerusakan, catat pelunasan.",
    hint: "Catat alasan barang rusak dan apakah biayanya dibebankan ke customer.",
  },
};

const statusLabel: Record<ChecklistPhase, Partial<Record<ChecklistStatus, string>>> = {
  design: {},
  stock_check: {
    pending: "Menunggu",
    in_stock: "Disiapkan",
    printed: "Sudah dicetak",
    need_order: "Perlu pesan",
    done: "Selesai",
  },
  pickup: {},
  installation: {},
  return: {},
};

function labelFor(phase: ChecklistPhase, status: ChecklistStatus) {
  return statusLabel[phase][status] ?? (status === "done" ? "Selesai" : "Menunggu");
}

type Props = {
  bookingId: string;
  items: ChecklistItem[];
  bookingItems: BookingItemRow[];
  dpReceivedAt: string | null;
  finalInvoice?: { id: string; status: InvoiceStatus } | null;
};

type Patch = {
  id: string;
  status?: ChecklistStatus;
  note?: string;
  damaged?: boolean;
  charge_customer?: boolean;
};

function DamageForm({
  reason,
  charge,
  busy,
  onChangeReason,
  onChangeCharge,
  onCancel,
  onSave,
}: {
  reason: string;
  charge: boolean;
  busy: boolean;
  onChangeReason: (v: string) => void;
  onChangeCharge: (v: boolean) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  return (
    <div className="mt-2 space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
      <p className="text-xs font-medium text-destructive">Catat kerusakan</p>
      <Textarea
        rows={2}
        value={reason}
        onChange={(e) => onChangeReason(e.target.value)}
        placeholder="Apa yang rusak dan penyebabnya…"
        maxLength={500}
      />
      <Label className="flex items-center gap-2 text-xs text-foreground">
        <input
          type="checkbox"
          checked={charge}
          onChange={(e) => onChangeCharge(e.target.checked)}
          className="size-3.5 rounded-sm border-input"
        />
        Dibebankan ke customer
      </Label>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onSave}
          disabled={busy || !reason.trim()}
          className={btnPrimarySm}
        >
          Simpan kerusakan
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className={btnGhostSm}
        >
          Batal
        </button>
      </div>
    </div>
  );
}

function RowActions({
  phase,
  row,
  rental,
  busy,
  readOnly,
  onStatus,
  onDamage,
}: {
  phase: ChecklistPhase;
  row: ChecklistItem;
  rental: BookingItemRow | undefined;
  busy: boolean;
  readOnly: boolean;
  onStatus: (row: ChecklistItem, status: ChecklistStatus) => void;
  onDamage: (row: ChecklistItem) => void;
}) {
  // Nothing to undo on a row that was never started.
  const undo =
    row.status === "pending" && !row.damaged ? null : (
      <button
        type="button"
        onClick={() => onStatus(row, "pending")}
        disabled={busy}
        className={btnGhostSm}
      >
        Batalkan
      </button>
    );

  if (row.status === "done") {
    return <div className="flex items-center gap-2">{undo}</div>;
  }

  if (readOnly) return null;

  if (phase === "stock_check" && row.status === "need_order") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {rental?.item_variant_id && (
          <Link
            href={`/admin/orders?booking_id=${row.booking_id}&item_variant_id=${rental.item_variant_id}&quantity=1`}
            className={btnPrimarySm}
          >
            Buat PO
          </Link>
        )}
        <button
          type="button"
          onClick={() => onStatus(row, "in_stock")}
          disabled={busy}
          className={btnSecondarySm}
        >
          Stok tiba
        </button>
        {undo}
      </div>
    );
  }

  if (phase === "stock_check") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {row.status === "pending" && (
          <button
            type="button"
            onClick={() => onStatus(row, "in_stock")}
            disabled={busy}
            className={btnPrimarySm}
          >
            Disiapkan
          </button>
        )}
        {row.status === "pending" && (
          <button
            type="button"
            onClick={() => onStatus(row, "need_order")}
            disabled={busy}
            className={btnSecondarySm}
          >
            Perlu pesan
          </button>
        )}
        {row.status === "in_stock" && (
          <button
            type="button"
            onClick={() => onStatus(row, "printed")}
            disabled={busy}
            className={btnSecondarySm}
          >
            Sudah dicetak
          </button>
        )}
        <button
          type="button"
          onClick={() => onStatus(row, "done")}
          disabled={busy}
          className={btnPrimarySm}
        >
          Selesai
        </button>
        {undo}
      </div>
    );
  }

  if (phase === "return") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onStatus(row, "done")}
          disabled={busy}
          className={btnPrimarySm}
        >
          Selesai
        </button>
        <button
          type="button"
          onClick={() => onDamage(row)}
          disabled={busy}
          className="inline-flex items-center gap-1 rounded-md border border-destructive/30 bg-background px-2.5 py-1 text-xs font-medium text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
        >
          Ada kerusakan
        </button>
        {undo}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => onStatus(row, "done")}
        disabled={busy}
        className={btnPrimarySm}
      >
        Selesai
      </button>
      {undo}
    </div>
  );
}

export default function ChecklistPanel({
  bookingId,
  items,
  bookingItems,
  dpReceivedAt,
  finalInvoice = null,
}: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<ChecklistPhase | null>(null);
  const [adding, setAdding] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [confirmRow, setConfirmRow] = useState<ChecklistItem | null>(null);
  const [damageRow, setDamageRow] = useState<ChecklistItem | null>(null);
  const [damageReason, setDamageReason] = useState("");
  const [damageCharge, setDamageCharge] = useState(false);

  const rentalByBookingItem = new Map(bookingItems.map((bi) => [bi.id, bi]));
  const flow = buildChecklistFlow(items);
  const visiblePhases = flow.phases.filter((p) => p.state !== "empty");
  const sumTotal = visiblePhases.reduce((n, p) => n + p.total, 0);
  const sumDone = visiblePhases.reduce((n, p) => n + p.done, 0);
  const currentKey = flow.currentKey;
  const addPhase = currentKey ?? phaseOrder[0];

  const rowsByPhase = (phase: ChecklistPhase) =>
    items
      .filter((i) => i.phase === phase)
      .sort((a, b) => a.sort_order - b.sort_order);

  async function send(payload: Patch): Promise<boolean> {
    setBusy(true);
    setError(null);

    const res = await fetch("/api/admin/checklist-items", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    setBusy(false);

    if (!res.ok) {
      const body = await res.json();
      setError(body.error ?? "Gagal mengubah checklist");
      return false;
    }

    router.refresh();
    return true;
  }

  function changeStatus(row: ChecklistItem, status: ChecklistStatus) {
    // Undo in teardown also drops the damage record of that inspection;
    // the note text stays so the reason is not lost.
    if (row.phase === "return" && status === "pending") {
      void send({
        id: row.id,
        status,
        damaged: false,
        charge_customer: false,
      });
      return;
    }
    void send({ id: row.id, status });
  }

  async function handleNoteBlur(row: ChecklistItem) {
    const draft = noteDrafts[row.id];
    if (draft === undefined) return;

    setNoteDrafts((d) => {
      const next = { ...d };
      delete next[row.id];
      return next;
    });

    const note = draft.trim();
    if (note === (row.note ?? "")) return;

    await send({ id: row.id, note });
  }

  async function handleAddRow(e: React.FormEvent) {
    e.preventDefault();
    if (!newLabel.trim()) return;

    setBusy(true);
    setError(null);

    const res = await fetch("/api/admin/checklist-items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ booking_id: bookingId, phase: addPhase, label: newLabel }),
    });
    setBusy(false);

    if (!res.ok) {
      const body = await res.json();
      setError(body.error ?? "Gagal menambah baris");
      return;
    }

    setNewLabel("");
    setAdding(false);
    router.refresh();
  }

  async function performDelete() {
    if (!confirmRow) return;

    setBusy(true);
    setError(null);

    const res = await fetch(`/api/admin/checklist-items?id=${confirmRow.id}`, {
      method: "DELETE",
    });

    if (!res.ok) {
      const body = await res.json();
      setConfirmRow(null);
      setBusy(false);
      setError(body.error ?? "Gagal menghapus baris");
      return;
    }

    setConfirmRow(null);
    setBusy(false);
    router.refresh();
  }

  function openDamage(row: ChecklistItem) {
    setDamageRow(row);
    setDamageReason(row.note ?? "");
    setDamageCharge(row.charge_customer);
  }

  async function saveDamage() {
    if (!damageRow) return;
    const ok = await send({
      id: damageRow.id,
      status: "done",
      note: damageReason.trim(),
      damaged: true,
      charge_customer: damageCharge,
    });
    if (ok) {
      setDamageRow(null);
      setDamageReason("");
      setDamageCharge(false);
    }
  }

  function renderRow(row: ChecklistItem, readOnly: boolean) {
    const rental = row.booking_item_id
      ? rentalByBookingItem.get(row.booking_item_id)
      : undefined;
    const noteDraft = noteDrafts[row.id];
    const isDamageOpen = damageRow?.id === row.id;

    return (
      <li key={row.id} className="space-y-2 py-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          {/* Full width on phones so the action buttons never squeeze the
              label into a narrow column; side-by-side from sm up. */}
          <div className="w-full min-w-0 sm:w-auto sm:flex-1">
            <p
              className={
                "text-sm " +
                (row.status === "done"
                  ? "text-muted-foreground line-through"
                  : "font-medium text-foreground")
              }
            >
              {row.label}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {row.status !== "done" && (
                <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  {labelFor(row.phase, row.status)}
                </span>
              )}
              {rental?.rental_status && (
                <RentalStatusBadge status={rental.rental_status} />
              )}
              {row.damaged && <Badge tone="red">Rusak</Badge>}
              {row.damaged && row.charge_customer && (
                <Badge tone="amber">Dibebankan ke customer</Badge>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <RowActions
              phase={row.phase}
              row={row}
              rental={rental}
              busy={busy}
              readOnly={readOnly}
              onStatus={changeStatus}
              onDamage={openDamage}
            />
            {!readOnly && (
              <button
                type="button"
                onClick={() => setConfirmRow(row)}
                disabled={busy}
                title="Hapus baris"
                className="rounded-md px-1.5 py-1 text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
              >
                <XIcon className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {!readOnly ? (
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <Input
              type="text"
              placeholder="Catatan…"
              value={noteDraft ?? row.note ?? ""}
              onChange={(e) =>
                setNoteDrafts((d) => ({ ...d, [row.id]: e.target.value }))
              }
              onBlur={() => handleNoteBlur(row)}
              className="h-8 flex-1 rounded-md border border-transparent bg-muted/50 px-2 text-xs text-foreground transition hover:border-border focus:border-ring focus:bg-background focus:outline-hidden focus:ring-[3px] focus:ring-ring/50"
            />
            {row.completed_at && (
              <span className="shrink-0">
                Selesai {formatDateTime(row.completed_at)}
              </span>
            )}
          </div>
        ) : (
          row.note && (
            <p className="text-xs text-muted-foreground">{row.note}</p>
          )
        )}

        {row.completed_at && readOnly && (
          <p className="text-[11px] text-muted-foreground">
            Selesai {formatDateTime(row.completed_at)}
          </p>
        )}

        {isDamageOpen && (
          <DamageForm
            reason={damageReason}
            charge={damageCharge}
            busy={busy}
            onChangeReason={setDamageReason}
            onChangeCharge={setDamageCharge}
            onCancel={() => setDamageRow(null)}
            onSave={saveDamage}
          />
        )}
      </li>
    );
  }

  if (items.length === 0 && !dpReceivedAt) {
    return (
      <Card className="p-6">
        <div className="text-center text-sm text-muted-foreground">
          Checklist dibuat otomatis saat DP ditandai diterima.
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <Card className="p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="font-semibold text-foreground">Checklist Persiapan</h3>
            <p className="text-xs text-muted-foreground">
              Satu fase aktif; fase berikutnya terbuka setelah fase ini selesai.
            </p>
            <Link
              href={`/admin/checklists/${bookingId}`}
              className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-foreground underline decoration-border underline-offset-2 transition hover:decoration-foreground"
            >
              Buka halaman checklist persiapan
              <ExternalLinkIcon className="h-3 w-3" />
            </Link>
          </div>
          <span className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">{sumDone}</span> dari{" "}
            {sumTotal} selesai
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {visiblePhases.map((phase, index) => {
            const meta = phaseMeta[phase.key];
            const isComplete = phase.state === "complete";
            const isCurrent = phase.state === "current";
            const isLocked = phase.state === "locked";
            const className =
              "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition " +
              (isComplete
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : isCurrent
                  ? "border-primary bg-background text-foreground ring-1 ring-primary"
                  : "border-border bg-muted/50 text-muted-foreground");

            const content = (
              <>
                <span
                  className={
                    "flex h-5 w-5 items-center justify-center rounded-full text-[11px] " +
                    (isComplete
                      ? "bg-emerald-600 text-white"
                      : isCurrent
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground")
                  }
                >
                  {isComplete ? <CheckIcon className="h-3 w-3" /> : index + 1}
                </span>
                {meta.short}
                <span
                  className={
                    isLocked ? "text-muted-foreground" : "text-muted-foreground"
                  }
                >
                  {isLocked ? "Terkunci" : `${phase.done}/${phase.total}`}
                </span>
              </>
            );

            return isComplete ? (
              <button
                key={phase.key}
                type="button"
                onClick={() =>
                  setExpanded((prev) => (prev === phase.key ? null : phase.key))
                }
                className={className}
              >
                {content}
                {expanded === phase.key ? (
                  <ChevronUpIcon className="h-3 w-3" />
                ) : (
                  <ChevronDownIcon className="h-3 w-3" />
                )}
              </button>
            ) : (
              <span key={phase.key} className={className}>
                {content}
              </span>
            );
          })}
        </div>

        {flow.allComplete && (
          <p className="mt-3 flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400">
            <CheckIcon className="h-4 w-4" />
            Semua persiapan selesai
          </p>
        )}

        <div className="mt-4 divide-y divide-border border-t border-border">
          {visiblePhases.map((phase, index) => {
            const meta = phaseMeta[phase.key];
            const rows = rowsByPhase(phase.key);

            if (phase.state === "locked") {
              const previous = visiblePhases
                .slice(0, index)
                .reverse()
                .find((p) => p.state !== "empty");
              return (
                <div
                  key={phase.key}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <span>🔒</span>
                    <span className="font-medium text-muted-foreground">
                      {meta.title}
                    </span>
                    <span>· {phase.total - phase.done} item menunggu</span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    Selesaikan {previous ? phaseMeta[previous.key].title : "fase sebelumnya"} dulu
                  </span>
                </div>
              );
            }

            if (phase.state === "complete") {
              const isOpen = expanded === phase.key;
              return (
                <div key={phase.key} className="py-1">
                  <button
                    type="button"
                    onClick={() =>
                      setExpanded((prev) =>
                        prev === phase.key ? null : phase.key,
                      )
                    }
                    className="flex w-full flex-wrap items-center justify-between gap-2 py-2 text-left"
                  >
                    <span className="flex items-center gap-2 text-sm">
                      <CheckIcon className="h-3.5 w-3.5 text-emerald-600" />
                      <span className="font-medium text-foreground">
                        {meta.title}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {phase.done}/{phase.total} selesai
                      </span>
                    </span>
                    {isOpen ? (
                      <ChevronUpIcon className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronDownIcon className="h-4 w-4 text-muted-foreground" />
                    )}
                  </button>

                  {isOpen && (
                    <div className="pb-3">
                      <ul className="divide-y divide-border">
                        {rows.map((row) => renderRow(row, true))}
                      </ul>
                      <p className="mt-2 text-[11px] text-muted-foreground">
                        Membatalkan hanya mengubah checklist; status sewa yang
                        sudah tercatat tidak berubah.
                      </p>
                      {phase.key === "stock_check" && (
                        <Link
                          href={`/admin/checklists/${bookingId}`}
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-foreground underline underline-offset-2"
                        >
                          Ubah item di halaman Checklist Persiapan
                          <ExternalLinkIcon className="h-3 w-3" />
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              );
            }

            // Current phase — the only actionable section.
            return (
              <div key={phase.key} className="py-4">
                <div className="mb-1 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      Fase {index + 1}
                    </p>
                    <h4 className="text-sm font-semibold text-foreground">
                      {meta.title}
                    </h4>
                    <p className="text-xs text-muted-foreground">{meta.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      {phase.done}/{phase.total}
                    </span>
                    {phase.key !== "stock_check" && !adding && (
                      <button
                        type="button"
                        onClick={() => setAdding(true)}
                        className={btnSecondarySm}
                      >
                        <span className="inline-flex items-center gap-1">
                          <PlusIcon className="h-3.5 w-3.5" />
                          Baris bebas
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                <p className="mb-3 text-[11px] text-muted-foreground">
                  {phase.key === "stock_check"
                    ? "Baris persiapan ditulis di halaman Checklist Persiapan (tautan di atas). Status dan catatan tetap terlihat di sini."
                    : meta.hint}
                </p>

                {adding && phase.key !== "stock_check" && (
                  <form
                    onSubmit={handleAddRow}
                    className="mb-3 flex gap-2 rounded-lg border border-border bg-muted/40 p-3"
                  >
                    <Input
                      type="text"
                      required
                      maxLength={200}
                      placeholder="mis. Cetak tulisan nama anak"
                      value={newLabel}
                      onChange={(e) => setNewLabel(e.target.value)}
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className={btnPrimarySm + " shrink-0"}
                    >
                      Tambah
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdding(false);
                        setNewLabel("");
                      }}
                      className={btnSecondarySm + " shrink-0"}
                    >
                      <XIcon className="h-4 w-4" />
                    </button>
                  </form>
                )}

                <ul className="divide-y divide-border">
                  {rows.map((row) =>
                    renderRow(row, phase.key === "stock_check"),
                  )}
                </ul>

                {phase.key === "return" && (
                  <div className="mt-3 rounded-lg border border-border bg-muted/40 p-3">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      Pelunasan
                    </p>
                    {finalInvoice ? (
                      <Link
                        href={`/admin/bookings/${bookingId}/invoice/${finalInvoice.id}`}
                        className="mt-1 inline-flex text-sm font-medium text-foreground underline decoration-border underline-offset-2 hover:decoration-foreground"
                      >
                        Buka invoice pelunasan
                        {finalInvoice.status === "paid" ? " · sudah lunas" : ""}
                      </Link>
                    ) : (
                      <p className="mt-1 text-sm text-muted-foreground">
                        Belum ada invoice pelunasan. Buat lewat tombol Invoice
                        Pelunasan di atas halaman.
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {items.length === 0 && (
          <div className="border-t border-border pt-4">
            <p className="mb-2 text-sm text-muted-foreground">
              Belum ada baris checklist. Tambahkan baris untuk memulai.
            </p>
            <form onSubmit={handleAddRow} className="flex gap-2">
              <Input
                type="text"
                required
                maxLength={200}
                placeholder="mis. Desain disetujui customer"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
              />
              <button
                type="submit"
                disabled={busy}
                className={btnPrimarySm + " shrink-0"}
              >
                Tambah
              </button>
            </form>
          </div>
        )}
      </Card>

      <ConfirmModal
        open={confirmRow !== null}
        title={confirmRow ? `Hapus baris "${confirmRow.label}"?` : ""}
        description="Tindakan ini tidak dapat dibatalkan."
        busy={busy}
        onConfirm={performDelete}
        onClose={() => setConfirmRow(null)}
      />
    </div>
  );
}
