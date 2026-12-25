export function normalizeProductName(name: string): string {
  return name.trim().toLocaleLowerCase();
}

export function isDuplicateProductName(
  name: string,
  products: { id: string; name: string }[],
  excludeId?: string,
): boolean {
  const normalized = normalizeProductName(name);
  if (!normalized) return false;

  return products.some(
    (product) =>
      product.id !== excludeId &&
      normalizeProductName(product.name) === normalized,
  );
}
