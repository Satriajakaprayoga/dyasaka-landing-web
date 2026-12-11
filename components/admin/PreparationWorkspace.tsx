"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ChecklistStatus, ProjectStatus } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import {
  Badge,
  Card,
  ProjectStatusBadge,
  formatDate,
  formatDateTime,
  type BadgeTone,
} from "./ui";
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ExternalLinkIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from "./icons";
import ConfirmModal from "./ConfirmModal";
import BookingDesignViewer from "./BookingDesignViewer";

export type PrepBooking = {
  id: string;
  customer_name: string;
  celebrant_name: string | null;
  event_date: string;
  installation_date: string;
  event_address: string;
  phone: string;
  theme: string | null;
  project_status: ProjectStatus;
  product_name: string | null;
  // Read-only design reference for the crew (product cover or uploaded
  // model) plus the built result photo when one was recorded.
  design_source?: "product" | "custom" | null;
  design_reference_url?: string | null;
  design_result_url?: string | null;
  product_design_url?: string | null;
};

export type PrepRow = {
  id: string;
  label: string;
  status: ChecklistStatus;
  note: string | null;
  completed_at: string | null;
  sort_order: number;
};

type Filter = "open" | "need_order" | "done" | "all";

const statusMeta: Record<
  ChecklistStatus,
  { label: string; tone: BadgeTone }
> = {
  pending: { label: "Menunggu", tone: "gray" },
  in_stock: { label: "Disiapkan", tone: "blue" },
  printed: { label: "Sudah dicetak", tone: "blue" },
  need_order: { label: "Perlu pesan", tone: "red" },
  done: { label: "Selesai", tone: "green" },
};

/** Shortcuts shown inside an expanded row, in workflow order. */
function statusActions(
  status: ChecklistStatus,
): { status: ChecklistStatus; label: string }[] {
  if (status === "pending") {
    return [
      { status: "in_stock", label: "Stok siap" },
      { status: "need_order", label: "Perlu pesan" },
    ];
  }
  if (status === "need_order") {
    return [{ status: "in_stock", label: "Stok tiba" }];
  }
  if (status === "in_stock") {
    return [{ status: "printed", label: "Sudah dicetak" }];
  }
  if (status === "printed") {
    return [{ status: "done", label: "Tandai selesai" }];
  }
  return [];
}

/** Strip pasted bullet markers so a copied list becomes clean rows. */
function parseBulkLines(text: string) {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*[-*•]\s*/, "").trim())
    .filter(Boolean);
}

