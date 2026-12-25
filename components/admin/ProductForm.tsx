"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { revalidatePublicCatalog } from "@/lib/revalidate-public";
import type {
  Category,
  CompanyProfile,
  Product,
  ProductCostSource,
  ProductImage,
  ProductSocialLink,
  Vendor,
} from "@/lib/types";
import {
  SOCIAL_PLATFORM_LABELS,
  resolveSocialEmbed,
  validateSocialEmbed,
} from "@/lib/social-embed";
import SocialEmbedFrame from "@/components/SocialEmbedFrame";
import { Card } from "./ui";
import { ImageIcon, PlusIcon } from "./icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { CopyIcon, SearchIcon } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";


const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_MB = 10;
const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;
const SKIP_COMPRESSION_BYTES = 300 * 1024;

/** Shrink large photos before they leave the browser: downscale to MAX_DIMENSION on the long edge and re-encode as JPEG. Small files and files the browser cannot decode are returned untouched. */
async function compressImage(file: File): Promise<File> {
  if (file.size <= SKIP_COMPRESSION_BYTES) return file;

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file; // undecodable in this browser — upload the original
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

  // Flatten transparency onto white so JPEG output has no black background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/jpeg", JPEG_QUALITY),
  );
  if (!blob || blob.size >= file.size) return file;

  const name = `${file.name.replace(/\.[^.]+$/, "")}.jpg`;
  return new File([blob], name, { type: "image/jpeg" });
}

function CoverBadge() {
  return (
    <span className="absolute left-1 top-1 rounded-sm bg-pink-600 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-white">
      Utama
    </span>
  );
}

function CoverButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-1 block text-[10px] font-medium text-pink-600 hover:underline"
    >
      Jadikan utama
    </button>
  );
}

