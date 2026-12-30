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
import { useSnackbar } from "./Snackbar";
import { ImageIcon, PlusIcon } from "./icons";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/ui/money-input";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CopyIcon,
  Loader2Icon,
  SearchIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";


function FormSection({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  /** Optional control shown to the right of the title. */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4 p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            {title}
          </h2>
          {description && (
            <p className="text-sm text-muted-foreground">{description}</p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

/**
 * Carousel for the saved social links: one preview at a time, with the
 * platform name and a remove button in the header. The URL is not shown
 * to keep the card clean; arrows (and a counter) move between slides.
 */
function SocialLinksCarousel({
  links,
  savedIds,
  submitting,
  onRemove,
}: {
  links: ProductSocialLink[];
  /** IDs already stored in the database; anything else is a pending add. */
  savedIds: Set<string>;
  submitting: boolean;
  onRemove: (id: string) => void;
}) {
  const [index, setIndex] = useState(0);
  if (links.length === 0) return null;

  const safeIndex = Math.min(index, links.length - 1);
  const link = links[safeIndex];
  const platform = link.social_media.trim().toLowerCase();
  const label = SOCIAL_PLATFORM_LABELS[platform] ?? link.social_media;
  const embed = resolveSocialEmbed(platform, link.url);
  const multiple = links.length > 1;
  const go = (delta: number) =>
    setIndex((safeIndex + delta + links.length) % links.length);

  return (
    <div className="rounded-xl border border-border p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Badge variant="outline">{label}</Badge>
          {!savedIds.has(link.id) && (
            <Badge variant="warning">Belum disimpan</Badge>
          )}
          {multiple && (
            <span className="text-xs tabular-nums text-muted-foreground">
              {safeIndex + 1} / {links.length}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => onRemove(link.id)}
          className="shrink-0 text-xs font-medium text-destructive underline-offset-2 hover:underline disabled:opacity-50"
          disabled={submitting}
        >
          Hapus
        </button>
      </div>
      <div className="mt-3 flex items-center justify-center gap-2">
        {multiple && (
          <button
            type="button"
            onClick={() => go(-1)}
            aria-label="Media sebelumnya"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border text-foreground hover:bg-muted disabled:opacity-50"
            disabled={submitting}
          >
            <ChevronLeftIcon className="h-4 w-4" />
          </button>
        )}
        <div className="flex min-w-0 flex-1 justify-center">
          {embed ? (
            <SocialEmbedFrame
              embed={embed}
              title={`Pratinjau ${label}`}
              size="preview"
            />
          ) : (
            <p className="py-6 text-center text-xs text-amber-600 dark:text-amber-400">
              Link ini tidak bisa diputar — hanya tampil sebagai tautan di
              halaman produk.
            </p>
          )}
        </div>
        {multiple && (
          <button
            type="button"
            onClick={() => go(1)}
            aria-label="Media berikutnya"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border text-foreground hover:bg-muted disabled:opacity-50"
            disabled={submitting}
          >
            <ChevronRightIcon className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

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
  const { showSnackbar } = useSnackbar();
  const isEdit = Boolean(product);

  const [addedCategories, setAddedCategories] = useState<Category[]>([]);
  const productCategories = useMemo(() => {
    const seen = new Set(categories.map((category) => category.id));
    return [
      ...categories,
      ...addedCategories.filter((category) => !seen.has(category.id)),
    ];
  }, [categories, addedCategories]);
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
  // Row IDs already written to product_social_links. A link added with
  // "Tambah" only lives in local state until the form is saved, so this set
  // drives the "Belum disimpan" marker and the unsaved-changes note.
  const [savedSocialIds, setSavedSocialIds] = useState<Set<string>>(
    () => new Set((product?.product_social_links ?? []).map((l) => l.id)),
  );
  // Unsaved = a pending added link, or a stored link that was removed.
  const socialDirty =
    socialLinks.some((l) => !savedSocialIds.has(l.id)) ||
    [...savedSocialIds].some((id) => !socialLinks.some((l) => l.id === id));
  const [newSocialMedia, setNewSocialMedia] = useState("youtube");
  const [newSocialUrl, setNewSocialUrl] = useState("");
  const [profileDialogOpen, setProfileDialogOpen] = useState(false);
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
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [error]);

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
      setAddedCategories((current) =>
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
    setLinkCopied(false);
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/product/${product.id}`,
      );
      setLinkCopied(true);
    } catch {
      showSnackbar(
        "Tautan tidak dapat disalin. Salin alamat halaman produk secara manual.",
        "error",
      );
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
      // randomUUID is only available in secure contexts (https/localhost).
      // The admin panel is also opened over plain http on the LAN, so fall
      // back to a random string for the temporary client-side key.
      id:
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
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

      const newlySavedSocialIds: string[] = [];
      for (const link of socialLinks) {
        const payload = {
          social_media: link.social_media,
          url: link.url,
          sort_order: link.sort_order,
        };
        const { data, error } = originalIds.has(link.id)
          ? await supabase
              .from("product_social_links")
              .update(payload)
              .eq("id", link.id)
          : await supabase
              .from("product_social_links")
              .insert({ product_id: productId, ...payload })
              .select("id")
              .single();
        if (error) {
          setError(`Gagal menyimpan link social: ${error.message}`);
          return;
        }
        // Only new links carry a temporary client-side id; swap it for the
        // real row id the database generated so other links are untouched.
        if (!originalIds.has(link.id)) {
          const savedId = (data as { id?: string } | null)?.id;
          if (savedId) {
            newlySavedSocialIds.push(savedId);
            setSocialLinks((prev) =>
              prev.map((item) =>
                item.id === link.id ? { ...item, id: savedId } : item,
              ),
            );
          }
        }
      }
      // Reflect what is now stored: kept originals plus the inserted rows.
      setSavedSocialIds(
        new Set([
          ...[...originalIds].filter((id) => !removedIds.includes(id)),
          ...newlySavedSocialIds,
        ]),
      );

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

  const radioCardClass = (selected: boolean) =>
    cn(
      "flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
      selected
        ? "border-pink-500 bg-pink-500/10 text-foreground"
        : "border-border text-muted-foreground hover:border-pink-500/40 hover:bg-muted/40",
    );

  const catalogActive = form.is_active === "true";

  return (
    <Card className="p-0">
      <form onSubmit={handleSubmit} className="divide-y divide-border">
        <FormSection
          title="Informasi produk"
          description="Data dasar yang tampil di katalog."
        >
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium text-foreground">
              Sumber Produk
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <label className={radioCardClass(form.cost_source === "recipe")}>
                <input
                  type="radio"
                  name="cost_source"
                  value="recipe"
                  checked={form.cost_source === "recipe"}
                  onChange={() => changeCostSource("recipe")}
                  className="mt-0.5 accent-pink-600"
                />
                <span>
                  <span className="block font-medium text-foreground">
                    Produk sendiri
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    Biaya dari isi paket (bahan)
                  </span>
                </span>
              </label>
              <label className={radioCardClass(form.cost_source === "vendor")}>
                <input
                  type="radio"
                  name="cost_source"
                  value="vendor"
                  checked={form.cost_source === "vendor"}
                  onChange={() => changeCostSource("vendor")}
                  className="mt-0.5 accent-pink-600"
                />
                <span>
                  <span className="block font-medium text-foreground">
                    Produk vendor
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    Beli jadi, biaya dari harga vendor
                  </span>
                </span>
              </label>
            </div>
          </fieldset>

          <Field>
            <FieldLabel htmlFor="kategori">Kategori</FieldLabel>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={form.category_id}
                onValueChange={(value) =>
                  update("category_id", value as string)
                }
              >
                <SelectTrigger
                  id="kategori"
                  className="min-w-48 flex-1 basis-48"
                >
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
                  Cek Produk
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
            <p
              id="nama-produk-help"
              className="text-xs text-muted-foreground"
            >
              {form.category_id
                ? "Nama harus berbeda dari produk lain dalam kategori ini."
                : "Pilih kategori terlebih dahulu sebelum mengisi nama produk."}
            </p>
            {nameCheck?.key === nameCheckKey && nameCheck.message && (
              <p
                id="nama-produk-check"
                role={
                  nameCheck.status === "duplicate" ||
                  nameCheck.status === "error"
                    ? "alert"
                    : "status"
                }
                className={
                  nameCheck.status === "duplicate" ||
                  nameCheck.status === "error"
                    ? "text-xs font-medium text-destructive"
                    : "text-xs font-medium text-emerald-700 dark:text-emerald-400"
                }
              >
                {nameCheck.message}
              </p>
            )}
            {nameCheck?.key === nameCheckKey &&
              nameCheck.status === "checking" && (
                <p
                  id="nama-produk-check"
                  className="flex items-center gap-1.5 text-xs text-muted-foreground"
                >
                  <Loader2Icon className="h-3.5 w-3.5 animate-spin" />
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
        </FormSection>

        <FormSection
          title="Harga dan katalog"
          description="Atur harga jual dan status tampil produk."
        >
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
              <label
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50",
                  catalogActive
                    ? "border-emerald-500/60 bg-emerald-500/10 dark:border-emerald-500/40"
                    : "border-border hover:bg-muted/40",
                )}
              >
                <input
                  type="checkbox"
                  checked={catalogActive}
                  onChange={(e) =>
                    update("is_active", e.target.checked ? "true" : "false")
                  }
                  id="status"
                  className="mt-0.5 accent-pink-600"
                />
                <span>
                  <span className="block font-medium text-foreground">
                    Tampilkan di katalog publik
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {catalogActive
                      ? "Produk tampil setelah disimpan."
                      : "Produk disimpan sebagai draft dan tidak tampil di katalog."}
                  </span>
                </span>
              </label>
            </Field>
          </FieldGroup>

          {form.cost_source === "vendor" && (
            <div className="space-y-4 rounded-xl border border-border bg-muted/30 p-4">
              <FieldGroup className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="vendor-wajib">Vendor</FieldLabel>
                  <Select
                    value={form.vendor_id}
                    onValueChange={(h) => update("vendor_id", h as string)}
                  >
                    <SelectTrigger id="vendor-wajib" className="w-full">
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
                </Field>
                <Field>
                  <FieldLabel htmlFor="harga-vendor-rp">
                    Harga Vendor (Rp)
                  </FieldLabel>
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
                      className={cn(
                        "mt-1 inline-flex w-fit rounded-md px-2 py-1 text-xs font-medium",
                        margin < 0
                          ? "bg-destructive/10 text-destructive"
                          : "bg-muted text-muted-foreground",
                      )}
                    >
                      Margin: Rp {margin.toLocaleString("id-ID")} (
                      {marginPct.toFixed(0)}%)
                    </p>
                  )}
                </Field>
              </FieldGroup>
            </div>
          )}
        </FormSection>

        <FormSection
          title="Foto produk"
          description="Foto bertanda Utama tampil di katalog dan menjadi foto pertama di halaman produk."
        >
          <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-input px-4 py-8 text-center transition-colors hover:border-pink-500/50 hover:bg-muted/40 has-[:focus-visible]:border-ring has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50">
            <ImageIcon className="h-6 w-6 text-muted-foreground" />
            <span className="text-sm font-medium text-foreground">
              Klik untuk pilih foto
            </span>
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
              <p className="text-xs text-muted-foreground">
                Klik &ldquo;Jadikan utama&rdquo; pada foto lain untuk
                menggantinya. Urutan disimpan saat Anda menekan Simpan.
              </p>
              <div className="flex flex-wrap gap-4">
                {existingImages.map((img) => (
                  <ExistingImage
                    key={img.id}
                    image={img}
                    isCover={img.id === coverExistingId}
                    onSetCover={() =>
                      setCover({ kind: "existing", id: img.id })
                    }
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
        </FormSection>

        <FormSection
          title="Media sosial"
          description="Link yang dikenali diputar di halaman produk. Perubahan baru tersimpan setelah Anda menekan Simpan."
          action={
            profileLinks.length > 0 ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setProfileDialogOpen(true)}
                >
                  Lihat social media
                </Button>
                <Dialog
                  open={profileDialogOpen}
                  onOpenChange={setProfileDialogOpen}
                >
                  <DialogContent className="max-w-sm">
                    <DialogHeader>
                      <DialogTitle>Social media dari Pengaturan</DialogTitle>
                      <DialogDescription>
                        Buka profil, salin URL postingan.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="flex flex-col gap-2">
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
                            className: "justify-start",
                          })}
                        >
                          Buka {link.label}
                        </a>
                      ))}
                    </div>
                  </DialogContent>
                </Dialog>
              </>
            ) : undefined
          }
        >
          <div className="space-y-3">
            <SocialLinksCarousel
              links={socialLinks}
              savedIds={savedSocialIds}
              submitting={submitting}
              onRemove={(id) =>
                setSocialLinks((prev) => prev.filter((l) => l.id !== id))
              }
            />

            <div className="space-y-3 rounded-xl border border-dashed border-border p-3">
              <div className="grid gap-3 sm:grid-cols-[140px_minmax(0,1fr)_auto] sm:items-end">
                <Field>
                  <FieldLabel htmlFor="social-platform">Platform</FieldLabel>
                  <Select
                    value={newSocialMedia}
                    onValueChange={(h) => setNewSocialMedia(h as string)}
                  >
                    <SelectTrigger id="social-platform" className="w-full">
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
                <Field>
                  <FieldLabel htmlFor="social-url">URL</FieldLabel>
                  <Input
                    id="social-url"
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
                    aria-invalid={newSocialUrl.trim() !== "" && !newSocialIsHttp}
                  />
                </Field>
                <Button
                  type="button"
                  variant="outline"
                  onClick={addSocialLink}
                  disabled={submitting || !newSocialUrl.trim()}
                  className="w-full sm:w-auto"
                >
                  <PlusIcon className="h-4 w-4" />
                  Tambah
                </Button>
              </div>
              {newSocialUrl.trim() !== "" && !newSocialIsHttp && (
                <p className="text-xs text-destructive">
                  URL harus berupa alamat http:// atau https:// yang valid.
                </p>
              )}
              {newSocialIsHttp && !newSocialCheck.ok && (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  {newSocialCheck.error} Link tetap bisa disimpan sebagai
                  tautan biasa.
                </p>
              )}
              {newSocialCheck.ok && (
                <SocialEmbedFrame
                  embed={newSocialCheck.embed}
                  title="Pratinjau link baru"
                  size="preview"
                />
              )}
            </div>

            {socialDirty ? (
              <p
                role="status"
                className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground"
              >
                Belum disimpan. Tekan{" "}
                <span className="font-semibold">
                  {isEdit ? "Simpan Perubahan" : "Simpan Produk"}
                </span>{" "}
                di bawah.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Link baru tersimpan setelah Anda menekan{" "}
                <span className="font-medium">
                  {isEdit ? "Simpan Perubahan" : "Simpan Produk"}
                </span>
                .
              </p>
            )}
          </div>
        </FormSection>

        <div className="space-y-4 p-4 sm:p-6">
          {error && (
            <p
              ref={errorRef}
              role="alert"
              className="whitespace-pre-line rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              {isEdit && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={copyBookingLink}
                  >
                    <CopyIcon className="h-4 w-4" />
                    Salin Tautan Booking
                  </Button>
                  {linkCopied && (
                    <span
                      role="status"
                      className="text-xs text-muted-foreground"
                    >
                      Tautan berhasil disalin.
                    </span>
                  )}
                </>
              )}
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push("/admin/products")}
                className="w-full sm:w-auto"
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto"
              >
                {submitting ? (
                  <Loader2Icon className="h-4 w-4 animate-spin" />
                ) : isEdit ? (
                  <CheckIcon className="h-4 w-4" />
                ) : (
                  <PlusIcon className="h-4 w-4" />
                )}
                {submitting
                  ? "Menyimpan…"
                  : isEdit
                    ? "Simpan Perubahan"
                    : "Simpan Produk"}
              </Button>
            </div>
          </div>
        </div>
      </form>

      <Dialog
        open={categoryDialogOpen}
        onOpenChange={(open) => {
          setCategoryDialogOpen(open);
          if (!open) setCategoryError(null);
        }}
      >
        <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Tambah Kategori</DialogTitle>
            <DialogDescription>
              Kategori baru akan langsung dipilih untuk produk ini.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={addCategory} className="space-y-4">
            <Field>
              <FieldLabel htmlFor="nama-kategori-baru">
                Nama Kategori
              </FieldLabel>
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
              <Button
                type="submit"
                disabled={categorySaving || !newCategoryName.trim()}
              >
                {categorySaving ? "Menyimpan…" : "Tambah Kategori"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={productSearchOpen} onOpenChange={setProductSearchOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Cek Produk dalam Kategori</DialogTitle>
            <DialogDescription>
              Cek dan bandingkan produk di kategori{" "}
              {productCategories.find(
                (category) => category.id === form.category_id,
              )?.name ?? "terpilih"}
              . Produk tidak akan dihubungkan.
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
            <p
              role="status"
              className="py-6 text-center text-sm text-muted-foreground"
            >
              Memuat produk…
            </p>
          )}
          {productSearchError && (
            <p role="alert" className="py-4 text-sm text-destructive">
              {productSearchError}
            </p>
          )}
          {!productSearchLoading &&
            !productSearchError &&
            productSearchResults.length === 0 && (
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
                      <p className="mt-0.5 text-sm font-semibold text-foreground">
                        Rp {Number(result.price).toLocaleString("id-ID")}
                      </p>
                    </div>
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
