import { createServerSupabase } from "@/lib/supabase-server";
import { notFound } from "next/navigation";
import type {
  Category,
  CompanyProfile,
  ProductChecklistTemplate,
  Vendor,
} from "@/lib/types";
import ProductForm from "@/components/admin/ProductForm";
import RecipePanel, {
  type RecipeCatalogItem,
  type RecipeRow,
} from "@/components/admin/RecipePanel";
import ChecklistTemplatePanel from "@/components/admin/ChecklistTemplatePanel";
import ProductCopyPanel from "@/components/admin/ProductCopyPanel";
import { BackLink, Breadcrumbs } from "@/components/admin/ui";

export default async function EditProductPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const params = await props.params;
  const searchParams = await props.searchParams;
  const justCreated = searchParams.created === "1";
  const supabase = await createServerSupabase();

  const [
    { data: product },
    { data: categories },
    { data: catalog },
    { data: vendors },
    { data: templates },
    { data: copySources },
    { data: profile },
  ] = await Promise.all([
    supabase
      .from("products")
      .select(
        "*, product_images(*), product_social_links(*), product_items(id, product_id, item_variant_id, parent_id, quantity, is_included, is_show_public, item_variants(color, size, current_price, items(name, base_unit)))",
      )
      .eq("id", params.id)
      .single(),
    supabase.from("categories").select("*").order("name"),
    supabase
      .from("items")
      .select(
        "id, name, item_category, type, quantity_owned, item_variants(id, color, size, current_price)",
      )
      .order("name"),
    supabase.from("vendors").select("*").order("name"),
    supabase
      .from("product_checklist_templates")
      .select("*")
      .eq("product_id", params.id)
      .order("sort_order"),
    supabase
      .from("products")
      .select("id, name, categories(name)")
      .neq("id", params.id)
      .order("name"),
    supabase.from("company_profile").select("*").limit(1).maybeSingle(),
  ]);

  if (!product) {
    notFound();
  }

  // Child→parent embeds come back as objects, not arrays.
  const recipe = (product.product_items ?? []) as unknown as RecipeRow[];
  const catalogItems = (catalog ?? []) as unknown as RecipeCatalogItem[];

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6">
        <div className="flex items-center justify-between gap-4">
          <Breadcrumbs
            items={[
              { label: "Dashboard", href: "/admin" },
              { label: "Produk", href: "/admin/products" },
              { label: product.name },
              { label: "Ubah" },
            ]}
          />
          <BackLink href="/admin/products" />
        </div>
        <h1 className="mt-4 text-2xl font-semibold text-foreground">
          Ubah Produk
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{product.name}</p>
      </div>

      {justCreated && (
        <p className="mb-6 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-sm text-blue-700 dark:text-blue-300">
          Produk berhasil dibuat. Lengkapi isi paket dan template checklist di
          bawah.
        </p>
      )}

      <nav
        aria-label="Bagian produk"
        className="mb-8 flex flex-wrap gap-2"
      >
        <a
          href="#salin-produk"
          className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground transition hover:border-pink-500/40 hover:text-foreground"
        >
          Salin dari Produk Lain
        </a>
        <a
          href="#isi-paket"
          className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground transition hover:border-pink-500/40 hover:text-foreground"
        >
          Isi Paket
          <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">
            {recipe.length}
          </span>
        </a>
        <a
          href="#template-checklist"
          className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-sm font-medium text-muted-foreground transition hover:border-pink-500/40 hover:text-foreground"
        >
          Template Checklist
          <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">
            {(templates ?? []).length}
          </span>
        </a>
      </nav>

      <div className="space-y-8">
        <ProductForm
          categories={(categories ?? []) as Category[]}
          vendors={(vendors ?? []) as Vendor[]}
          profile={(profile ?? null) as CompanyProfile | null}
          product={product}
        />

        <div id="salin-produk" className="scroll-mt-24">
          <ProductCopyPanel
            productId={product.id}
            existingItems={recipe.map((row) => ({
              id: row.id,
              item_variant_id: row.item_variant_id,
            }))}
            existingTemplates={(
              (templates ?? []) as unknown as ProductChecklistTemplate[]
            ).map((row) => ({
              id: row.id,
              phase: row.phase,
              label: row.label,
            }))}
            copySources={(
              (copySources ?? []) as unknown as {
                id: string;
                name: string;
                categories: { name: string } | null;
              }[]
            ).map((row) => ({
              id: row.id,
              name: row.name,
              category: row.categories?.name ?? "Tanpa kategori",
            }))}
          />
        </div>

        <div id="isi-paket" className="scroll-mt-24">
          <RecipePanel
            productId={product.id}
            productItems={recipe}
            catalog={catalogItems}
            defaultOpen={justCreated}
            costSource={product.cost_source}
          />
        </div>

        <div id="template-checklist" className="scroll-mt-24">
          <ChecklistTemplatePanel
            productId={product.id}
            templates={
              (templates ?? []) as unknown as ProductChecklistTemplate[]
            }
          />
        </div>
      </div>
    </div>
  );
}
