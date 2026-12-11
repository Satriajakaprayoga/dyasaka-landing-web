"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import ImageLightbox from "@/components/ImageLightbox";
import { compressImage } from "@/lib/compress-image";
import { BOOKING_DESIGN_BUCKET } from "@/lib/booking-design";
import { Card } from "./ui";
import { ImageIcon } from "./icons";

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_MB = 10;

type Kind = "reference" | "result";

export default function BookingDesignPanel({
  bookingId,
  productName,
  productImageUrl,
  initialSource,
  initialReferenceUrl,
  initialResultUrl,
}: {
  bookingId: string;
  productName: string | null;
  productImageUrl: string | null;
  initialSource: "product" | "custom" | null;
  initialReferenceUrl: string | null;
  initialResultUrl: string | null;
}) {
  const router = useRouter();
  const referenceInput = useRef<HTMLInputElement>(null);
  const resultInput = useRef<HTMLInputElement>(null);

  const [source, setSource] = useState<"product" | "custom">(
    initialSource === "custom" ? "custom" : "product",
  );
  const [referenceUrl, setReferenceUrl] = useState(initialReferenceUrl);
  const [resultUrl, setResultUrl] = useState(initialResultUrl);
  const [busy, setBusy] = useState<Kind | "source" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  async function patchDesign(
    payload: Record<string, unknown>,
    successMessage: string,
  ): Promise<boolean> {
    setError(null);
    setNotice(null);

    try {
      const res = await fetch("/api/admin/bookings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: bookingId, ...payload }),
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        setError(body?.error ?? "Gagal menyimpan model desain.");
        return false;
      }

      setNotice(successMessage);
      router.refresh();
      return true;
    } catch {
      setError("Koneksi ke server terputus. Coba lagi.");
      return false;
    }
  }

  async function chooseProduct() {
    if (busy) return;
    setBusy("source");
    const ok = await patchDesign(
      { design_source: "product", design_reference_url: null },
      "Model desain memakai foto produk.",
    );
    if (ok) {
      setSource("product");
      setReferenceUrl(null);
    }
    setBusy(null);
  }

  async function upload(kind: Kind, file: File) {
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError("Foto harus JPG, PNG, atau WebP.");
      return;
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`Ukuran foto maksimal ${MAX_FILE_MB} MB.`);
      return;
    }

    setBusy(kind);
    setError(null);
    setNotice(null);

    try {
      const compressed = await compressImage(file, 1600);
      const ext =
        compressed.type === "image/png"
          ? "png"
          : compressed.type === "image/webp"
            ? "webp"
            : "jpg";
      const unique =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID().slice(0, 8)
          : Math.random().toString(36).slice(2, 10);
      const path = `${bookingId}/${kind}-${Date.now()}-${unique}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from(BOOKING_DESIGN_BUCKET)
        .upload(path, compressed, { contentType: compressed.type });
      if (uploadError) throw uploadError;

      const { data } = supabase.storage
        .from(BOOKING_DESIGN_BUCKET)
        .getPublicUrl(path);
      const newUrl = data.publicUrl;

      const ok = await patchDesign(
        kind === "reference"
          ? { design_source: "custom", design_reference_url: newUrl }
          : { design_result_url: newUrl },
        kind === "reference"
          ? "Model desain tersimpan."
          : "Hasil desain tersimpan.",
      );

      if (!ok) {
        // The row still points at the old photo, so remove the fresh one.
        await supabase.storage.from(BOOKING_DESIGN_BUCKET).remove([path]);
        return;
      }

      if (kind === "reference") {
        setSource("custom");
        setReferenceUrl(newUrl);
      } else {
        setResultUrl(newUrl);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal mengunggah foto desain.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function remove(kind: Kind) {
    if (busy) return;
    setBusy(kind);

    const payload =
      kind === "reference"
        ? { design_source: "product", design_reference_url: null }
        : { design_result_url: null };
    const ok = await patchDesign(
      payload,
      kind === "reference"
        ? "Model upload dihapus; memakai foto produk."
        : "Hasil desain dihapus.",
    );

    if (ok) {
      if (kind === "reference") {
        setSource("product");
        setReferenceUrl(null);
      } else {
        setResultUrl(null);
      }
    }
    setBusy(null);
  }

  const productPreview = productImageUrl || null;
  const shownReference = source === "custom" ? referenceUrl : productPreview;
  const photos = [
    ...(shownReference
      ? [{ id: "reference", image_url: shownReference }]
      : []),
    ...(resultUrl ? [{ id: "result", image_url: resultUrl }] : []),
  ];
  const referenceIndex = photos.findIndex((p) => p.id === "reference");
  const resultIndex = photos.findIndex((p) => p.id === "result");

  return (
    <Card className="p-4 sm:p-5">
      <div className="mb-3">
        <h3 className="text-sm font-semibold text-foreground">Model Desain</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Referensi yang dikerjakan tim. Pilih foto paket atau upload model
          sendiri saat fase Desain.
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={chooseProduct}
          disabled={busy !== null}
          className={
            "rounded-lg border p-3 text-left transition disabled:opacity-60 " +
            (source === "product"
              ? "border-primary bg-primary/5 ring-1 ring-primary"
              : "border-border bg-background hover:bg-muted/50")
          }
        >
          <span className="block text-sm font-medium text-foreground">
            Sama dengan produk
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            {productName ?? "Booking custom"} — memakai foto cover paket.
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            setSource("custom");
            if (!referenceUrl) referenceInput.current?.click();
          }}
          disabled={busy !== null}
          className={
            "rounded-lg border p-3 text-left transition disabled:opacity-60 " +
            (source === "custom"
              ? "border-primary bg-primary/5 ring-1 ring-primary"
              : "border-border bg-background hover:bg-muted/50")
          }
        >
          <span className="block text-sm font-medium text-foreground">
            Upload model sendiri
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            Foto referensi khusus untuk booking ini.
          </span>
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p className="mt-3 text-xs font-medium text-emerald-700">{notice}</p>
      )}

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Model acuan
          </p>
          {shownReference ? (
            <button
              type="button"
              onClick={() => setViewerIndex(referenceIndex)}
              aria-label="Perbesar model acuan"
              className="group relative block w-full overflow-hidden rounded-lg border border-border bg-muted"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={shownReference}
                alt="Model desain acuan"
                className="h-40 w-full object-contain transition group-hover:opacity-90"
              />
              <span className="absolute bottom-2 right-2 rounded-md bg-black/60 px-2 py-1 text-[11px] font-medium text-white">
                Perbesar
              </span>
            </button>
          ) : (
            <div className="flex h-40 w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-input text-muted-foreground">
              <ImageIcon className="h-6 w-6" />
              <span className="text-xs">Belum ada foto model</span>
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              ref={referenceInput}
              type="file"
              accept={ACCEPTED_TYPES.join(",")}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void upload("reference", file);
              }}
            />
            <button
              type="button"
              onClick={() => referenceInput.current?.click()}
              disabled={busy !== null}
              className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
            >
              {busy === "reference"
                ? "Mengunggah…"
                : referenceUrl
                  ? "Ganti model"
                  : "Upload model"}
            </button>
            {referenceUrl && (
              <button
                type="button"
                onClick={() => remove("reference")}
                disabled={busy !== null}
                className="rounded-md px-2 py-1.5 text-xs font-medium text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
              >
                Hapus model
              </button>
            )}
          </div>
        </div>

        <div>
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Hasil desain (opsional)
          </p>
          {resultUrl ? (
            <button
              type="button"
              onClick={() => setViewerIndex(resultIndex)}
              aria-label="Perbesar hasil desain"
              className="group relative block w-full overflow-hidden rounded-lg border border-border bg-muted"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={resultUrl}
                alt="Hasil desain acara"
                className="h-40 w-full object-contain transition group-hover:opacity-90"
              />
              <span className="absolute bottom-2 right-2 rounded-md bg-black/60 px-2 py-1 text-[11px] font-medium text-white">
                Perbesar
              </span>
            </button>
          ) : (
            <div className="flex h-40 w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-input text-muted-foreground">
              <ImageIcon className="h-6 w-6" />
              <span className="px-3 text-center text-xs">
                Isi bila hasil pemasangan berbeda dari model/produk.
              </span>
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              ref={resultInput}
              type="file"
              accept={ACCEPTED_TYPES.join(",")}
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void upload("result", file);
              }}
            />
            <button
              type="button"
              onClick={() => resultInput.current?.click()}
              disabled={busy !== null}
              className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
            >
              {busy === "result"
                ? "Mengunggah…"
                : resultUrl
                  ? "Ganti hasil"
                  : "Upload hasil desain"}
            </button>
            {resultUrl && (
              <button
                type="button"
                onClick={() => remove("result")}
                disabled={busy !== null}
                className="rounded-md px-2 py-1.5 text-xs font-medium text-destructive transition hover:bg-destructive/10 disabled:opacity-50"
              >
                Hapus hasil
              </button>
            )}
          </div>
        </div>
      </div>

      {source === "product" && !productPreview && (
        <p className="mt-3 text-xs text-amber-700">
          Paket ini belum punya foto cover. Upload model sendiri agar tim punya
          acuan.
        </p>
      )}

      {viewerIndex !== null && photos.length > 0 && (
        <ImageLightbox
          name="desain acara"
          images={photos}
          index={viewerIndex}
          onClose={() => setViewerIndex(null)}
          onNavigate={setViewerIndex}
        />
      )}
    </Card>
  );
}
