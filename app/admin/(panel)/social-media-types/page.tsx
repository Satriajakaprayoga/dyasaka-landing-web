import { Suspense } from "react";
import SocialMediaTypesView from "@/components/admin/SocialMediaTypesView";
import { BackLink, Breadcrumbs, PageHeader } from "@/components/admin/ui";
import { ListRowsSkeleton } from "@/components/admin/skeletons";

export default function SocialMediaTypesListPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-center justify-between gap-4">
        <Breadcrumbs
          items={[{ label: "Dashboard", href: "/admin" }, { label: "Tipe Sosial Media" }] }
        />
        <BackLink href="/admin/products" label="Kembali ke Produk" />
      </div>
      <PageHeader
        title="Tipe Sosial Media"
        subtitle="Kelola platform YouTube, Instagram, dan platform lain untuk link produk"
      />

      <Suspense fallback={<ListRowsSkeleton rows={4} />}>
        <SocialMediaTypesView />
      </Suspense>
    </div>
  );
}