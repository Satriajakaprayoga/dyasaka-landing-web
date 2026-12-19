"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type {
  ItemPriceHistory,
  ItemVariant,
  StockMovement,
  StockMovementType,
} from "@/lib/types";
import { supabase } from "@/lib/supabase";
import { ITEM_IMAGE_BUCKET, itemImagePath } from "@/lib/item-image";
import { formatStockWithUnit } from "@/lib/units";
import { Card, formatDateTime, formatRupiah } from "./ui";
import ConfirmModal, {
  ImpactBookingList,
  ImpactProductList,
  type ImpactBookingRef,
  type ImpactProductRef,
} from "./ConfirmModal";
import { PackageIcon, PencilIcon, PlusIcon, TrashIcon } from "./icons";
import ItemImageField from "./ItemImageField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Impact = {
  blocked: boolean;
  lines: { text: string; danger: boolean }[];
  bookingRefs: ImpactBookingRef[];
  productRefs: ImpactProductRef[];
};

const movementTypeLabels: Record<StockMovementType, string> = {
  restock: "Restock",
  usage: "Pemakaian",
  damaged: "Rusak",
  lost: "Hilang",
  adjustment: "Penyesuaian",
  purchased: "Pembelian",
  production: "Produksi",
  write_off: "Penghapusan/upgrade",
};

const movementTypeOrder: StockMovementType[] = [
  "restock",
  "purchased",
  "usage",
  "damaged",
  "lost",
  "adjustment",
];

function quantityHint(type: StockMovementType) {
  if (type === "restock" || type === "purchased") return "positif (+)";
  if (type === "usage" || type === "damaged" || type === "lost")
    return "negatif (−)";
  return "positif atau negatif (+/−)";
}

function isLowStock(v: ItemVariant) {
  return v.reorder_point != null && v.stock_quantity <= v.reorder_point;
}

function variantTitle(v: ItemVariant) {
  const parts = [v.color, v.size].filter(Boolean);
  return parts.length > 0 ? parts.join(" / ") : v.sku || "Varian";
}

// ---------- Variant create/edit form ----------