function FilePreview({
  file,
  isCover,
  onSetCover,
  onRemove,
}: {
  file: File;
  isCover: boolean;
  onSetCover: () => void;
  onRemove: () => void;
}) {
  // Derived from the file, not state: creating the URL during render is
  // pure, and the effect only owns its cleanup.
  const url = useMemo(() => URL.createObjectURL(file), [file]);

  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  return (
    <div className="relative">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={file.name}
          className={`h-20 w-20 rounded-lg border object-cover ${
            isCover
              ? "border-pink-600 ring-2 ring-pink-600"
              : "border-border"
          }`}
        />
      ) : (
        <div className="h-20 w-20 animate-pulse rounded-lg bg-muted" />
      )}
      {isCover && <CoverBadge />}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Hapus ${file.name}`}
        className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-sm text-primary-foreground transition hover:bg-primary/90"
      >
        &times;
      </button>
      <p className="mt-1 max-w-20 truncate text-[10px] text-muted-foreground">
        {file.name}
      </p>
      {!isCover && <CoverButton onClick={onSetCover} />}
    </div>
  );
}

function ExistingImage({
  image,
  isCover,
  onSetCover,
  onRemove,
}: {
  image: ProductImage;
  isCover: boolean;
  onSetCover: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="relative">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={image.image_url}
        alt={`Foto produk ${image.sort_order + 1}`}
        className={`h-20 w-20 rounded-lg border object-cover ${
          isCover ? "border-pink-600 ring-2 ring-pink-600" : "border-border"
        }`}
      />
      {isCover && <CoverBadge />}
      <button
        type="button"
        onClick={onRemove}
        aria-label="Hapus foto"
        className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-primary text-sm text-primary-foreground transition hover:bg-primary/90"
      >
        &times;
      </button>
      {isCover ? (
        <p className="mt-1 text-[10px] text-muted-foreground">tampil di katalog</p>
      ) : (
        <CoverButton onClick={onSetCover} />
      )}
    </div>
  );
}

type Props = {
  categories: Category[];
  vendors: Vendor[];
  /** Social profile URLs from Settings, offered as quick-open buttons. */
  profile?: CompanyProfile | null;
  product?: Product & {
    product_images?: ProductImage[];
    product_social_links?: ProductSocialLink[];
  };
};

export default function ProductForm({
  categories,
  vendors,
  profile = null,
  product,
}: Props) {
  const router = useRouter();
  const isEdit = Boolean(product);

  const [productCategories, setProductCategories] = useState(categories);
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [categorySaving, setCategorySaving] = useState(false);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [productSearchOpen, setProductSearchOpen] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [productSearchResults, setProductSearchResults] = useState<
    {
      id: string;
      name: string;
      price: number;
      categories: { name: string } | null;
      product_images: { image_url: string; sort_order: number }[];
    }[]
  >([]);
  const [productSearchLoading, setProductSearchLoading] = useState(false);
  const [productSearchError, setProductSearchError] = useState<string | null>(null);
  const [nameCheck, setNameCheck] = useState<{
    key: string;
    status: "checking" | "available" | "duplicate" | "error";
    message?: string;
  } | null>(null);
  const nameCheckRequest = useRef(0);
  const [linkCopied, setLinkCopied] = useState(false);
  const [copyLinkError, setCopyLinkError] = useState<string | null>(null);

  const [form, setForm] = useState({
    cost_source: (product?.cost_source ?? "recipe") as ProductCostSource,
    category_id: product?.category_id ?? "",
    name: product?.name ?? "",
    description: product?.description ?? "",
    price: product ? String(product.price) : "",
    vendor_id: product?.vendor_id ?? "",
    vendor_price:
      product?.vendor_price != null ? String(product.vendor_price) : "",
    is_active: product ? String(product.is_active) : "true",
  });
  const [existingImages, setExistingImages] = useState<ProductImage[]>(() =>
    [...(product?.product_images ?? [])].sort(
      (a, b) => a.sort_order - b.sort_order,
    ),
  );
  const [socialLinks, setSocialLinks] = useState<ProductSocialLink[]>(() =>
    [...(product?.product_social_links ?? [])].sort(
      (a, b) => a.sort_order - b.sort_order,
    ),
  );
  const [newSocialMedia, setNewSocialMedia] = useState("youtube");
  const [newSocialUrl, setNewSocialUrl] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  // Catalog cover pick. `null` = the default: the first saved photo, or the
  // first newly picked file when the product has no saved photos yet. The
  // order is only written to `sort_order` on save (see step 3/4 below), so
  // picking a cover is not an immediate database write.
  const [cover, setCover] = useState<
    { kind: "existing"; id: string } | { kind: "file"; file: File } | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  function update<K extends keyof typeof form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
    if (key === "name" || key === "category_id") setNameCheck(null);
  }

  const nameCheckKey = `${form.category_id}:${form.name.trim().toLocaleLowerCase()}`;

  async function checkProductName() {
    const name = form.name.trim();
    if (!form.category_id || !name) {
      setNameCheck(null);
      return;
    }

    const requestId = ++nameCheckRequest.current;
    const key = `${form.category_id}:${name.toLocaleLowerCase()}`;
    setNameCheck({ key, status: "checking" });

    try {
      const params = new URLSearchParams({
        check_name: name,
        category: form.category_id,
      });
      if (product?.id) params.set("exclude_id", product.id);
      const response = await fetch(`/api/admin/products?${params.toString()}`);
      const body = await response.json().catch(() => ({}));
      if (requestId !== nameCheckRequest.current) return;
      if (!response.ok) {
        setNameCheck({
          key,
          status: "error",
          message: body.error ?? "Nama produk belum dapat diperiksa.",
        });
        return;
      }
      setNameCheck(
        body.exists
          ? { key, status: "duplicate", message: "Nama sudah dipakai dalam kategori ini." }
          : { key, status: "available", message: "Nama tersedia dalam kategori ini." },
      );
    } catch {
      if (requestId !== nameCheckRequest.current) return;
      setNameCheck({
        key,
        status: "error",
        message: "Nama produk belum dapat diperiksa. Coba lagi.",
      });
    }
  }

  async function addCategory(e: React.FormEvent) {
    e.preventDefault();
    const name = newCategoryName.trim();
    if (!name) return;

    setCategorySaving(true);
    setCategoryError(null);
    try {
      const response = await fetch("/api/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        setCategoryError(body.error ?? "Gagal menambahkan kategori.");
        return;
      }
      const addedCategory = body.category as Category;
      setProductCategories((current) =>
        current.some((category) => category.id === addedCategory.id)
          ? current
          : [...current, addedCategory],
      );
      update("category_id", addedCategory.id);
      setNewCategoryName("");
      setCategoryDialogOpen(false);
    } catch {
      setCategoryError("Gagal menambahkan kategori. Coba lagi.");
    } finally {
      setCategorySaving(false);
    }
  }

  useEffect(() => {
    if (!productSearchOpen || !form.category_id) return;
    let active = true;
    const params = new URLSearchParams({
      category: form.category_id,
      search: productSearch.trim(),
      page: "1",
      limit: "50",
    });

    setProductSearchLoading(true);
    setProductSearchError(null);
    fetch(`/api/admin/products?${params.toString()}`)
      .then(async (response) => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.error ?? "Gagal memuat produk.");
        if (active) setProductSearchResults(body.items ?? []);
      })
      .catch((err: unknown) => {
        if (active) {
          setProductSearchError(
            err instanceof Error ? err.message : "Gagal memuat produk.",
          );
          setProductSearchResults([]);
        }
      })
      .finally(() => {
        if (active) setProductSearchLoading(false);
      });

    return () => {
      active = false;
    };
  }, [productSearchOpen, productSearch, form.category_id]);

  async function copyBookingLink() {
    if (!product) return;
    setCopyLinkError(null);
    setLinkCopied(false);
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/product/${product.id}`,
      );
      setLinkCopied(true);
    } catch {
      setCopyLinkError("Tautan tidak dapat disalin. Salin alamat halaman produk secara manual.");
    }
  }

  // Live check of the URL being typed. A non-embeddable video/post URL is
  // only a warning: link-only destinations are still saved and render as a
  // plain anchor. Only a malformed http(s) URL blocks adding.
  const newSocialCheck = useMemo(
    () => validateSocialEmbed(newSocialMedia, newSocialUrl),
    [newSocialMedia, newSocialUrl],
  );
  const newSocialIsHttp = useMemo(() => {
    const raw = newSocialUrl.trim();
    if (!raw) return false;
    try {
      const url = new URL(raw);
      return url.protocol === "http:" || url.protocol === "https:";
    } catch {
      return false;
    }
  }, [newSocialUrl]);

  // Profiles filled in Settings can be opened in a new tab, so the admin
  // can grab a post URL without leaving the product form.
  const profileLinks = [
    { platform: "instagram", label: "Instagram", url: profile?.instagram_url },
    { platform: "facebook", label: "Facebook", url: profile?.facebook_url },
    { platform: "tiktok", label: "TikTok", url: profile?.tiktok_url },
  ].filter(
    (link): link is { platform: string; label: string; url: string } =>
      Boolean(link.url),
  );

  function addSocialLink() {
    if (!newSocialUrl.trim()) return;
    // Video/post validation is informational; the link is still saved.
    // A URL that is not http(s) cannot be a working anchor, so only that
    // case is blocked.
    if (!newSocialIsHttp) {
      setError("URL harus berupa alamat http:// atau https:// yang valid.");
      return;
    }
    setError(null);
    const newLink: ProductSocialLink = {
      id: crypto.randomUUID(),
      product_id: product?.id ?? "",
      social_media: newSocialMedia,
      url: newSocialUrl.trim(),
      sort_order: socialLinks.length,
    };
    setSocialLinks((prev) => [...prev, newLink]);
    setNewSocialMedia("youtube");
    setNewSocialUrl("");
  }

  function addFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const list = e.target.files;
    if (!list) return;
    const accepted: File[] = [];
    const rejected: string[] = [];
    for (const file of Array.from(list)) {
      if (!ACCEPTED_TYPES.includes(file.type)) {
        rejected.push(`${file.name} (bukan JPG/PNG/WebP)`);
      } else if (file.size > MAX_FILE_MB * 1024 * 1024) {
        rejected.push(`${file.name} (melebihi ${MAX_FILE_MB}MB)`);
      } else {
        accepted.push(file);
      }
    }
    setFiles((prev) => [...prev, ...accepted]);
    if (rejected.length > 0) {
      setError(`File ditolak: ${rejected.join(", ")}`);
    }
    e.target.value = "";
  }

  // The photo shown in the catalog: `cover` if still present, otherwise the
  // first saved photo (or, when nothing is saved, the first picked file).
  const coverExistingId =
    cover?.kind === "existing"
      ? existingImages.some((img) => img.id === cover.id)
        ? cover.id
        : (existingImages[0]?.id ?? null)
      : cover === null
        ? (existingImages[0]?.id ?? null)
        : null;
  const coverFile =
    cover?.kind === "file"
      ? files.includes(cover.file)
        ? cover.file
        : null
      : cover === null && existingImages.length === 0
        ? (files[0] ?? null)
        : null;

  function removeFile(index: number) {
    const removed = files[index];
    setFiles((prev) => prev.filter((_, i) => i !== index));
    if (cover?.kind === "file" && cover.file === removed) setCover(null);
  }

  function removeExistingImage(id: string) {
    setExistingImages((prev) => prev.filter((img) => img.id !== id));
    if (cover?.kind === "existing" && cover.id === id) setCover(null);
  }

  async function deleteImage(image: ProductImage) {
    const path = image.image_url.split("/product-images/")[1];
    if (path) {
      await supabase.storage.from("product-images").remove([path]);
    }
    await supabase.from("product_images").delete().eq("id", image.id);
  }

  async function uploadImage(
    file: File,
    productId: string,
    sortOrder: number,
  ): Promise<{ ok: boolean; message?: string }> {
    try {
      const compressed = await compressImage(file);
      const ext =
        compressed.type === "image/png"
          ? "png"
          : compressed.type === "image/webp"
            ? "webp"
            : "jpg";
      const base =
        compressed.name
          .replace(/\.[^.]+$/, "")
          .replace(/[^\\w-]+/g, "-")
          .replace(/^-+|-+$/g, "")
          .slice(0, 60) || "foto";
      const path = `${productId}/${Date.now()}-${sortOrder}-${base}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("product-images")
        .upload(path, compressed);
      if (uploadError) return { ok: false, message: uploadError.message };

      const { data: publicUrl } = supabase.storage
        .from("product-images")
        .getPublicUrl(path);

      const { error: insertError } = await supabase
        .from("product_images")
        .insert({
          product_id: productId,
          image_url: publicUrl.publicUrl,
          sort_order: sortOrder,
        });

      if (insertError) {
        // Don't leave orphan files in storage when the record insert fails
        await supabase.storage.from("product-images").remove([path]);
        return { ok: false, message: insertError.message };
      }

      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error ? err.message : "kesalahan tidak diketahui",
      };
    }
  }

  // Margin is always computed, never stored: selling price vs vendor price.
  // Only a vendor product has a vendor cost to compare against.
  const priceNum = Number(form.price);
  const vendorPriceNum = Number(form.vendor_price);
  const showMargin =
    form.cost_source === "vendor" &&
    form.price !== "" &&
    form.vendor_price !== "" &&
    Number.isFinite(priceNum) &&
    Number.isFinite(vendorPriceNum);
  const margin = priceNum - vendorPriceNum;
  const marginPct = priceNum > 0 ? (margin / priceNum) * 100 : 0;

  function changeCostSource(source: ProductCostSource) {
    setForm((f) => ({ ...f, cost_source: source }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      if (
        nameCheck?.key === nameCheckKey &&
        nameCheck.status === "duplicate"
      ) {
        setError("Nama produk sudah digunakan dalam kategori ini.");
        return;
      }

      // Mirror the API rule before sending, so the admin sees the same
      // inline message instead of a 400 round trip.
      if (form.cost_source === "vendor" && form.vendor_id === "") {
        setError("Pilih vendor untuk produk vendor");
        return;
      }
      if (form.cost_source === "vendor" && form.vendor_price === "") {
        setError("Harga vendor wajib diisi untuk produk vendor");
        return;
      }

      const payload = {
        cost_source: form.cost_source,
        category_id: form.category_id,
        name: form.name,
        description: form.description,
        price: Number(form.price),
        vendor_id: form.cost_source === "vendor" ? form.vendor_id : null,
        vendor_price:
          form.cost_source === "vendor" && form.vendor_price !== ""
            ? Number(form.vendor_price)
            : null,
        is_active: form.is_active === "true",
      };

      // 1. Create or update the product record
      const res = await fetch("/api/admin/products", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isEdit ? { id: product!.id, ...payload } : payload),
      });

      if (!res.ok) {
        // Routes return JSON errors; a crashed server returns an HTML page
        // that .json() cannot parse — fall back to the status code.
        let message = `Gagal menyimpan produk (HTTP ${res.status})`;
        try {
          const body = await res.json();
          if (body.error) message = body.error;
        } catch {
          // HTML error page — keep the generic message.
        }
        setError(message);
        return;
      }

      const { product: saved } = await res.json();
      const productId: string = isEdit ? product!.id : saved.id;

      // 2. Delete removed existing images (storage + record)
      const removed = (product?.product_images ?? []).filter(
        (img) => !existingImages.some((cur) => cur.id === img.id),
      );
      for (const img of removed) {
        await deleteImage(img);
      }

      // 3. Renumber saved photos: contiguous sort_order, with the chosen
      //    cover at 0 (the catalog and product gallery both read the
      //    lowest sort_order first). When a not-yet-uploaded file is the
      //    cover, saved photos start at 1 so that upload can take slot 0.
      const orderedExisting = coverExistingId
        ? [
            existingImages.find((img) => img.id === coverExistingId)!,
            ...existingImages.filter((img) => img.id !== coverExistingId),
          ]
        : existingImages;
      const existingStart = coverFile ? 1 : 0;
      for (let i = 0; i < orderedExisting.length; i++) {
        const img = orderedExisting[i];
        const sortOrder = existingStart + i;
        if (img.sort_order === sortOrder) continue;
        const { error } = await supabase
          .from("product_images")
          .update({ sort_order: sortOrder })
          .eq("id", img.id);
        if (error) {
          setError(`Gagal memperbarui urutan foto: ${error.message}`);
          return;
        }
      }

      // 4. Upload new photos in display order — the cover first when it is
      //    a new file. Failures are collected instead of swallowed.
      const uploads: { file: File; sortOrder: number }[] = [];
      if (coverFile) uploads.push({ file: coverFile, sortOrder: 0 });
      const uploadBase = existingStart + orderedExisting.length;
      files
        .filter((file) => file !== coverFile)
        .forEach((file, i) => uploads.push({ file, sortOrder: uploadBase + i }));

      const failures: string[] = [];
      const failedFiles: File[] = [];
      for (const { file, sortOrder } of uploads) {
        const result = await uploadImage(file, productId, sortOrder);
        if (result.ok) continue;
        failures.push(`• ${file.name}: ${result.message}`);
        failedFiles.push(file);
      }

      // 5. Save social links. Existing rows are updated in place and
      //    new rows inserted — never re-inserted, or every edit would
      //    duplicate the whole list.
      const originalIds = new Set(
        (product?.product_social_links ?? []).map((link) => link.id),
      );
      const keptIds = new Set(
        socialLinks
          .filter((link) => originalIds.has(link.id))
          .map((link) => link.id),
      );
      const removedIds = [...originalIds].filter((id) => !keptIds.has(id));
      if (removedIds.length > 0) {
        const { error } = await supabase
          .from("product_social_links")
          .delete()
          .in("id", removedIds);
        if (error) {
          setError(`Gagal menghapus link social: ${error.message}`);
          return;
        }
      }

      for (const link of socialLinks) {
        const payload = {
          social_media: link.social_media,
          url: link.url,
          sort_order: link.sort_order,
        };
        const { error } = originalIds.has(link.id)
          ? await supabase
              .from("product_social_links")
              .update(payload)
              .eq("id", link.id)
          : await supabase.from("product_social_links").insert({
              id: link.id,
              product_id: productId,
              ...payload,
            });
        if (error) {
          setError(`Gagal menyimpan link social: ${error.message}`);
          return;
        }
      }

      // Photos and social links are written through the browser supabase
      // client (steps 2-5), so the API route can't purge for us — do it
      // here, after the last write and before the partial-failure return.
      await revalidatePublicCatalog();

      if (failures.length > 0) {
        // Stay on the page with the failed files still selected so the user
        // can retry without re-picking them. Uploads that succeeded are not
        // in `existingImages` yet, so drop the pick rather than renumbering
        // on top of what was just written.
        setCover(null);
        setFiles(failedFiles);
        setError(
          `Beberapa foto gagal disimpan — produk sudah tersimpan. Cek lalu simpan lagi.${"\n"}${failures.join("\n")}`,
        );
        return;
      }

      // A new product continues into its package contents; an edit goes
      // back to the list as before.
      router.push(
        isEdit
          ? "/admin/products"
          : `/admin/products/${productId}/edit?created=1#isi-paket`,
      );
      router.refresh();
    } catch (err) {
      // Network failure or any unexpected error — surface it instead of
      // leaving the button stuck with no feedback.
      setError(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan tak terduga saat menyimpan",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="p-6">
      <form onSubmit={handleSubmit} className="space-y-5">
        <Field className="gap-2 sm:grid-cols-2">
          <FieldLabel className="text-sm font-semibold">Sumber Produk</FieldLabel>
          <div className="space-y-3 sm:contents">
            <label
              className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm transition ${
                form.cost_source === "recipe"
                  ? "border-pink-500 bg-pink-50 text-foreground"
                  : "border-border text-muted-foreground hover:border-border"
              }`}
            >
              <input
                type="radio"
                name="cost_source"
                value="recipe"
                checked={form.cost_source === "recipe"}
                onChange={() => changeCostSource("recipe")}
                className="mt-0.5"
              />
              <span>
                <span className="block font-medium">Produk sendiri</span>
                <span className="block text-xs text-muted-foreground">
                  Biaya dari isi paket (bahan)
                </span>
              </span>
            </label>
            <label
              className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm transition ${
                form.cost_source === "vendor"
                  ? "border-pink-500 bg-pink-50 text-foreground"
                  : "border-border text-muted-foreground hover:border-border"
              }`}
            >
              <input
                type="radio"
                name="cost_source"
                value="vendor"
                checked={form.cost_source === "vendor"}
                onChange={() => changeCostSource("vendor")}
                className="mt-0.5"
              />
              <span>
                <span className="block font-medium">Produk vendor</span>
                <span className="block text-xs text-muted-foreground">
                  Beli jadi, biaya dari harga vendor
                </span>
              </span>
            </label>
          </div>
        </Field>

        <Field>
          <FieldLabel htmlFor="kategori">Kategori</FieldLabel>
          <div className="flex flex-wrap gap-2">
            <Select
              value={form.category_id}
              onValueChange={(value) => update("category_id", value as string)}
            >
              <SelectTrigger id="kategori" className="min-w-48 flex-1">
                <SelectValue placeholder="Pilih kategori" />
              </SelectTrigger>
              <SelectContent>
                {productCategories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>
                    {category.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCategoryError(null);
                setCategoryDialogOpen(true);
              }}
            >
              <PlusIcon className="h-4 w-4" />
              Tambah Kategori
            </Button>
            {form.category_id && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setProductSearch("");
                  setProductSearchOpen(true);
                }}
              >
                <SearchIcon className="h-4 w-4" />
                Cari Produk
              </Button>
            )}
          </div>
        </Field>

        <Field>
          <FieldLabel htmlFor="nama-produk">Nama Produk</FieldLabel>
          <Input
            type="text"
            required
            disabled={!form.category_id}
            value={form.name}
            onChange={(e) => update("name", e.target.value)}
            onBlur={checkProductName}
            id="nama-produk"
            aria-describedby="nama-produk-help nama-produk-check"
          />
          <p id="nama-produk-help" className="mt-1 text-xs text-muted-foreground">
            {form.category_id
              ? "Nama harus berbeda dari produk lain dalam kategori ini."
              : "Pilih kategori terlebih dahulu sebelum mengisi nama produk."}
          </p>
          {nameCheck?.key === nameCheckKey && nameCheck.message && (
            <p
              id="nama-produk-check"
              role={nameCheck.status === "duplicate" || nameCheck.status === "error" ? "alert" : "status"}
              className={
                nameCheck.status === "duplicate" || nameCheck.status === "error"
                  ? "mt-1 text-xs text-destructive"
                  : "mt-1 text-xs text-muted-foreground"
              }
            >
              {nameCheck.message}
            </p>
          )}
          {nameCheck?.key === nameCheckKey && nameCheck.status === "checking" && (
            <p id="nama-produk-check" className="mt-1 text-xs text-muted-foreground">
              Memeriksa nama…
            </p>
          )}
        </Field>

        <Field>
          <FieldLabel htmlFor="deskripsi">Deskripsi</FieldLabel>
          <Textarea
            value={form.description}
            onChange={(e) => update("description", e.target.value)}
            rows={3}
            id="deskripsi"
          />
        </Field>

        <FieldGroup className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="harga-rp">Harga (Rp)</FieldLabel>
            <MoneyInput
              required
              min={0}
              value={form.price}
              onValueChange={(value) => update("price", value)}
              id="harga-rp"
              placeholder="mis. 1.500.000"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="status">Katalog publik</FieldLabel>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 text-sm text-foreground h-[42px]">
              <input
                type="checkbox"
                checked={form.is_active === "true"}
                onChange={(e) =>
                  update("is_active", e.target.checked ? "true" : "false")
                }
                id="status"
              />
              Tampilkan di katalog publik
            </label>
          </Field>
        </FieldGroup>

        <Badge
          variant="outline"
          className={
            form.is_active === "true"
              ? "border-blue-200 text-blue-700 bg-blue/10 dark:border-blue-800 dark:text-blue-300"
              : "border-amber-200 text-amber-700 bg-amber/10 dark:border-amber-800 dark:text-amber-300"
          }
        >
          {form.is_active === "true"
            ? "Aktif di katalog"
            : "Disimpan sebagai draft"}
        </Badge>
        <p className="text-sm text-muted-foreground">
          {form.is_active === "true"
            ? "Produk akan tampil di katalog publik setelah disimpan."
            : "Produk disimpan sebagai draft dan tidak tampil di katalog sampai diaktifkan."}
        </p>

        {form.cost_source === "vendor" && (
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel htmlFor="vendor-wajib">Vendor</FieldLabel>
                <Select
                  value={form.vendor_id}
                  onValueChange={(h) => update("vendor_id", h as string)}
                >
                  <SelectTrigger id="vendor-wajib">
                    <SelectValue placeholder="Pilih vendor" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">Pilih vendor</SelectItem>
                    {vendors.map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.name}
                        {v.is_active ? "" : " (nonaktif)"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <FieldLabel htmlFor="harga-vendor-rp">Harga Vendor (Rp)</FieldLabel>
                <MoneyInput
                  required
                  min={0}
                  value={form.vendor_price}
                  onValueChange={(value) => update("vendor_price", value)}
                  placeholder="Harga beli dari vendor"
                  id="harga-vendor-rp"
                />
                {showMargin && (
                  <p
                    className={
                      margin < 0
                        ? "mt-1 text-xs font-medium text-destructive"
                        : "mt-1 text-xs text-muted-foreground"
                    }
                  >
                    Margin: Rp {margin.toLocaleString("id-ID")} (
                    {marginPct.toFixed(0)}%)
                  </p>
                )}
              </div>
            </FieldGroup>
        )}

        <div className="mt-4">
          <label className="text-sm font-semibold">Social Media Links</label>
          <p className="mt-1 text-xs text-muted-foreground">
            Link video/postingan yang dikenali akan diputar langsung di halaman
            produk. Link channel/profil/short link tetap bisa disimpan sebagai
            tautan biasa — peringatan di bawahnya hanya informasi, bukan
            penghalang.
          </p>
          <div className="mt-2 space-y-3">
            {socialLinks.map((link) => {
              const platform = link.social_media.trim().toLowerCase();
              const label =
                SOCIAL_PLATFORM_LABELS[platform] ?? link.social_media;
              const embed = resolveSocialEmbed(platform, link.url);
              return (
                <div
                  key={link.id}
                  className="rounded-lg border border-border p-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="break-all text-sm text-foreground">
                      <span className="font-medium">{label}</span>: {link.url}
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setSocialLinks((prev) =>
                          prev.filter((l) => l.id !== link.id),
                        )
                      }
                      className="text-xs font-medium text-destructive hover:text-destructive"
                      disabled={submitting}
                    >
                      Hapus
                    </button>
                  </div>
                  {embed ? (
                    <SocialEmbedFrame
                      embed={embed}
                      title={`Pratinjau ${label}`}
                      size="preview"
                      className="mt-2"
                    />
                  ) : (
                    <p className="mt-1 text-xs text-amber-600">
                      Link ini tidak bisa diputar — hanya tampil sebagai tautan
                      di halaman produk.
                    </p>
                  )}
                </div>
              );
            })}
            {/* Always available, including while creating a product —
                the rows are saved after the product id exists. */}
            {profileLinks.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
                <span className="text-xs font-medium text-muted-foreground">
                  Profil dari Pengaturan:
                </span>
                {profileLinks.map((link) => (
                  <a
                    key={link.platform}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setNewSocialMedia(link.platform)}
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                    })}
                  >
                    Buka {link.label}
                  </a>
                ))}
                <span className="text-xs text-muted-foreground">
                  Salin URL postingan dari profil, lalu tempel di bawah.
                </span>
              </div>
            )}
            <Card className="border border-dashed p-3">
                <FieldGroup className="flex flex-wrap items-center gap-2">
                  <Field>
                    <Select
                      value={newSocialMedia}
                      onValueChange={(h) => setNewSocialMedia(h as string)}
                      aria-label="Platform social media"
                    >
                      <SelectTrigger style={{ width: "110px" }}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="youtube">YouTube</SelectItem>
                        <SelectItem value="instagram">Instagram</SelectItem>
                        <SelectItem value="tiktok">TikTok</SelectItem>
                        <SelectItem value="facebook">Facebook</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field style={{ width: "240px" }}>
                    <FieldLabel>URL</FieldLabel>
                    <Input
                      type="text"
                      value={newSocialUrl}
                      onChange={(e) => setNewSocialUrl(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addSocialLink();
                        }
                      }}
                      placeholder="Tempel URL video/postingan"
                      aria-label="URL social media"
                      aria-invalid={
                        newSocialUrl.trim() !== "" && !newSocialIsHttp
                      }
                    />
                  </Field>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={addSocialLink}
                    disabled={submitting || !newSocialUrl.trim()}
                    className="flex-1"
                  >
                    Tambah
                  </Button>
                </FieldGroup>
                {newSocialUrl.trim() !== "" && !newSocialIsHttp && (
                  <p className="mt-2 text-xs text-destructive">
                    URL harus berupa alamat http:// atau https:// yang valid.
                  </p>
                )}
                {newSocialIsHttp && !newSocialCheck.ok && (
                  <p className="mt-2 text-xs text-amber-600">
                    {newSocialCheck.error} Link tetap bisa disimpan sebagai
                    tautan biasa.
                  </p>
                )}
                {newSocialCheck.ok && (
                  <SocialEmbedFrame
                    embed={newSocialCheck.embed}
                    title="Pratinjau link baru"
                    size="preview"
                    className="mt-2"
                  />
                )}
            </Card>
          </div>
        </div>

                                 <Field>
           <FieldLabel>Foto Produk</FieldLabel>
           <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-input px-4 py-6 text-center transition hover:border-ring hover:bg-muted/40">
             <ImageIcon className="h-6 w-6 text-muted-foreground" />
             <span className="text-sm text-muted-foreground">Klik untuk pilih foto</span>
             <span className="text-xs text-muted-foreground">
               JPG/PNG/WebP · maks {MAX_FILE_MB}MB · dikompres otomatis · bisa
               pilih beberapa
            </span>
             <input
               id="foto-produk-input"
               type="file"
               accept="image/*"
               multiple
               className="sr-only"
               onChange={addFiles}
             />
           </label>
           {(existingImages.length > 0 || files.length > 0) && (
             <>
               <p className="mt-2 text-xs text-muted-foreground">
                 Foto bertanda <strong>Utama</strong> yang tampil di katalog dan
                 menjadi foto pertama di halaman produk. Klik
                 &ldquo;Jadikan utama&rdquo; pada foto lain untuk menggantinya —
                 urutan disimpan saat Anda menekan Simpan.
               </p>

               <div className="mt-3 flex flex-wrap gap-4">
                 {existingImages.map((img) => (
                   <ExistingImage
                     key={img.id}
                     image={img}
                     isCover={img.id === coverExistingId}
                     onSetCover={() => setCover({ kind: "existing", id: img.id })}
                     onRemove={() => removeExistingImage(img.id)}
                   />
                 ))}
                 {files.map((file, i) => (
                   <FilePreview
                     key={`${file.name}-${i}`}
                     file={file}
                     isCover={file === coverFile}
                     onSetCover={() => setCover({ kind: "file", file })}
                     onRemove={() => removeFile(i)}
                   />
                 ))}
               </div>
             </>
           )}
         </Field>

        {error && (
          <p className="whitespace-pre-line rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-border pt-5">
          <Button
            type="button"
            variant="ghost"
            onClick={() => router.push("/admin/products")}
          >
            Batal
          </Button>
          {isEdit && (
            <div className="mr-auto flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" onClick={copyBookingLink}>
                <CopyIcon className="h-4 w-4" />
                Salin Tautan Booking
              </Button>
              {linkCopied && (
                <span role="status" className="text-xs text-muted-foreground">
                  Tautan berhasil disalin.
                </span>
              )}
              {copyLinkError && (
                <span role="alert" className="text-xs text-destructive">
                  {copyLinkError}
                </span>
              )}
            </div>
          )}
          <Button type="submit" disabled={submitting}>
            <PlusIcon className="h-4 w-4" />
            {submitting
              ? "Menyimpan…"
              : isEdit
                ? "Simpan Perubahan"
                : "Simpan Produk"}
          </Button>
        </div>
      </form>

      <Dialog
        open={categoryDialogOpen}
        onOpenChange={(open) => {
          setCategoryDialogOpen(open);
          if (!open) setCategoryError(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Tambah Kategori</DialogTitle>
            <DialogDescription>
              Kategori baru akan langsung dipilih untuk produk ini.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={addCategory} className="space-y-4">
            <Field>
              <FieldLabel htmlFor="nama-kategori-baru">Nama Kategori</FieldLabel>
              <Input
                id="nama-kategori-baru"
                autoFocus
                required
                value={newCategoryName}
                onChange={(event) => setNewCategoryName(event.target.value)}
                placeholder="Masukkan nama kategori"
              />
            </Field>
            {categoryError && (
              <p role="alert" className="text-sm text-destructive">
                {categoryError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setCategoryDialogOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={categorySaving || !newCategoryName.trim()}>
                {categorySaving ? "Menyimpan…" : "Tambah Kategori"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={productSearchOpen} onOpenChange={setProductSearchOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Cari Produk dalam Kategori</DialogTitle>
            <DialogDescription>
              Cari dan bandingkan produk di kategori {productCategories.find((category) => category.id === form.category_id)?.name ?? "terpilih"}. Produk tidak akan dihubungkan.
            </DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            value={productSearch}
            onChange={(event) => setProductSearch(event.target.value)}
            placeholder="Cari nama produk…"
            aria-label="Cari produk"
          />
          {productSearchLoading && (
            <p role="status" className="py-6 text-center text-sm text-muted-foreground">
              Memuat produk…
            </p>
          )}
          {productSearchError && (
            <p role="alert" className="py-4 text-sm text-destructive">
              {productSearchError}
            </p>
          )}
          {!productSearchLoading && !productSearchError && productSearchResults.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Tidak ada produk yang ditemukan.
            </p>
          )}
          {!productSearchLoading && productSearchResults.length > 0 && (
            <ul className="max-h-[55vh] space-y-2 overflow-y-auto">
              {productSearchResults.map((result) => {
                const coverImage = [...(result.product_images ?? [])].sort(
                  (a, b) => a.sort_order - b.sort_order,
                )[0]?.image_url;
                return (
                  <li
                    key={result.id}
                    className="flex items-center gap-3 rounded-lg border border-border p-3"
                  >
                    {coverImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={coverImage}
                        alt=""
                        className="h-16 w-16 shrink-0 rounded-md object-cover"
                      />
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-md bg-muted text-[10px] text-muted-foreground">
                        Tanpa foto
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">
                        {result.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {result.categories?.name ?? "Tanpa kategori"}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-semibold text-foreground">
                      Rp {Number(result.price).toLocaleString("id-ID")}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}