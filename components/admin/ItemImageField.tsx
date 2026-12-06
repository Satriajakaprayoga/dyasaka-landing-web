"use client";

import { useId, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { itemImagePath } from "@/lib/item-image";
import { ImageIcon } from "./icons";
import { Button } from "@/components/ui/button";

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_MB = 10;
const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;
const SKIP_COMPRESSION_BYTES = 300 * 1024;

/** Same downscale rules as product photos, kept local so inventory uploads
 *  do not import the whole product form. */
async function compressImage(file: File): Promise<File> {
  if (file.size <= SKIP_COMPRESSION_BYTES) return file;

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }

  const scale = Math.min(
    1,
    MAX_DIMENSION / Math.max(bitmap.width, bitmap.height),
  );
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return file;
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/jpeg", JPEG_QUALITY),
  );
  if (!blob || blob.size >= file.size) return file;

  return new File(
    [blob],
    `${file.name.replace(/\.[^.]+$/, "")}.jpg`,
    { type: "image/jpeg" },
  );
}

/**
 * Uploads one inventory photo immediately to the public `item-images`
 * bucket and returns its URL to the surrounding form. The DB row is only
 * written when the form is saved.
 */
export default function ItemImageField({
  value,
  onChange,
  prefix,
  label = "Foto",
  hint,
}: {
  value: string | null;
  onChange: (url: string) => void;
  /** Storage folder, e.g. `items/<id>/variants`. */
  prefix: string;
  label?: string;
  hint?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  // Only files uploaded by this form instance may be deleted before save.
  const uploadedUrlRef = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function removeStored(url: string) {
    const path = itemImagePath(url);
    if (!path) return;
    void supabase.storage.from("item-images").remove([path]);
  }

  async function handleFile(file: File) {
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError("Format foto harus JPG, PNG, atau WebP.");
      return;
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`Ukuran foto maksimal ${MAX_FILE_MB} MB.`);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const compressed = await compressImage(file);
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
      const path = `${prefix}/${Date.now()}-${unique}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from("item-images")
        .upload(path, compressed, { contentType: compressed.type });
      if (uploadError) {
        setError(uploadError.message);
        return;
      }

      const { data } = supabase.storage.from("item-images").getPublicUrl(path);
      const previousUpload = uploadedUrlRef.current;
      uploadedUrlRef.current = data.publicUrl;
      onChange(data.publicUrl);
      // Replacing an unsaved upload leaves no orphan behind.
      if (previousUpload && previousUpload !== data.publicUrl) {
        removeStored(previousUpload);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal mengunggah foto.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex items-start gap-3">
      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={value}
            alt={`${label} saat ini`}
            className="h-full w-full object-cover"
          />
        ) : (
          <ImageIcon className="h-5 w-5 text-muted-foreground" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">{label}</p>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {busy ? "Mengunggah…" : value ? "Ganti foto" : "Unggah foto"}
          </Button>
          {value && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => {
                const current = value;
                onChange("");
                if (current && current === uploadedUrlRef.current) {
                  uploadedUrlRef.current = null;
                  removeStored(current);
                }
              }}
            >
              Hapus foto
            </Button>
          )}
        </div>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={ACCEPTED_TYPES.join(",")}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void handleFile(file);
          }}
        />
        {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
      </div>
    </div>
  );
}
