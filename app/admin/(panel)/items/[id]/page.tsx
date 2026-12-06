import { Suspense } from "react";
import { createServerSupabase } from "@/lib/supabase-server";
import Link from "next/link";
import { notFound } from "next/navigation";
import type {
  ItemPriceHistory,
  ItemVariant,
  StockMovement,
} from "@/lib/types";
import VariantsPanel from "@/components/admin/VariantsPanel";
import { BackLink, Badge, Breadcrumbs } from "@/components/admin/ui";
import { PackageIcon, PencilIcon } from "@/components/admin/icons";
import { VariantsPanelSkeleton } from "@/components/admin/skeletons";

export default async function ItemDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const params = await props.params;
  const supabase = await createServerSupabase();

  const { data: item } = await supabase
    .from("items")
    .select("*, item_variants(*)")
    .eq("id", params.id)
    .single();

  if (!item) {
    notFound();
  }

  const variants = (item.item_variants ?? []) as ItemVariant[];

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-4">
        <Breadcrumbs
          items={[
            { label: "Dashboard", href: "/admin" },
            { label: "Inventori", href: "/admin/items" },
            { label: item.name },
          ]}
        />
        <BackLink href="/admin/items" />
      </div>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="flex items-center gap-3">
          {item.image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={item.image_url}
              alt=""
              className="h-16 w-16 shrink-0 rounded-xl border border-border object-cover"
            />
          ) : (
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <PackageIcon className="h-5 w-5" />
            </span>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold text-foreground">
                {item.name}
              </h1>
              <Badge tone={item.type === "rentable" ? "amber" : "blue"}>
                {item.type === "rentable" ? "Sewa" : "Habis Pakai"}
              </Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {item.item_category}
              {item.type === "rentable" &&
                ` · Dimiliki: ${item.quantity_owned} ${item.base_unit}`}
              {` · Satuan: ${item.base_unit}`}
              {item.purchase_unit
                ? ` · Beli: ${item.purchase_unit} (${item.units_per_purchase} ${item.base_unit})`
                : " · Tanpa satuan beli"}
            </p>
          </div>
        </div>
        <Link
          href={`/admin/items/${item.id}/edit`}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-muted/40 transition"
        >
          <PencilIcon className="h-4 w-4" />
          Ubah Item
        </Link>
      </div>

      <Suspense fallback={<VariantsPanelSkeleton />}>
        <VariantsSection
          itemId={item.id}
          variants={variants}
          itemImageUrl={item.image_url}
          baseUnit={item.base_unit}
          purchaseUnit={item.purchase_unit}
          unitsPerPurchase={item.units_per_purchase}
        />
      </Suspense>
    </div>
  );
}

async function VariantsSection({
  itemId,
  variants,
  itemImageUrl,
  baseUnit,
  purchaseUnit,
  unitsPerPurchase,
}: {
  itemId: string;
  variants: ItemVariant[];
  itemImageUrl?: string | null;
  baseUnit: string;
  purchaseUnit: string | null;
  unitsPerPurchase: number;
}) {
  const supabase = await createServerSupabase();
  const variantIds = variants.map((v) => v.id);

  const [movementsRes, pricesRes] = await Promise.all([
    variantIds.length
      ? supabase
          .from("stock_movements")
          .select("*")
          .in("item_variant_id", variantIds)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    variantIds.length
      ? supabase
          .from("item_price_history")
          .select("*")
          .in("item_variant_id", variantIds)
          .order("effective_from", { ascending: false })
      : Promise.resolve({ data: [] }),
  ]);

  const movements = (movementsRes.data ?? []) as StockMovement[];
  const priceHistory = (pricesRes.data ?? []) as ItemPriceHistory[];

  return (
    <VariantsPanel
      itemId={itemId}
      variants={variants}
      movements={movements}
      priceHistory={priceHistory}
      itemImageUrl={itemImageUrl}
      baseUnit={baseUnit}
      purchaseUnit={purchaseUnit}
      unitsPerPurchase={unitsPerPurchase}
    />
  );
}