function VariantForm({
  itemId,
  initial,
  baseUnit,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  itemId: string;
  initial?: ItemVariant;
  baseUnit: string;
  busy: boolean;
  error: string | null;
  onSubmit: (payload: Record<string, unknown>) => void;
  onCancel: () => void;
}) {
  const isEdit = Boolean(initial);
  const [form, setForm] = useState({
    color: initial?.color ?? "",
    size: initial?.size ?? "",
    sku: initial?.sku ?? "",
    stock_quantity: initial ? String(initial.stock_quantity) : "0",
    image_url: initial?.image_url ?? "",
    current_price: initial ? String(initial.current_price) : "",
    cost_price:
      initial?.cost_price != null ? String(initial.cost_price) : "",
    reorder_point:
      initial?.reorder_point != null ? String(initial.reorder_point) : "",
  });

  function update(key: keyof typeof form, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  // Remove an upload that was never saved; the existing variant photo
  // stays untouched when the edit is cancelled.
  function handleCancel() {
    const url = form.image_url;
    if (url && url !== initial?.image_url) {
      const path = itemImagePath(url);
      if (path) void supabase.storage.from(ITEM_IMAGE_BUCKET).remove([path]);
    }
    onCancel();
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({
          ...(isEdit ? {} : { stock_quantity: Number(form.stock_quantity) }),
          // Only send the photo when it exists (or is being cleared), so
          // variant saves keep working before the migration is applied.
          ...(form.image_url || (isEdit && initial?.image_url)
            ? { image_url: form.image_url || null }
            : {}),
          color: form.color,
          size: form.size,
          sku: form.sku,
          current_price: Number(form.current_price),
          cost_price: form.cost_price === "" ? null : Number(form.cost_price),
          reorder_point: form.reorder_point ? Number(form.reorder_point) : null,
        });
      }}
      className="space-y-4 rounded-lg border border-border bg-muted/40 p-4"
    >
      <FieldGroup className="grid gap-4 sm:grid-cols-3">
        <Field>
          <FieldLabel htmlFor="warna">Warna</FieldLabel>
          <Input
            type="text"
            placeholder="mis. Merah"
            value={form.color}
            onChange={(e) => update("color", e.target.value)}
            id="warna"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="ukuran">Ukuran</FieldLabel>
          <Input
            type="text"
            placeholder="mis. 12 inci"
            value={form.size}
            onChange={(e) => update("size", e.target.value)}
            id="ukuran"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="sku-opsional">SKU (opsional)</FieldLabel>
          <Input
            type="text"
            value={form.sku}
            onChange={(e) => update("sku", e.target.value)}
            id="sku-opsional"
          />
        </Field>
      </FieldGroup>

      <Field>
        <FieldLabel>Foto Varian (opsional)</FieldLabel>
        <ItemImageField
          value={form.image_url || null}
          onChange={(url) => update("image_url", url)}
          prefix={`items/${itemId}/variants`}
          label="Foto varian"
          hint="Menimpa foto item di pemilih item booking."
        />
      </Field>

      <FieldGroup className="grid gap-4 sm:grid-cols-3">
        <Field>
          <FieldLabel htmlFor="harga-saat-ini-rp">
            Harga Saat Ini (Rp / {baseUnit})
          </FieldLabel>
          <MoneyInput
            required
            min={0}
            value={form.current_price}
            onValueChange={(value) => update("current_price", value)}
            id="harga-saat-ini-rp"
          />
          {isEdit && (
            <p className="text-xs text-muted-foreground">
              Perubahan harga dicatat ke riwayat harga.
            </p>
          )}
        </Field>
        <Field>
          <FieldLabel htmlFor="harga-pokok-rp">
            Harga Pokok (Rp / {baseUnit}, opsional)
          </FieldLabel>
          <MoneyInput
            min={0}
            value={form.cost_price}
            onValueChange={(value) => update("cost_price", value)}
            id="harga-pokok-rp"
          />
          <p className="text-xs text-muted-foreground">
            Biaya beli per {baseUnit}, dipakai menghitung margin bahan. Tidak
            tampil ke pelanggan.
          </p>
        </Field>
        <Field>
          <FieldLabel htmlFor="reorder-point-opsional">
            Reorder Point ({baseUnit}, opsional)
          </FieldLabel>
          <Input
            type="number"
            min={0}
            value={form.reorder_point}
            onChange={(e) => update("reorder_point", e.target.value)}
            id="reorder-point-opsional"
          />
          <p className="text-xs text-muted-foreground">
            Peringatan stok rendah saat stok ≤ nilai ini.
          </p>
        </Field>
        {!isEdit && (
          <Field>
            <FieldLabel htmlFor="stok-awal">Stok Awal ({baseUnit})</FieldLabel>
            <Input
              type="number"
              min={0}
              value={form.stock_quantity}
              onChange={(e) => update("stock_quantity", e.target.value)}
              id="stok-awal"
            />
            <p className="text-xs text-muted-foreground">
              Tercatat sebagai movement &quot;Stok awal&quot;.
            </p>
          </Field>
        )}
      </FieldGroup>

      {error && (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={handleCancel}>
          Batal
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Menyimpan…" : isEdit ? "Simpan Varian" : "Tambah Varian"}
        </Button>
      </div>
    </form>
  );
}

// ---------- Stock movement form ----------

function MovementForm({
  baseUnit,
  onSubmit,
  onCancel,
  busy,
  error,
}: {
  baseUnit: string;
  onSubmit: (payload: {
    type: StockMovementType;
    quantity: number;
    note: string;
  }) => void;
  onCancel: () => void;
  busy: boolean;
  error: string | null;
}) {
  const [type, setType] = useState<StockMovementType>("restock");
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ type, quantity: Number(quantity), note });
      }}
      className="mt-3 space-y-3 rounded-lg border border-border bg-muted/40 p-4"
    >
      <FieldGroup className="grid gap-3 sm:grid-cols-3">
        <Field>
          <FieldLabel htmlFor="jenis">Jenis</FieldLabel>
          <Select
            value={type}
            onValueChange={(value) => setType(value as StockMovementType)}
          >
            <SelectTrigger id="jenis">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {movementTypeOrder.map((t) => (
                <SelectItem key={t} value={t}>
                  {movementTypeLabels[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="jumlah">Jumlah ({baseUnit})</FieldLabel>
          <Input
            type="number"
            required
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder={quantityHint(type)}
            id="jumlah"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="catatan-opsional">Catatan (opsional)</FieldLabel>
          <Input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="mis. dari supplier"
            id="catatan-opsional"
          />
        </Field>
      </FieldGroup>

      {error && (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Batal
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Menyimpan…" : "Catat Movement"}
        </Button>
      </div>
    </form>
  );
}

// ---------- Main panel ----------

type Props = {
  itemId: string;
  variants: ItemVariant[];
  movements: StockMovement[];
  priceHistory: ItemPriceHistory[];
  itemImageUrl?: string | null;
  baseUnit: string;
  purchaseUnit: string | null;
  unitsPerPurchase: number;
};

export default function VariantsPanel({
  itemId,
  variants,
  movements,
  priceHistory,
  itemImageUrl,
  baseUnit,
  purchaseUnit,
  unitsPerPurchase,
}: Props) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmVariant, setConfirmVariant] = useState<ItemVariant | null>(null);
  const [impact, setImpact] = useState<Impact | null>(null);

  async function handleCreate(payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);

    const res = await fetch("/api/admin/item-variants", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_id: itemId, ...payload }),
    });
    setBusy(false);

    if (!res.ok) {
      const body = await res.json();
      setError(body.error ?? "Gagal menambah varian");
      return;
    }

    setCreating(false);
    router.refresh();
  }

  async function handleUpdate(id: string, payload: Record<string, unknown>) {
    setBusy(true);
    setError(null);

    const res = await fetch("/api/admin/item-variants", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, ...payload }),
    });
    setBusy(false);

    if (!res.ok) {
      const body = await res.json();
      setError(body.error ?? "Gagal menyimpan varian");
      return;
    }

    setEditingId(null);
    router.refresh();
  }

  // A variant is RESTRICT-referenced by four tables; any of them blocks.
  // Referencing bookings/products are fetched as details so the modal can
  // link to them for inspection before the admin resolves the blockers.
  async function computeImpact(v: ItemVariant): Promise<Impact> {
    const [priceHistory, movements, recipeRows, bookingItemRows] =
      await Promise.all([
        supabase
          .from("item_price_history")
          .select("id", { count: "exact", head: true })
          .eq("item_variant_id", v.id),
        supabase
          .from("stock_movements")
          .select("id", { count: "exact", head: true })
          .eq("item_variant_id", v.id),
        supabase
          .from("product_items")
          .select("product_id, products(id, name)")
          .eq("item_variant_id", v.id),
        supabase
          .from("booking_items")
          .select("booking_id, bookings(customer_name, event_date)")
          .eq("item_variant_id", v.id),
      ]);

    // Child→parent embeds come back as objects; dedupe by parent id.
    const productMap = new Map<string, string>();
    for (const row of (recipeRows.data ?? []) as unknown as {
      products: { id: string; name: string } | null;
    }[]) {
      if (row.products) productMap.set(row.products.id, row.products.name);
    }
    const productRefs: ImpactProductRef[] = [...productMap.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const bookingMap = new Map<string, { customer_name: string; event_date: string }>();
    for (const row of (bookingItemRows.data ?? []) as unknown as {
      booking_id: string;
      bookings: { customer_name: string; event_date: string } | null;
    }[]) {
      if (row.bookings) bookingMap.set(row.booking_id, row.bookings);
    }
    const bookingRefs: ImpactBookingRef[] = [...bookingMap.entries()]
      .map(([id, b]) => ({ id, ...b }))
      .sort((a, b) => a.event_date.localeCompare(b.event_date));

    const blockers: string[] = [];
    if ((movements.count ?? 0) > 0)
      blockers.push(`${movements.count} pergerakan stok`);
    if ((priceHistory.count ?? 0) > 0)
      blockers.push(`${priceHistory.count} riwayat harga`);
    if ((recipeRows.data ?? []).length > 0)
      blockers.push(`${(recipeRows.data ?? []).length} baris resep produk`);
    if ((bookingItemRows.data ?? []).length > 0)
      blockers.push(`${(bookingItemRows.data ?? []).length} item booking`);

    if (blockers.length === 0) {
      return {
        blocked: false,
        lines: [{ text: "Tidak ada data terkait — aman untuk dihapus.", danger: false }],
        bookingRefs: [],
        productRefs: [],
      };
    }

    return {
      blocked: true,
      lines: [
        {
          text: `Varian masih dipakai (${blockers.join(", ")}) — hapus data terkait terlebih dahulu.`,
          danger: true,
        },
      ],
      bookingRefs,
      productRefs,
    };
  }

  function closeConfirm() {
    setConfirmVariant(null);
    setImpact(null);
  }

  async function handleDeleteClick(v: ItemVariant) {
    setConfirmVariant(v);
    setImpact(null);
    setImpact(await computeImpact(v));
  }

  async function performDelete() {
    if (!confirmVariant) return;

    setBusy(true);
    setError(null);

    const res = await fetch(`/api/admin/item-variants?id=${confirmVariant.id}`, {
      method: "DELETE",
    });

    if (!res.ok) {
      const body = await res.json();
      closeConfirm();
      setBusy(false);
      setError(
        body.error ??
          "Gagal menghapus varian (masih dipakai di riwayat, resep, atau booking)",
      );
      return;
    }

    closeConfirm();
    setBusy(false);
    router.refresh();
  }

  async function handleMovement(
    variantId: string,
    payload: { type: StockMovementType; quantity: number; note: string },
  ) {
    setBusy(true);
    setError(null);

    const res = await fetch("/api/admin/stock-movements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item_variant_id: variantId, ...payload }),
    });
    setBusy(false);

    if (!res.ok) {
      const body = await res.json();
      setError(body.error ?? "Gagal mencatat movement");
      return;
    }

    setMovingId(null);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Varian</h2>
        {!creating && (
          <Button
            type="button"
            onClick={() => {
              setCreating(true);
              setEditingId(null);
            }}
          >
            <PlusIcon className="h-4 w-4" />
            Tambah Varian
          </Button>
        )}
      </div>

      {error && !creating && !editingId && (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      {creating && (
        <Card className="p-4">
          <VariantForm
            itemId={itemId}
            baseUnit={baseUnit}
            busy={busy}
            error={error}
            onSubmit={handleCreate}
            onCancel={() => setCreating(false)}
          />
        </Card>
      )}

      {variants.length === 0 && !creating ? (
        <Card>
          <div className="py-10 text-center text-sm text-muted-foreground">
            Belum ada varian. Tambahkan varian untuk mengatur harga & stok.
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {variants.map((v) => {
            const vMovements = movements.filter(
              (m) => m.item_variant_id === v.id,
            );
            const vPrices = priceHistory.filter(
              (p) => p.item_variant_id === v.id,
            );
            const hasHistory = vMovements.length > 0 || vPrices.length > 0;
            const thumbUrl = v.image_url ?? itemImageUrl;

            return (
              <Card key={v.id} className="p-4">
                {editingId === v.id ? (
                  <VariantForm
                    itemId={itemId}
                    initial={v}
                    baseUnit={baseUnit}
                    busy={busy}
                    error={error}
                    onSubmit={(payload) => handleUpdate(v.id, payload)}
                    onCancel={() => setEditingId(null)}
                  />
                ) : (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        {thumbUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={thumbUrl}
                            alt=""
                            className="h-10 w-10 shrink-0 rounded-lg border border-border object-cover"
                          />
                        ) : (
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                            <PackageIcon className="h-4 w-4" />
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="font-medium text-foreground">
                              {variantTitle(v)}
                            </p>
                            {isLowStock(v) && (
                              <Badge variant="destructive">Stok rendah</Badge>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {v.sku ? `SKU: ${v.sku} · ` : ""}
                            {v.reorder_point != null
                              ? `Reorder point: ${v.reorder_point} ${baseUnit}`
                              : "Tanpa reorder point"}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <p className="text-sm font-semibold tabular-nums text-foreground">
                            {formatRupiah(v.current_price)}
                          </p>
                          <p
                            className={
                              "text-sm tabular-nums " +
                              (isLowStock(v)
                                ? "font-medium text-destructive"
                                : "text-muted-foreground")
                            }
                          >
                            Stok:{" "}
                            {formatStockWithUnit(
                              v.stock_quantity,
                              baseUnit,
                              purchaseUnit,
                              unitsPerPurchase,
                            )}
                          </p>
                        </div>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setMovingId(movingId === v.id ? null : v.id);
                              setEditingId(null);
                            }}
                            className={
                              "rounded-lg px-2.5 py-1.5 text-sm font-medium transition " +
                              (movingId === v.id
                                ? "bg-primary text-white"
                                : "text-muted-foreground hover:bg-muted hover:text-foreground")
                            }
                          >
                            Stok
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(v.id);
                              setCreating(false);
                              setMovingId(null);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground"
                          >
                            <PencilIcon className="h-3.5 w-3.5" />
                            Ubah
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteClick(v)}
                            disabled={busy}
                            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
                          >
                            <TrashIcon className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {movingId === v.id && (
                      <MovementForm
                        baseUnit={baseUnit}
                        busy={busy}
                        error={error}
                        onSubmit={(payload) => handleMovement(v.id, payload)}
                        onCancel={() => setMovingId(null)}
                      />
                    )}

                    {hasHistory && (
                      <details className="mt-3 border-t border-border pt-3">
                        <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">
                          Riwayat ({vMovements.length} movement ·{" "}
                          {vPrices.length} perubahan harga)
                        </summary>
                        <div className="mt-3 grid gap-4 sm:grid-cols-2">
                          <div>
                            <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                              PERGERAKAN STOK
                            </p>
                            <ul className="space-y-1">
                              {vMovements.map((m) => (
                                <li
                                  key={m.id}
                                  className="flex items-center justify-between gap-2 text-xs"
                                >
                                  <span className="text-muted-foreground">
                                    {movementTypeLabels[m.type]}
                                    {m.note ? ` · ${m.note}` : ""}
                                  </span>
                                  <span
                                    className={
                                      "shrink-0 font-medium tabular-nums " +
                                      (m.quantity > 0
                                        ? "text-emerald-600"
                                        : "text-destructive")
                                    }
                                  >
                                    {m.quantity > 0 ? "+" : ""}
                                    {m.quantity} {baseUnit}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                          <div>
                            <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                              RIWAYAT HARGA
                            </p>
                            <ul className="space-y-1">
                              {vPrices.map((p) => (
                                <li
                                  key={p.id}
                                  className="flex items-center justify-between gap-2 text-xs"
                                >
                                  <span className="tabular-nums text-muted-foreground">
                                    {formatRupiah(p.price)}
                                  </span>
                                  <span className="shrink-0 text-muted-foreground">
                                    {formatDateTime(p.effective_from)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </details>
                    )}
                  </>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmModal
        open={confirmVariant !== null}
        title={confirmVariant ? `Hapus varian "${variantTitle(confirmVariant)}"?` : ""}
        description="Tindakan ini tidak dapat dibatalkan."
        busy={busy}
        disabled={impact?.blocked ?? false}
        onConfirm={performDelete}
        onClose={closeConfirm}
      >
        {!impact ? (
          <p className="text-muted-foreground">Memeriksa relasi data…</p>
        ) : (
          <>
            {impact.lines.map((line, i) => (
              <p
                key={i}
                className={
                  line.danger
                    ? "font-medium text-destructive"
                    : "text-muted-foreground"
                }
              >
                {line.text}
              </p>
            ))}
            {impact.bookingRefs.length > 0 && (
              <>
                <p className="pt-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Dipakai di booking — klik untuk memeriksa
                </p>
                <ImpactBookingList bookings={impact.bookingRefs} />
              </>
            )}
            {impact.productRefs.length > 0 && (
              <>
                <p className="pt-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Dipakai di resep produk — klik untuk memeriksa
                </p>
                <ImpactProductList products={impact.productRefs} />
              </>
            )}
          </>
        )}
      </ConfirmModal>
    </div>
  );
}