export default function PreparationWorkspace({
  booking,
  rows: initialRows,
}: {
  booking: PrepBooking;
  rows: PrepRow[];
}) {
  const router = useRouter();
  const [rows, setRows] = useState(initialRows);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("open");

  const [newLabel, setNewLabel] = useState("");
  const [adding, setAdding] = useState(false);
  const newLabelRef = useRef<HTMLInputElement>(null);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkNote, setBulkNote] = useState<string | null>(null);

  const [editingLabelId, setEditingLabelId] = useState<string | null>(null);
  const [labelDraft, setLabelDraft] = useState("");
  const renameRef = useRef<HTMLInputElement>(null);

  const [confirmRow, setConfirmRow] = useState<PrepRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const total = rows.length;
  const done = rows.filter((row) => row.status === "done").length;
  const open = total - done;
  const designReference =
    booking.design_source === "custom"
      ? booking.design_reference_url ?? null
      : booking.product_design_url ?? booking.design_reference_url ?? null;
  const designSourceLabel =
    booking.design_source === "custom"
      ? "Model upload"
      : booking.design_source === "product"
        ? "Sesuai produk"
        : "Referensi";
  const needOrder = rows.filter((row) => row.status === "need_order").length;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  const allDone = total > 0 && done === total;

  const sortedRows = [...rows].sort((a, b) => a.sort_order - b.sort_order);
  const visibleRows = sortedRows.filter((row) => {
    if (filter === "open") return row.status !== "done";
    if (filter === "need_order") return row.status === "need_order";
    if (filter === "done") return row.status === "done";
    return true;
  });

  function collapse() {
    setExpandedId(null);
    setEditingLabelId(null);
  }

  async function patchRow(
    row: PrepRow,
    patch: { status?: ChecklistStatus; note?: string; label?: string },
  ) {
    setBusyId(row.id);
    setError(null);

    const res = await fetch("/api/admin/checklist-items", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: row.id, ...patch }),
    });
    const data = await res.json().catch(() => ({}));
    setBusyId(null);

    if (!res.ok) {
      setError(data.error ?? "Gagal menyimpan perubahan.");
      return false;
    }

    const updated = (data.checklist_item ?? null) as PrepRow | null;
    setRows((current) =>
      current.map((item) =>
        item.id === row.id ? { ...item, ...(updated ?? patch) } : item,
      ),
    );
    router.refresh();
    return true;
  }

  async function toggleDone(row: PrepRow) {
    const ok = await patchRow(row, {
      status: row.status === "done" ? "pending" : "done",
    });
    if (ok) collapse();
  }

  async function setStatus(row: PrepRow, status: ChecklistStatus) {
    const ok = await patchRow(row, { status });
    if (ok) collapse();
  }

  function saveNote(row: PrepRow, value: string) {
    const note = value.trim();
    if (note === (row.note ?? "")) return;

    setNoteDrafts((current) => {
      const next = { ...current };
      delete next[row.id];
      return next;
    });
    void patchRow(row, { note });
  }

  function startRename(row: PrepRow) {
    setEditingLabelId(row.id);
    setLabelDraft(row.label);
    requestAnimationFrame(() => renameRef.current?.focus());
  }

  async function saveLabel(row: PrepRow) {
    const next = labelDraft.trim();
    if (!next) {
      setError("Nama item tidak boleh kosong.");
      return;
    }
    if (next === row.label) {
      setEditingLabelId(null);
      return;
    }

    const ok = await patchRow(row, { label: next });
    if (ok) setEditingLabelId(null);
  }

  async function addRow(label: string) {
    const trimmed = label.trim();
    if (!trimmed) return false;

    if (
      rows.some(
        (row) => row.label.trim().toLowerCase() === trimmed.toLowerCase(),
      )
    ) {
      setError("Item dengan nama ini sudah ada di checklist.");
      return false;
    }

    setAdding(true);
    setError(null);

    const res = await fetch("/api/admin/checklist-items", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        booking_id: booking.id,
        phase: "stock_check",
        label: trimmed,
      }),
    });
    const data = await res.json().catch(() => ({}));
    setAdding(false);

    if (!res.ok) {
      setError(data.error ?? "Gagal menambah item.");
      return false;
    }

    const created = (data.checklist_item ?? null) as PrepRow | null;
    if (created) {
      setRows((current) => [...current, created]);
      setFilter("open");
      router.refresh();
    }
    return true;
  }

  async function handleAdd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const ok = await addRow(newLabel);
    if (!ok) return;
    setNewLabel("");
    setError(null);
    newLabelRef.current?.focus();
  }

  async function handleBulkAdd() {
    const lines = parseBulkLines(bulkText);
    setBulkNote(null);
    setError(null);

    if (lines.length === 0) {
      setBulkNote("Belum ada baris untuk ditambahkan.");
      return;
    }

    setBulkBusy(true);
    const seen = new Set(rows.map((row) => row.label.trim().toLowerCase()));
    const created: PrepRow[] = [];
    let skipped = 0;
    let failed = 0;

    for (const line of lines) {
      const key = line.toLowerCase();
      if (seen.has(key)) {
        skipped += 1;
        continue;
      }

      const res = await fetch("/api/admin/checklist-items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          booking_id: booking.id,
          phase: "stock_check",
          label: line,
        }),
      });
      if (!res.ok) {
        failed += 1;
        continue;
      }

      const data = await res.json().catch(() => ({}));
      const row = (data.checklist_item ?? null) as PrepRow | null;
      if (row) {
        created.push(row);
        seen.add(key);
      } else {
        failed += 1;
      }
    }

    setBulkBusy(false);
    setRows((current) => [...current, ...created]);
    if (created.length > 0) {
      setFilter("open");
      router.refresh();
    }

    const parts = [`${created.length} item ditambahkan`];
    if (skipped > 0) parts.push(`${skipped} duplikat dilewati`);
    if (failed > 0) parts.push(`${failed} gagal`);
    setBulkNote(parts.join(" · ") + ".");
  }

  async function performDelete() {
    if (!confirmRow) return;

    setDeleting(true);
    setError(null);

    const res = await fetch(
      `/api/admin/checklist-items?id=${encodeURIComponent(confirmRow.id)}`,
      { method: "DELETE" },
    );
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      setDeleting(false);
      setConfirmRow(null);
      setError(data.error ?? "Gagal menghapus item.");
      return;
    }

    const target = confirmRow;
    setRows((current) => current.filter((row) => row.id !== target.id));
    setDeleting(false);
    setConfirmRow(null);
    collapse();
    router.refresh();
  }

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: "open", label: "Belum selesai", count: open },
    { key: "need_order", label: "Perlu pesan", count: needOrder },
    { key: "done", label: "Selesai", count: done },
    { key: "all", label: "Semua", count: total },
  ];

  return (
    <div className="mx-auto w-full max-w-2xl pb-8">
      <div className="mb-4 flex items-center justify-between gap-3">
        <Link
          href="/admin/checklists"
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4" />
          Checklist
        </Link>
        <Link
          href={`/admin/bookings/${booking.id}`}
          className="inline-flex min-h-10 items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-foreground"
        >
          Booking
          <ExternalLinkIcon className="size-3.5" />
        </Link>
      </div>

      <div className="mb-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {booking.customer_name}
          </h1>
          <ProjectStatusBadge status={booking.project_status} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {booking.product_name ?? "Booking custom"}
          {booking.celebrant_name
            ? ` · Untuk ${booking.celebrant_name}`
            : ""}{" "}
          · {formatDate(booking.event_date)}
        </p>
      </div>

      <Card className="mb-4 overflow-hidden">
        <dl className="grid grid-cols-2 divide-x divide-border">
          <div className="p-3.5">
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Acara
            </dt>
            <dd className="mt-0.5 text-sm font-medium text-foreground">
              {formatDate(booking.event_date)}
            </dd>
          </div>
          <div className="p-3.5">
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Instalasi
            </dt>
            <dd className="mt-0.5 text-sm font-medium text-foreground">
              {formatDate(booking.installation_date)}
            </dd>
          </div>
        </dl>
        <div className="border-t border-border p-3.5">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Lokasi
          </p>
          <p className="mt-1 whitespace-pre-line text-sm text-foreground">
            {booking.event_address}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <a
              href={`tel:${booking.phone}`}
              className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border bg-background text-sm font-medium text-foreground transition hover:bg-muted active:scale-[0.99]"
            >
              Telepon
            </a>
            <a
              href={`https://maps.google.com/?q=${encodeURIComponent(
                booking.event_address,
              )}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border bg-background text-sm font-medium text-foreground transition hover:bg-muted active:scale-[0.99]"
            >
              Buka peta
            </a>
          </div>
        </div>
      </Card>

      <BookingDesignViewer
        className="mb-4 p-4"
        referenceUrl={designReference}
        resultUrl={booking.design_result_url ?? null}
        sourceLabel={designSourceLabel}
      />

      <Card className="mb-4 p-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-foreground">
              Progres persiapan
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {done} dari {total} item selesai
              {needOrder > 0 ? ` · ${needOrder} perlu dipesan` : ""}
            </p>
          </div>
          <p className="text-2xl font-semibold tabular-nums text-foreground">
            {percent}%
          </p>
        </div>
        <Progress
          value={percent}
          aria-label={`Persiapan ${percent}%`}
          className={
            "mt-3 h-2 " +
            (allDone ? "[&>[data-slot=progress-indicator]]:bg-emerald-600" : "")
          }
        />
        {allDone ? (
          <p className="mt-2.5 flex items-center gap-1.5 text-sm font-medium text-emerald-700">
            <CheckIcon className="size-4" />
            Persiapan selesai. Status proyek ikut diperbarui otomatis.
          </p>
        ) : (
          <p className="mt-2.5 text-xs text-muted-foreground">
            Ketuk kotak untuk menandai selesai; panah membuka detail dan
            catatan.
          </p>
        )}
      </Card>

      {error && (
        <p
          role="alert"
          className="mb-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      <Card className="mb-4 overflow-hidden">
        <form onSubmit={handleAdd} className="flex items-center gap-2 p-3">
          <Input
            ref={newLabelRef}
            type="text"
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="Tambah item persiapan…"
            aria-label="Item persiapan baru"
            maxLength={200}
            className="h-11 flex-1"
          />
          <Button
            type="submit"
            className="h-11 shrink-0 px-4"
            disabled={adding || !newLabel.trim()}
          >
            <PlusIcon className="size-4" />
            Tambah
          </Button>
        </form>

        <div className="border-t border-border px-3 py-2">
          <button
            type="button"
            onClick={() => {
              setBulkOpen((prev) => !prev);
              setBulkNote(null);
            }}
            aria-expanded={bulkOpen}
            className="inline-flex min-h-9 items-center gap-1.5 text-xs font-medium text-muted-foreground transition hover:text-foreground"
          >
            <ChevronDownIcon
              className={
                "size-3.5 transition " + (bulkOpen ? "rotate-180" : "")
              }
            />
            Tempel banyak baris sekaligus
          </button>

          {bulkOpen && (
            <div className="mt-1 space-y-2 pb-2">
              <Textarea
                rows={4}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={"Satu baris jadi satu item, mis.\nCetak tulisan nama\nSiapkan balon chrome"}
                aria-label="Daftar item persiapan"
                className="text-sm"
              />
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="min-h-10"
                  onClick={() => void handleBulkAdd()}
                  disabled={bulkBusy || !bulkText.trim()}
                >
                  {bulkBusy ? "Menambahkan…" : "Tambah ke Persiapan"}
                </Button>
                <p className="text-[11px] text-muted-foreground">
                  Awalan - atau • otomatis dibuang.
                </p>
              </div>
              {bulkNote && (
                <p className="text-xs text-muted-foreground">{bulkNote}</p>
              )}
            </div>
          )}
        </div>
      </Card>

      <div className="mb-2 flex items-center gap-1.5 overflow-x-auto pb-1">
        {filters.map((item) => {
          const active = filter === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setFilter(item.key);
                collapse();
              }}
              aria-pressed={active}
              className={
                "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition " +
                (active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground")
              }
            >
              {item.label}
              <span
                className={
                  "tabular-nums " +
                  (active ? "text-primary-foreground/75" : "text-muted-foreground")
                }
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      <Card className="overflow-hidden">
        {visibleRows.length === 0 ? (
          <div className="px-5 py-10 text-center">
            {rows.length === 0 ? (
              <>
                <p className="text-sm font-medium text-foreground">
                  Belum ada item persiapan
                </p>
                <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                  Tambahkan dari kolom di atas, atau tempel daftar dari catatan.
                  Checklist dari paket biasanya dibuat otomatis saat DP
                  diterima.
                </p>
              </>
            ) : filter === "need_order" ? (
              <>
                <p className="text-sm font-medium text-foreground">
                  Tidak ada item yang perlu dipesan
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Semua bahan sudah siap, atau belum ada yang ditandai perlu
                  pesan.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3 min-h-10"
                  onClick={() => setFilter("all")}
                >
                  Lihat semua item
                </Button>
              </>
            ) : filter === "open" ? (
              <>
                <p className="text-sm font-medium text-emerald-700">
                  Semua item sudah selesai
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Lihat daftar selesai untuk memeriksa ulang atau membatalkan
                  centang.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3 min-h-10"
                  onClick={() => setFilter("done")}
                >
                  Lihat yang selesai
                </Button>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Tidak ada item pada filter ini.
              </p>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {visibleRows.map((row) => {
              const isBusy = busyId === row.id;
              const isDone = row.status === "done";
              const isExpanded = expandedId === row.id;
              const meta = statusMeta[row.status];
              const checkboxId = `prep-${row.id}`;
              const noteDraft = noteDrafts[row.id];

              return (
                <li key={row.id} className={isBusy ? "opacity-60" : undefined}>
                  <div className="flex items-start gap-3 p-3.5">
                    <Checkbox
                      id={checkboxId}
                      checked={isDone}
                      disabled={isBusy}
                      onCheckedChange={() => void toggleDone(row)}
                      aria-label={
                        isDone
                          ? `Batalkan ${row.label}`
                          : `Tandai selesai ${row.label}`
                      }
                      className="mt-0.5 size-5 rounded-md"
                    />

                    <label
                      htmlFor={checkboxId}
                      className="min-w-0 flex-1 cursor-pointer select-none"
                    >
                      <p
                        className={
                          "text-[15px] leading-snug " +
                          (isDone
                            ? "text-muted-foreground line-through"
                            : "font-medium text-foreground")
                        }
                      >
                        {row.label}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        {row.note && (
                          <span className="max-w-full truncate text-xs text-muted-foreground">
                            {row.note}
                          </span>
                        )}
                      </div>
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        if (isExpanded) {
                          collapse();
                        } else {
                          setExpandedId(row.id);
                          setEditingLabelId(null);
                        }
                      }}
                      aria-expanded={isExpanded}
                      aria-controls={`prep-detail-${row.id}`}
                      aria-label={
                        isExpanded
                          ? `Tutup detail ${row.label}`
                          : `Buka detail ${row.label}`
                      }
                      className="-mr-1.5 flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground active:scale-95"
                    >
                      {isExpanded ? (
                        <ChevronUpIcon className="size-4" />
                      ) : (
                        <ChevronDownIcon className="size-4" />
                      )}
                    </button>
                  </div>

                  {isExpanded && (
                    <div
                      id={`prep-detail-${row.id}`}
                      className="space-y-3 border-t border-border bg-muted/20 px-3.5 py-3"
                    >
                      {!isDone && (
                        <div>
                          <p className="mb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                            Status
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {statusActions(row.status).map((action) => (
                              <Button
                                key={action.status}
                                type="button"
                                variant="outline"
                                size="sm"
                                className="min-h-10"
                                disabled={isBusy}
                                onClick={() => void setStatus(row, action.status)}
                              >
                                {action.label}
                              </Button>
                            ))}
                            {row.status !== "pending" && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="min-h-10"
                                disabled={isBusy}
                                onClick={() => void setStatus(row, "pending")}
                              >
                                Reset
                              </Button>
                            )}
                          </div>
                        </div>
                      )}

                      <div>
                        <label
                          htmlFor={`prep-note-${row.id}`}
                          className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
                        >
                          Catatan
                        </label>
                        <Input
                          id={`prep-note-${row.id}`}
                          type="text"
                          placeholder="mis. kurang 2 balon, cetak ulang nama"
                          maxLength={500}
                          value={noteDraft ?? row.note ?? ""}
                          disabled={isBusy}
                          onChange={(e) =>
                            setNoteDrafts((current) => ({
                              ...current,
                              [row.id]: e.target.value,
                            }))
                          }
                          onBlur={(e) => saveNote(row, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") e.currentTarget.blur();
                          }}
                          className="h-10"
                        />
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          Catatan tersimpan otomatis.
                        </p>
                      </div>

                      {editingLabelId === row.id && (
                        <div>
                          <label
                            htmlFor={`prep-label-${row.id}`}
                            className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
                          >
                            Nama item
                          </label>
                          <div className="flex gap-2">
                            <Input
                              ref={renameRef}
                              id={`prep-label-${row.id}`}
                              type="text"
                              value={labelDraft}
                              maxLength={200}
                              disabled={isBusy}
                              onChange={(e) => setLabelDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  void saveLabel(row);
                                }
                                if (e.key === "Escape") {
                                  setEditingLabelId(null);
                                }
                              }}
                              className="h-10 flex-1"
                            />
                            <Button
                              type="button"
                              className="h-10 shrink-0"
                              disabled={isBusy || !labelDraft.trim()}
                              onClick={() => void saveLabel(row)}
                            >
                              Simpan
                            </Button>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startRename(row)}
                            disabled={isBusy}
                            className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground transition hover:bg-background hover:text-foreground disabled:opacity-50"
                          >
                            <PencilIcon className="size-3.5" />
                            Ubah nama
                          </button>
                          {row.completed_at && (
                            <span className="text-[11px] text-muted-foreground">
                              Selesai {formatDateTime(row.completed_at)}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setConfirmRow(row)}
                          disabled={isBusy}
                          className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs font-medium text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
                        >
                          <TrashIcon className="size-3.5" />
                          Hapus
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <ConfirmModal
        open={confirmRow !== null}
        title={confirmRow ? `Hapus "${confirmRow.label}"?` : ""}
        description="Item dihapus dari checklist persiapan acara ini. Tindakan ini tidak dapat dibatalkan."
        busy={deleting}
        onConfirm={() => void performDelete()}
        onClose={() => setConfirmRow(null)}
      >
        <p className="text-muted-foreground">
          Status proyek dihitung ulang setelah item dihapus.
        </p>
      </ConfirmModal>
    </div>
  );
}
