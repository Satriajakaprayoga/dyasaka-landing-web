import Link from "next/link";
import { GununganIcon } from "@/components/GununganIcon";
import { SectionHeading } from "./SectionHeading";
import type { Category } from "@/lib/types";

export function CategoryShowcase({ categories }: { categories: Category[] }) {
  return (
    <section className="bg-linear-to-b from-white to-pink-50/50 py-14 sm:py-20">
      <div className="mx-auto max-w-6xl px-4">
        <SectionHeading
          eyebrow="Kategori"
          title="Dekorasi untuk Setiap Acara"
          description="Dari ulang tahun hingga pernikahan — pilih kategori yang sesuai dengan momen Anda."
        />
        <div className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {categories.map((category) => (
            <Link
              key={category.id}
              href={`/catalog?category=${category.id}`}
              className="group flex flex-col items-center gap-3 rounded-3xl border border-[#352513]/10 bg-white px-4 py-8 text-center transition duration-200 hover:-translate-y-1 hover:border-[#8a5a12]/40 hover:shadow-lg"
            >
              <GununganIcon className="h-10 w-10 text-[#c8902a] transition duration-300 group-hover:scale-110" />
              <span className="font-semibold text-[#352513] transition group-hover:text-[#8a5a12]">
                {category.name}
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
