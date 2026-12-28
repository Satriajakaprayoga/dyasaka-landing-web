"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ChecklistPhase, ProductChecklistTemplate } from "@/lib/types";
import { phaseOrder, phaseTitles } from "@/lib/checklist-phases";
import { Card } from "./ui";
import ConfirmModal from "./ConfirmModal";
import { PencilIcon, PlusIcon, TrashIcon } from "./icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ClipboardList as ClipboardListIcon,
  ListPlus as ListPlusIcon,
} from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldLabel } from "@/components/ui/field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

type Props = {
  productId: string;
  templates: ProductChecklistTemplate[];
};

/** Display order: each top-level template followed by its sub-items. */
function orderTemplateRows(
  rows: ProductChecklistTemplate[],
): { row: ProductChecklistTemplate; depth: number }[] {
  const roots = rows.filter(
    (row) =>
      row.parent_id === null || !rows.some((p) => p.id === row.parent_id),
  );
  const ordered: { row: ProductChecklistTemplate; depth: number }[] = [];
  for (const root of roots) {
    ordered.push({ row: root, depth: 0 });
    for (const child of rows.filter((row) => row.parent_id === root.id)) {
      ordered.push({ row: child, depth: 1 });
    }
  }
  return ordered;
}

/**
 * Baris checklist bawaan paket. Disalin ke checklist booking baru saat
 * DP diterima; booking yang sudah berjalan tidak diubah.
 */
