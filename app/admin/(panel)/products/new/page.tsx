"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Category, CompanyProfile, Vendor } from "@/lib/types";
import type { RecipeCatalogItem } from "@/components/admin/RecipePanel";
import type { CopySourceProduct } from "@/components/admin/ProductCreateExtras";
import ProductForm from "@/components/admin/ProductForm";
import { BackLink, Breadcrumbs } from "@/components/admin/ui";

export default function NewProductPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [catalog, setCatalog] = useState<RecipeCatalogItem[]>([]);
  const [copySources, setCopySources] = useState<CopySourceProduct[]>([]);
  const [profile, setProfile] = useState<CompanyProfile | null>(null);

  useEffect(() => {
    supabase
      .from("categories")
      .select("*")
      .then(({ data }) => setCategories((data ?? []) as Category[]));
    supabase
      .from("vendors")
      .select("*")
      .order("name")
      .then(({ data }) => setVendors((data ?? []) as Vendor[]));
    supabase
      .from("items")
      .select(
        "id, name, item_category, type, quantity_owned, base_unit, item_variants(id, color, size, current_price)",
      )
      .order("name")
      .then(({ data }) =>
        setCatalog((data ?? []) as unknown as RecipeCatalogItem[]),
      );
    supabase
      .from("products")
      .select("id, name")
      .order("name")
      .then(({ data }) =>
        setCopySources((data ?? []) as CopySourceProduct[]),
      );
    supabase
      .from("company_profile")
      .select("*")
      .limit(1)
      .maybeSingle()
      .then(({ data }) =>
        setProfile((data ?? null) as CompanyProfile | null),
      );
  }, []);

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6">
        <div className="flex items-center justify-between gap-4">
          <Breadcrumbs
            items={[
              { label: "Dashboard", href: "/admin" },
              { label: "Produk", href: "/admin/products" },
              { label: "Tambah Produk" },
            ]}
          />
          <BackLink href="/admin/products" />
        </div>
        <h1 className="mt-4 text-2xl font-semibold text-foreground">
          Tambah Produk
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Tambahkan dekorasi baru ke katalog
        </p>
      </div>

      <ProductForm
        categories={categories}
        vendors={vendors}
        catalog={catalog}
        copySources={copySources}
        profile={profile}
      />
    </div>
  );
}
