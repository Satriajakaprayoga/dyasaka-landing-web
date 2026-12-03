"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ChecklistPhase, ProductChecklistTemplate } from "@/lib/types";
import { phaseOrder, phaseTitles } from "@/lib/checklist-phases";
import { Card } from "./ui";
import ConfirmModal from "./ConfirmModal";
import { PlusIcon, TrashIcon, XIcon } from "./icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

type Props = {
  productId: string;
  templates: ProductChecklistTemplate[];
};

/**
 * Baris checklist bawaan paket. Disalin ke checklist booking baru saat
 * DP diterima; booking yang sudah berjalan tidak diubah.
 */
export default function ChecklistTemplatePanel({ productId, templates }: Props) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [phase, setPhase] = useState<ChecklistPhase>("stock_check");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmRow, setConfirmRow] = useState<ProductChecklistTemplate | null>(
    null,
  );

  const grouped = phaseOrder
    .map((key) => ({
      phase: key,
      rows: templates
        .filter((t) => t.phase === key)
        .sort((a, b) => a.sort_order - b.sort_order),
    }))
    .filter((group) => group.rows.length > 0);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim()) return;

    setBusy(true);
    setError(null);

    const res = await fetch("/api/admin/product-checklist-templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ product_id: productId, phase, label }),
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
        <div>
          <h2 className="text-lg font-semibold text-foreground">
            Template Checklist
          </h2>
          <p className="text-sm text-muted-foreground">
            Baris yang otomatis masuk checklist booking saat DP diterima —
            misalnya tulisan, nama, dan foto untuk paket aqiqah. Booking yang
            sudah berjalan tidak berubah.
          </p>
        </div>
        {!creating && (
          <Button type="button" onClick={() => setCreating(true)}>
            <PlusIcon className="h-4 w-4" />
            Tambah Baris
          </Button>
        )}
      </div>

      {error && (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      {creating && (
        <Card className="p-4">
          <form onSubmit={handleAdd} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
              <Field>
                <FieldLabel htmlFor="template-phase">Fase</FieldLabel>
                <select
                  id="template-phase"
                  value={phase}
                  onChange={(e) => setPhase(e.target.value as ChecklistPhase)}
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
            <p className="text-xs text-muted-foreground">
              Item produksi sebaiknya di fase <strong>Persiapan</strong> supaya
              status Disiapkan → Sudah dicetak → Selesai bisa dipakai.
            </p>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Tutup form"
                onClick={() => setCreating(false)}
              >
                <XIcon className="h-4 w-4" />
              </Button>
              <Button type="submit" disabled={busy || !label.trim()}>
                {busy ? "Menyimpan…" : "Tambah"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {grouped.length === 0 && !creating ? (
        <Card>
          <div className="py-10 text-center text-sm text-muted-foreground">
            Belum ada template. Tambahkan item produksi seperti tulisan, nama,
            atau foto.
          </div>
        </Card>
      ) : (
        grouped.map((group) => (
          <Card key={group.phase} className="overflow-hidden">
            <div className="border-b border-border bg-muted/40 px-4 py-2">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {phaseTitles[group.phase]}
              </p>
            </div>
            <ul className="divide-y divide-border">
              {group.rows.map((row) => (
                <li
                  key={row.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5"
                >
                  <span className="min-w-0 truncate text-sm text-foreground">
                    {row.label}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setConfirmRow(row)}
                    disabled={busy}
                    title="Hapus template"
                    aria-label="Hapus template"
                    className="shrink-0 text-muted-foreground hover:text-destructive"
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        ))
      )}

      <ConfirmModal
        open={confirmRow !== null}
        title={confirmRow ? `Hapus template "${confirmRow.label}"?` : ""}
        description="Booking yang sudah ada tidak berubah. Baris ini hanya berhenti disalin ke booking baru."
        busy={busy}
        onConfirm={performDelete}
        onClose={() => setConfirmRow(null)}
      />
    </div>
  );
}