export default function ChecklistTemplatePanel({ productId, templates }: Props) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [phase, setPhase] = useState<ChecklistPhase>("stock_check");
  const [parentId, setParentId] = useState("");
  const [label, setLabel] = useState("");
  const [editingRow, setEditingRow] =
    useState<ProductChecklistTemplate | null>(null);
  const [editPhase, setEditPhase] = useState<ChecklistPhase>("stock_check");
  const [editLabel, setEditLabel] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRow, setConfirmRow] = useState<ProductChecklistTemplate | null>(
    null,
  );
  const [bulkCreating, setBulkCreating] = useState(false);
  const [bulkPhase, setBulkPhase] = useState<ChecklistPhase>("stock_check");
  const [bulkText, setBulkText] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkNote, setBulkNote] = useState<string | null>(null);

  const grouped = phaseOrder
    .map((key) => ({
      phase: key,
      rows: orderTemplateRows(
        templates
          .filter((t) => t.phase === key)
          .sort((a, b) => a.sort_order - b.sort_order),
      ),
    }))
    .filter((group) => group.rows.length > 0);

  // Only top-level rows in the selected phase can become a parent.
  const parentOptions = templates
    .filter((t) => t.phase === phase && !t.parent_id)
    .sort((a, b) => a.sort_order - b.sort_order);

  function openCreate() {
    setPhase("stock_check");
    setParentId("");
    setLabel("");
    setError(null);
    setBulkCreating(false);
    setEditingRow(null);
    setCreating(true);
  }

  function openBulk() {
    setError(null);
    setBulkError(null);
    setBulkNote(null);
    setCreating(false);
    setEditingRow(null);
    setBulkCreating(true);
  }

  function openEdit(row: ProductChecklistTemplate) {
    setCreating(false);
    setBulkCreating(false);
    setEditingRow(row);
    setEditPhase(row.phase);
    setEditLabel(row.label);
    setEditError(null);
  }

  async function handleEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRow || !editLabel.trim()) return;

    setBusy(true);
    setEditError(null);

    const res = await fetch("/api/admin/product-checklist-templates", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: editingRow.id,
        label: editLabel,
        ...(editingRow.parent_id ? {} : { phase: editPhase }),
      }),
    });
    setBusy(false);

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setEditError(body.error ?? "Gagal menyimpan template");
      return;
    }

    setEditingRow(null);
    router.refresh();
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim()) return;

    setBusy(true);
    setError(null);

    const res = await fetch("/api/admin/product-checklist-templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        product_id: productId,
        phase,
        label,
        parent_id: parentId || null,
      }),
    });
    setBusy(false);

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body.error ?? "Gagal menambah template");
      return;
    }

    setLabel("");
    setCreating(false);
    router.refresh();
  }

  /** One non-empty line = one top-level row in the chosen phase. Lines
   *  that already exist there (case-insensitive) are skipped. */
  async function handleBulkAdd(e: React.FormEvent) {
    e.preventDefault();
    const lines = bulkText
      .split("\n")
      .map((line) => line.replace(/^\s*[-*•]\s*/, "").trim().slice(0, 200))
      .filter(Boolean);
    if (lines.length === 0) return;

    const existing = new Set(
      templates
        .filter((t) => t.phase === bulkPhase)
        .map((t) => t.label.trim().toLowerCase()),
    );
    const seen = new Set<string>();
    const labels: string[] = [];
    for (const label of lines) {
      const key = label.toLowerCase();
      if (existing.has(key) || seen.has(key)) continue;
      seen.add(key);
      labels.push(label);
    }

    if (labels.length === 0) {
      setBulkError(null);
      setBulkNote(
        `Semua baris sudah ada di fase ${phaseTitles[bulkPhase]}.`,
      );
      return;
    }

    setBulkBusy(true);
    setBulkError(null);
    setBulkNote(null);

    let added = 0;
    try {
      for (const label of labels) {
        const res = await fetch("/api/admin/product-checklist-templates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            product_id: productId,
            phase: bulkPhase,
            label,
          }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error ?? "Gagal menambah baris");
        }
        added++;
      }

      const skipped = lines.length - labels.length;
      setBulkText("");
      setBulkNote(
        `${added} baris ditambahkan ke ${phaseTitles[bulkPhase]}.` +
          (skipped > 0
            ? ` ${skipped} baris dilewati karena sudah ada.`
            : ""),
      );
      router.refresh();
    } catch (err) {
      if (added > 0) router.refresh();
      setBulkError(
        (err instanceof Error ? err.message : "Gagal menambah baris") +
          (added > 0 ? ` ${added} baris sudah tersimpan.` : ""),
      );
    } finally {
      setBulkBusy(false);
    }
  }

  async function performDelete() {
    if (!confirmRow) return;

    setBusy(true);
    setError(null);

    const res = await fetch(
      `/api/admin/product-checklist-templates?id=${confirmRow.id}`,
      { method: "DELETE" },
    );

    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setConfirmRow(null);
      setBusy(false);
      setError(body.error ?? "Gagal menghapus template");
      return;
    }

    setConfirmRow(null);
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-pink-500/10 text-pink-600 dark:text-pink-400">
            <ClipboardListIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold tracking-tight text-foreground">
                Template Checklist
              </h2>
              <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">
                {templates.length} baris
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              Baris yang otomatis masuk checklist booking saat DP diterima —
              misalnya tulisan, nama, dan foto untuk paket aqiqah. Booking yang
              sudah berjalan tidak berubah.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={openBulk}>
            <ListPlusIcon className="h-4 w-4" />
            Input Massal
          </Button>
          <Button type="button" onClick={openCreate}>
            <PlusIcon className="h-4 w-4" />
            Tambah Baris
          </Button>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      {grouped.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border bg-muted/20 px-4 py-10 text-center">
          <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <ClipboardListIcon className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-medium text-foreground">
              Belum ada template checklist
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Tambahkan item produksi seperti tulisan, nama, atau foto.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={openCreate}>
            <PlusIcon className="h-4 w-4" />
            Tambah Baris Pertama
          </Button>
        </div>
      ) : (
        grouped.map((group) => (
          <Card key={group.phase} className="overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-2">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {phaseTitles[group.phase]}
              </p>
              <span className="rounded-full bg-background px-2 py-0.5 text-[11px] tabular-nums text-muted-foreground">
                {group.rows.length} baris
              </span>
            </div>
            <ul className="divide-y divide-border">
              {group.rows.map(({ row, depth }) => (
                <li
                  key={row.id}
                  className={
                    depth > 0
                      ? "flex items-center justify-between gap-3 border-l-2 border-pink-500/30 bg-muted/20 px-4 py-2.5 pl-6"
                      : "flex items-center justify-between gap-3 px-4 py-2.5"
                  }
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {depth > 0 && (
                      <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                        Sub-item
                      </span>
                    )}
                    <span className="min-w-0 truncate text-sm text-foreground">
                      {row.label}
                    </span>
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => openEdit(row)}
                      disabled={busy}
                      title="Ubah template"
                      aria-label={`Ubah ${row.label}`}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <PencilIcon className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setConfirmRow(row)}
                      disabled={busy}
                      title="Hapus template"
                      aria-label="Hapus template"
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <TrashIcon className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        ))
      )}

      <Dialog
        open={creating}
        onOpenChange={(open) => {
          if (!open) setCreating(false);
        }}
      >
        <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Tambah Baris Checklist</DialogTitle>
            <DialogDescription>
              Tambahkan baris yang otomatis masuk checklist booking baru.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAdd} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
              <Field>
                <FieldLabel htmlFor="template-phase">Fase</FieldLabel>
                <select
                  id="template-phase"
                  value={phase}
                  onChange={(e) => {
                    setPhase(e.target.value as ChecklistPhase);
                    setParentId("");
                  }}
                  className={selectClass}
                >
                  {phaseOrder.map((key) => (
                    <option key={key} value={key}>
                      {phaseTitles[key]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="template-label">Baris checklist</FieldLabel>
                <Input
                  id="template-label"
                  type="text"
                  required
                  maxLength={200}
                  placeholder="mis. Cetak foto anak"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
              </Field>
            </div>
            {parentOptions.length > 0 && (
              <Field>
                <FieldLabel htmlFor="template-parent">
                  Induk (opsional)
                </FieldLabel>
                <select
                  id="template-parent"
                  value={parentId}
                  onChange={(e) => setParentId(e.target.value)}
                  className={selectClass}
                >
                  <option value="">Baris utama (tanpa induk)</option>
                  {parentOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-muted-foreground">
                  Pilih induk untuk menjadikan baris ini sub-item.
                </p>
              </Field>
            )}
            <p className="text-xs text-muted-foreground">
              Item produksi sebaiknya di fase <strong>Persiapan</strong> supaya
              status Disiapkan → Sudah dicetak → Selesai bisa dipakai.
            </p>
            {error && (
              <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setCreating(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={busy || !label.trim()}>
                {busy ? "Menyimpan…" : "Tambah"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={bulkCreating}
        onOpenChange={(open) => {
          if (!open) setBulkCreating(false);
        }}
      >
        <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Input Massal Checklist</DialogTitle>
            <DialogDescription>
              Tempel banyak baris sekaligus — satu baris menjadi satu item
              checklist. Baris yang sudah ada di fase ini dilewati.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleBulkAdd} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
              <Field>
                <FieldLabel htmlFor="bulk-phase">Fase</FieldLabel>
                <select
                  id="bulk-phase"
                  value={bulkPhase}
                  onChange={(e) =>
                    setBulkPhase(e.target.value as ChecklistPhase)
                  }
                  className={selectClass}
                >
                  {phaseOrder.map((key) => (
                    <option key={key} value={key}>
                      {phaseTitles[key]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field>
                <FieldLabel htmlFor="bulk-labels">
                  Baris checklist
                </FieldLabel>
                <Textarea
                  id="bulk-labels"
                  rows={6}
                  value={bulkText}
                  placeholder={"Nama & tanggal lahir\nCetak foto\nSiapkan dekorasi"}
                  onChange={(e) => setBulkText(e.target.value)}
                />
              </Field>
            </div>
            {bulkError && (
              <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {bulkError}
              </p>
            )}
            {bulkNote && (
              <p className="text-xs font-medium text-pink-600 dark:text-pink-400">
                {bulkNote}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setBulkCreating(false)}
              >
                Tutup
              </Button>
              <Button type="submit" disabled={bulkBusy || !bulkText.trim()}>
                {bulkBusy ? "Menyimpan…" : "Tambah Semua"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={editingRow !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEditingRow(null);
            setEditError(null);
          }
        }}
      >
        <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Ubah Template Checklist</DialogTitle>
            <DialogDescription>
              Perubahan hanya berlaku untuk booking baru.
            </DialogDescription>
          </DialogHeader>
          {editingRow && (
            <form onSubmit={handleEdit} className="space-y-3">
              <Field>
                <FieldLabel htmlFor="edit-template-phase">Fase</FieldLabel>
                <select
                  id="edit-template-phase"
                  value={editPhase}
                  disabled={Boolean(editingRow.parent_id)}
                  onChange={(e) => setEditPhase(e.target.value as ChecklistPhase)}
                  className={selectClass}
                >
                  {phaseOrder.map((key) => (
                    <option key={key} value={key}>
                      {phaseTitles[key]}
                    </option>
                  ))}
                </select>
                {editingRow.parent_id && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Fase sub-item mengikuti induknya.
                  </p>
                )}
              </Field>
              <Field>
                <FieldLabel htmlFor="edit-template-label">
                  Baris checklist
                </FieldLabel>
                <Input
                  id="edit-template-label"
                  type="text"
                  required
                  maxLength={200}
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                />
              </Field>
              {editError && (
                <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {editError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setEditingRow(null)}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={busy || !editLabel.trim()}>
                  {busy ? "Menyimpan…" : "Simpan Perubahan"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmModal
        open={confirmRow !== null}
        title={confirmRow ? `Hapus template "${confirmRow.label}"?` : ""}
        description={
          confirmRow &&
          templates.some((row) => row.parent_id === confirmRow.id)
            ? "Booking yang sudah ada tidak berubah. Baris ini beserta sub-item-nya berhenti disalin ke booking baru."
            : "Booking yang sudah ada tidak berubah. Baris ini hanya berhenti disalin ke booking baru."
        }
        busy={busy}
        onConfirm={performDelete}
        onClose={() => setConfirmRow(null)}
      />
    </div>
  );
}
