"use client";

import { SORT_OPTIONS } from "./sort-options";

/**
 * Sort control for the catalog filter form. Submits the form automatically
 * on change (progressive enhancement — without JS the "Cari" button still
 * applies it).
 */
export default function SortSelect({ defaultValue }: { defaultValue: string }) {
  return (
    <select
      name="sort"
      defaultValue={defaultValue}
      onChange={(e) => e.target.form?.requestSubmit()}
      aria-label="Urutkan produk"
      title="Urutkan produk"
      className="cursor-pointer rounded-full border border-[#352513]/15 bg-white px-4 py-2.5 text-sm text-[#4a3823] outline-hidden transition hover:border-[#8a5a12]/50 focus:border-[#8a5a12] focus:ring-2 focus:ring-[#e3cfa8]"
    >
      {SORT_OPTIONS.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
