import type { Category } from "./types.ts";

export function getHomepageCategories(categories: Category[]): Category[] {
  const featured = categories
    .filter((category) => category.featured_order != null)
    .sort((a, b) => a.featured_order! - b.featured_order!);

  if (featured.length > 0) return featured.slice(0, 6);

  return [...categories]
    .sort((a, b) => a.name.localeCompare(b.name, "id"))
    .slice(0, 6);
}
