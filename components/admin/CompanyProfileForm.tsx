"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { compressImage } from "@/lib/compress-image";
import type { CompanyProfile } from "@/lib/types";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { btnPrimary } from "./ui";
import { ImageIcon } from "./icons";

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_MB = 10;

type Props = { profile: CompanyProfile };

export default function CompanyProfileForm({ profile }: Props) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const faviconInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    company_name: profile.company_name,
    address: profile.address ?? "",
    phone: profile.phone ?? "",
    whatsapp_number: profile.whatsapp_number ?? "",
    email: profile.email ?? "",
    instagram_url: profile.instagram_url ?? "",
    facebook_url: profile.facebook_url ?? "",
    tiktok_url: profile.tiktok_url ?? "",
  });
  const [logoUrl, setLogoUrl] = useState(profile.logo_url);
  const [faviconUrl, setFaviconUrl] = useState(profile.favicon_url ?? null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  function update(key: keyof typeof form, value: string) {
    setSaved(false);
    setForm((f) => ({ ...f, [key]: value }));
  }

  /** Best-effort removal of the previous logo object (ProductForm pattern). */
  async function deleteOldLogo(url: string) {
    const path = url.split("/company-assets/")[1];
    if (path) {
      await supabase.storage.from("company-assets").remove([path]);
    }
  }

  async function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError("Logo harus berupa JPG, PNG, atau WebP.");
      return;
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`Ukuran logo maksimal ${MAX_FILE_MB}MB.`);
      return;
    }

    setSaving(true);
    setError(null);
    setSaved(false);

    try {
      const compressed = await compressImage(file, 800);
      const ext =
        compressed.type === "image/png"
          ? "png"
          : compressed.type === "image/webp"
            ? "webp"
            : "jpg";
      const path = `logo/${Date.now()}-logo.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("company-assets")
        .upload(path, compressed);
      if (uploadError) throw uploadError;

      const { data } = supabase.storage
        .from("company-assets")
        .getPublicUrl(path);
      const newUrl = data.publicUrl;

      const res = await fetch("/api/admin/company-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ logo_url: newUrl }),
      });
      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.error ?? "Gagal menyimpan logo");
      }

      const oldUrl = logoUrl;
      setLogoUrl(newUrl);
      setSaved(true);
      router.refresh();

      if (oldUrl) await deleteOldLogo(oldUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengunggah logo");
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveLogo() {
    setSaving(true);
    setError(null);
    setSaved(false);

    try {
      const res = await fetch("/api/admin/company-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ logo_url: "" }),
      });
      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.error ?? "Gagal menghapus logo");
      }

      const oldUrl = logoUrl;
      setLogoUrl(null);
      router.refresh();

      if (oldUrl) await deleteOldLogo(oldUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menghapus logo");
    } finally {
      setSaving(false);
    }
  }

  async function handleFaviconChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError("Ikon tab harus berupa JPG, PNG, atau WebP.");
      return;
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`Ukuran ikon tab maksimal ${MAX_FILE_MB}MB.`);
      return;
    }

    setSaving(true);
    setError(null);
    setSaved(false);

    try {
      const compressed = await compressImage(file, 512);
      const ext =
        compressed.type === "image/png"
          ? "png"
          : compressed.type === "image/webp"
            ? "webp"
            : "jpg";
      const path = `favicon/${Date.now()}-favicon.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("company-assets")
        .upload(path, compressed);
      if (uploadError) throw uploadError;

      const { data } = supabase.storage
        .from("company-assets")
        .getPublicUrl(path);
      const newUrl = data.publicUrl;

      const res = await fetch("/api/admin/company-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ favicon_url: newUrl }),
      });
      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.error ?? "Gagal menyimpan ikon tab");
      }

      const oldUrl = faviconUrl;
      setFaviconUrl(newUrl);
      setSaved(true);
      router.refresh();

      if (oldUrl) await deleteOldLogo(oldUrl);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal mengunggah ikon tab",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveFavicon() {
    setSaving(true);
    setError(null);
    setSaved(false);

    try {
      const res = await fetch("/api/admin/company-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ favicon_url: "" }),
      });
      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.error ?? "Gagal menghapus ikon tab");
      }

      const oldUrl = faviconUrl;
      setFaviconUrl(null);
      router.refresh();

      if (oldUrl) await deleteOldLogo(oldUrl);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal menghapus ikon tab",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);

    try {
      const res = await fetch("/api/admin/company-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.error ?? "Gagal menyimpan pengaturan");
      }

      setSaved(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal menyimpan pengaturan");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <h2 className="mb-4 text-base font-semibold text-foreground">
        Profil Perusahaan
      </h2>

      {error && (
        <p className="mb-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="mb-4 flex items-center gap-4">
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logoUrl}
            alt="Logo perusahaan"
            className="h-20 w-20 rounded-lg border border-border object-contain"
          />
        ) : (
          <span className="flex h-20 w-20 items-center justify-center rounded-lg border border-dashed border-input text-muted-foreground">
            <ImageIcon className="h-6 w-6" />
          </span>
        )}
        <div className="space-y-1.5">
          <div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={saving}
              className={btnPrimary}
            >
              {logoUrl ? "Ganti Logo" : "Unggah Logo"}
            </button>
            <Input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_TYPES.join(",")}
              onChange={handleLogoChange}
              className="hidden"
            />
          </div>
          {logoUrl && (
            <button
              type="button"
              onClick={handleRemoveLogo}
              disabled={saving}
              className="text-xs font-medium text-destructive transition hover:text-destructive disabled:opacity-50"
            >
              Hapus logo
            </button>
          )}
        </div>
      </div>

      <p className="mb-4 text-xs text-muted-foreground">
        Logo ini dipakai di invoice, panel admin, dan layar loading. Tanpa logo,
        panel memakai logo Dyasaka bawaan.
      </p>

      <div className="mb-4 flex items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={faviconUrl ?? "/brand/wayang-favicon.svg"}
          alt="Ikon tab browser"
          className="h-20 w-20 rounded-lg border border-border bg-muted object-contain p-1"
        />
        <div className="space-y-1.5">
          <div>
            <button
              type="button"
              onClick={() => faviconInputRef.current?.click()}
              disabled={saving}
              className={btnPrimary}
            >
              {faviconUrl ? "Ganti Ikon Tab" : "Unggah Ikon Tab"}
            </button>
            <Input
              ref={faviconInputRef}
              type="file"
              accept={ACCEPTED_TYPES.join(",")}
              onChange={handleFaviconChange}
              className="hidden"
            />
          </div>
          {faviconUrl && (
            <button
              type="button"
              onClick={handleRemoveFavicon}
              disabled={saving}
              className="text-xs font-medium text-destructive transition hover:text-destructive disabled:opacity-50"
            >
              Pakai ikon bawaan
            </button>
          )}
        </div>
      </div>

      <p className="mb-4 text-xs text-muted-foreground">
        Ikon tab browser (favicon). Ukuran disarankan 512 × 512 piksel, bentuk
        persegi. Minimal 64 × 64 piksel. Format PNG, JPG, atau WebP, maksimal 10
        MB. Tanpa ikon khusus, dipakai ikon wayang bawaan.
      </p>

      <div className="mb-4">
        <Label htmlFor="company_name" className="mb-1.5">
          Nama Perusahaan
        </Label>
        <Input
          id="company_name"
          type="text"
          required
          value={form.company_name}
          onChange={(e) => update("company_name", e.target.value)}
        />
      </div>

      <div className="mb-4">
        <Label htmlFor="address" className="mb-1.5">
          Alamat
        </Label>
        <Textarea
          id="address"
          rows={2}
          value={form.address}
          onChange={(e) => update("address", e.target.value)}
        />
      </div>

      <div className="mb-4">
        <Label htmlFor="whatsapp_number" className="mb-1.5">
          Nomor WhatsApp
        </Label>
        <Input
          id="whatsapp_number"
          type="text"
          placeholder="6285784622211"
          value={form.whatsapp_number}
          onChange={(e) => update("whatsapp_number", e.target.value)}
        />
        <p className="mt-1.5 text-xs text-muted-foreground">
          Dipakai untuk tombol WhatsApp di halaman publik. Tulis nomor lengkap,
          misalnya 6285784622211 atau 0857-8462-2211.
        </p>
      </div>

      <div className="mb-4 grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="phone" className="mb-1.5">
            Telepon
          </Label>
          <Input
            id="phone"
            type="text"
            value={form.phone}
            onChange={(e) => update("phone", e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="email" className="mb-1.5">
            Email
          </Label>
          <Input
            id="email"
            type="email"
            value={form.email}
            onChange={(e) => update("email", e.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <Label htmlFor="instagram_url" className="mb-1.5">
            Instagram
          </Label>
          <Input
            id="instagram_url"
            type="url"
            placeholder="https://instagram.com/…"
            value={form.instagram_url}
            onChange={(e) => update("instagram_url", e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="facebook_url" className="mb-1.5">
            Facebook
          </Label>
          <Input
            id="facebook_url"
            type="url"
            placeholder="https://facebook.com/…"
            value={form.facebook_url}
            onChange={(e) => update("facebook_url", e.target.value)}
          />
        </div>
        <div>
          <Label htmlFor="tiktok_url" className="mb-1.5">
            TikTok
          </Label>
          <Input
            id="tiktok_url"
            type="url"
            placeholder="https://tiktok.com/…"
            value={form.tiktok_url}
            onChange={(e) => update("tiktok_url", e.target.value)}
          />
        </div>
      </div>

      <div className="mt-5 flex items-center gap-3">
        <button type="submit" disabled={saving} className={btnPrimary}>
          {saving ? "Menyimpan…" : "Simpan"}
        </button>
        {saved && (
          <span className="text-sm text-emerald-600">Tersimpan</span>
        )}
      </div>
    </form>
  );
}
