"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ChecklistStatus, ProjectStatus } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Badge,
  Card,
  EmptyState,
  ProjectStatusBadge,
  formatDate,
  formatDateTime,
} from "./ui";
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ExternalLinkIcon,
} from "./icons";

export type PrepBooking = {
  id: string;
  customer_name: string;
  celebrant_name: string | null;
  event_date: string;
  installation_date: string;
  event_address: string;
  theme: string | null;
  project_status: ProjectStatus;
  dp_received_at: string | null;
  product_name: string | null;
  // Design reference (product cover or uploaded model) and the built
  // result photo, so the crew prepares the right design.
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

type Props = {
  booking: PrepBooking;
  rows: PrepRow[];
  /** Staff uses the assignment-checked fieldwork RPC; admin the normal API. */
  mode: "staff" | "admin";
};

function statusMeta(status: ChecklistStatus): {
  label: string;
  tone: "green" | "blue" | "amber" | "red" | "gray";
} {
  if (status === "done") return { label: "Selesai", tone: "green" };
  if (status === "in_stock") return { label: "Disiapkan", tone: "blue" };
  if (status === "printed") return { label: "Sudah dicetak", tone: "blue" };
  if (status === "need_order") return { label: "Perlu pesan", tone: "red" };
  return { label: "Menunggu", tone: "gray" };
}

/**
 * Phone-first preparation checklist. Rows stay compact like a task list:
 * tap the label or checkbox to finish, expand the chevron only when a
 * note or an intermediate status (perlu pesan / stok tiba) is needed.
 */
export default function PreparationChecklistView({
  booking,
  rows,
  mode,
}: Props) {
  const router = useRouter();
  const [localRows, setLocalRows] = useState(rows);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // 'product' bookings keep the reference on the product cover.
  const designReference =
    booking.design_source === "custom"
      ? booking.design_reference_url ?? null
      : booking.product_design_url ?? booking.design_reference_url ?? null;
  const designResult = booking.design_result_url ?? null;

  const done = localRows.filter((row) => row.status === "done").length;
  const total = localRows.length;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  const allDone = total > 0 && done === total;

  async function patchRow(
    row: PrepRow,
    patch: { status?: ChecklistStatus; note?: string },
  ) {
    setBusyId(row.id);
    setError(null);

    const res =
      mode === "staff"
        ? await fetch("/api/admin/fieldwork", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "checklist-status",
              id: row.id,
              status: patch.status ?? row.status,
              ...(patch.note !== undefined ? { note: patch.note } : {}),
            }),
          })
        : await fetch("/api/admin/checklist-items", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: row.id,
              ...(patch.status !== undefined ? { status: patch.status } : {}),
              ...(patch.note !== undefined ? { note: patch.note } : {}),
            }),
          });

    const data = await res.json().catch(() => ({}));
    setBusyId(null);

    if (!res.ok) {
      setError(data.error ?? "Gagal menyimpan perubahan.");
      return false;
    }

    setLocalRows((current) =>
      current.map((item) => {
        if (item.id !== row.id) return item;
        const status = patch.status ?? item.status;
        return {
          ...item,
          status,
          note: patch.note !== undefined ? patch.note || null : item.note,
          completed_at:
            patch.status === undefined
              ? item.completed_at
              : status === "done"
                ? item.completed_at ?? new Date().toISOString()
                : null,
        };
      }),
    );

    // The database trigger may advance project_status; refresh so the
    // badge and progress stay truthful.
    router.refresh();
    return true;
  }

  async function toggleDone(row: PrepRow) {
    const ok = await patchRow(row, {
      status: row.status === "done" ? "pending" : "done",
    });
    if (!ok) return;
    if (row.status !== "done") setExpandedId(null);
  }

  async function setStatus(row: PrepRow, status: ChecklistStatus) {
    const ok = await patchRow(row, { status });
    if (!ok) return;
    if (status === "done") setExpandedId(null);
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

  return (
    <div className="mx-auto max-w-2xl pb-8">
      <div className="mb-4 flex items-center justify-between gap-3">
        <Link
          href="/admin/fieldwork"
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-foreground"
        >
          <ArrowLeftIcon className="size-4" />
          Kerja Lapangan
        </Link>
        <Link
          href={`/admin/projects/${booking.id}`}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted-foreground transition hover:text-foreground"
        >
          Semua fase
          <ExternalLinkIcon className="size-3.5" />
        </Link>
      </div>

      <div className="mb-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold text-foreground">
            {booking.customer_name}
          </h1>
          <ProjectStatusBadge status={booking.project_status} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {booking.product_name ?? "Booking custom"}
          {booking.celebrant_name ? ` · Untuk ${booking.celebrant_name}` : ""} ·{" "}
          {formatDate(booking.event_date)}
        </p>
        <p className="text-xs text-muted-foreground">
          Instalasi {formatDate(booking.installation_date)}
        </p>
      </div>

      <Card className="mb-4 overflow-hidden">
        <div className="flex flex-col gap-3 p-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-foreground">
                Persiapan acara
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {done} dari {total} item selesai
              </p>
            </div>
            <p className="text-xl font-semibold tabular-nums text-foreground">
              {percent}%
            </p>
          </div>
          <Progress
            value={percent}
            aria-label={`Persiapan ${percent}%`}
            className={
              "h-2 " +
              (allDone ? "[&>[data-slot=progress-indicator]]:bg-emerald-600" : "")
            }
          />
          {allDone ? (
            <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700 dark:text-emerald-400">
              <CheckIcon className="size-4" />
              Persiapan selesai. Status proyek ikut diperbarui otomatis.
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">
              Status proyek diperbarui otomatis dari checklist ini — tidak perlu
              diubah manual.
            </p>
          )}
        </div>
        <p className="border-t border-border bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
          {booking.event_address}
        </p>
      </Card>

      {(designReference || designResult) && (
        <Card className="mb-4 p-4">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">Desain</h2>
            <span className="text-xs text-muted-foreground">
              {booking.design_source === "custom"
                ? "Model upload"
                : booking.design_source === "product"
                  ? "Sesuai produk"
                  : "Referensi"}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {designReference && (
              <figure>
                <a
                  href={designReference}
                  target="_blank"
                  rel="noreferrer"
                  className="block overflow-hidden rounded-lg border border-border bg-muted"
                >
                  <img
                    src={designReference}
                    alt="Model desain acara"
                    className="h-32 w-full object-cover"
                  />
                </a>
                <figcaption className="mt-1.5 text-xs text-muted-foreground">
                  Model desain
                </figcaption>
              </figure>
            )}
            {designResult && (
              <figure>
                <a
                  href={designResult}
                  target="_blank"
                  rel="noreferrer"
                  className="block overflow-hidden rounded-lg border border-border bg-muted"
                >
                  <img
                    src={designResult}
                    alt="Foto hasil desain"
                    className="h-32 w-full object-cover"
                  />
                </a>
                <figcaption className="mt-1.5 text-xs text-muted-foreground">
                  Hasil desain
                </figcaption>
              </figure>
            )}
          </div>
        </Card>
      )}

      {error && (
        <p
          role="alert"
          className="mb-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      {localRows.length === 0 ? (
        <Card>
          <EmptyState
            title="Belum ada baris persiapan"
            subtitle="Checklist dibuat otomatis saat persiapan dimulai. Jika persiapan sudah dimulai tetapi kosong, buka halaman booking untuk menambah baris."
          />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Daftar persiapan
            </p>
            <p className="text-xs text-muted-foreground">
              Ketuk item untuk menandai selesai
            </p>
          </div>
          <ul className="divide-y divide-border">
            {localRows.map((row) => {
              const isBusy = busyId === row.id;
              const isDone = row.status === "done";
              const isExpanded = expandedId === row.id;
              const noteDraft = noteDrafts[row.id];
              const meta = statusMeta(row.status);
              const checkboxId = `prep-${row.id}`;

              return (
                <li key={row.id} className={isBusy ? "opacity-60" : undefined}>
                  <div className="flex items-start gap-3 p-3.5 sm:p-4">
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
                        {row.completed_at && (
                          <span className="text-[11px] text-muted-foreground">
                            {formatDateTime(row.completed_at)}
                          </span>
                        )}
                        {row.note && (
                          <span className="min-w-0 truncate text-xs text-muted-foreground">
                            {row.note}
                          </span>
                        )}
                      </div>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedId((prev) =>
                          prev === row.id ? null : row.id,
                        )
                      }
                      aria-expanded={isExpanded}
                      aria-controls={`prep-detail-${row.id}`}
                      aria-label={
                        isExpanded
                          ? `Tutup detail ${row.label}`
                          : `Buka detail ${row.label}`
                      }
                      className="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground"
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
                      className="flex flex-col gap-3 border-t border-border bg-muted/20 px-3.5 py-3 sm:px-4"
                    >
                      <div>
                        <label
                          htmlFor={`prep-note-${row.id}`}
                          className="mb-1 block text-xs font-medium text-muted-foreground"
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
                        />
                        <p className="mt-1 text-[11px] text-muted-foreground">
                          Catatan tersimpan otomatis.
                        </p>
                      </div>

                      {!isDone && (
                        <div className="flex flex-wrap gap-2">
                          {row.status === "pending" && (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="min-h-10"
                                disabled={isBusy}
                                onClick={() => void setStatus(row, "in_stock")}
                              >
                                Stok siap
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="min-h-10"
                                disabled={isBusy}
                                onClick={() =>
                                  void setStatus(row, "need_order")
                                }
                              >
                                Perlu pesan
                              </Button>
                            </>
                          )}
                          {row.status === "need_order" && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="min-h-10"
                              disabled={isBusy}
                              onClick={() => void setStatus(row, "in_stock")}
                            >
                              Stok tiba
                            </Button>
                          )}
                          {row.status === "in_stock" && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="min-h-10"
                              disabled={isBusy}
                              onClick={() => void setStatus(row, "printed")}
                            >
                              Sudah dicetak
                            </Button>
                          )}
                          {row.status !== "pending" && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="min-h-10"
                              disabled={isBusy}
                              onClick={() => void setStatus(row, "pending")}
                            >
                              Reset status
                            </Button>
                          )}
                        </div>
                      )}

                      {isDone && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="min-h-10 self-start"
                          disabled={isBusy}
                          onClick={() => void setStatus(row, "pending")}
                        >
                          Batalkan centang
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
