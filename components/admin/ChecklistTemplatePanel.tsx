"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ChecklistPhase, ProductChecklistTemplate } from "@/lib/types";
import { phaseOrder, phaseTitles } from "@/lib/checklist-phases";
import { Card, btnPrimary, btnSecondary, inputClass, labelClass } from "./ui";
import ConfirmModal from "./ConfirmModal";
import { PlusIcon, TrashIcon, XIcon } from "./icons";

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
          <h2 className="text-lg font-semibold text-gray-900">
            Template Checklist
          </h2>
          <p className="text-sm text-gray-500">
            Baris yang otomatis masuk checklist booking saat DP diterima —
            misalnya tulisan, nama, dan foto untuk paket aqiqah. Booking yang
            sudah berjalan tidak berubah.
          </p>
        </div>
        {!creating && (
          <button
            type="button"
            onClick={() => setCreating(true)}
            className={btnPrimary}
          >
            <PlusIcon className="h-4 w-4" />
            Tambah Baris
          </button>
        )}
      </div>

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">
          {error}
        </p>
      )}

      {creating && (
        <Card className="p-4">
          <form onSubmit={handleAdd} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[180px_1fr]">
              <div>
                <label htmlFor="template-phase" className={labelClass}>
                  Fase
                </label>
                <select
                  id="template-phase"
                  value={phase}
                  onChange={(e) => setPhase(e.target.value as ChecklistPhase)}
                  className={inputClass}
                >
                  {phaseOrder.map((key) => (
                    <option key={key} value={key}>
                      {phaseTitles[key]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="template-label" className={labelClass}>
                  Baris checklist
                </label>
                <input
                  id="template-label"
                  type="text"
                  required
                  maxLength={200}
                  placeholder="mis. Cetak foto anak"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
            <p className="text-xs text-gray-400">
              Item produksi sebaiknya di fase <strong>Persiapan</strong> supaya
              status Disiapkan → Sudah dicetak → Selesai bisa dipakai.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className={btnSecondary}
              >
                <XIcon className="h-4 w-4" />
              </button>
              <button
                type="submit"
                disabled={busy || !label.trim()}
                className={btnPrimary}
              >
                {busy ? "Menyimpan…" : "Tambah"}
              </button>
            </div>
          </form>
        </Card>
      )}

      {grouped.length === 0 && !creating ? (
        <Card>
          <div className="py-10 text-center text-sm text-gray-500">
            Belum ada template. Tambahkan item produksi seperti tulisan, nama,
            atau foto.
          </div>
        </Card>
      ) : (
        grouped.map((group) => (
          <Card key={group.phase} className="overflow-hidden">
            <div className="border-b border-gray-100 bg-gray-50 px-4 py-2">
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                {phaseTitles[group.phase]}
              </p>
            </div>
            <ul className="divide-y divide-gray-100">
              {group.rows.map((row) => (
                <li
                  key={row.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5"
                >
                  <span className="min-w-0 truncate text-sm text-gray-900">
                    {row.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfirmRow(row)}
                    disabled={busy}
                    title="Hapus template"
                    className="shrink-0 rounded-lg px-1.5 py-1 text-gray-300 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                  </button>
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
