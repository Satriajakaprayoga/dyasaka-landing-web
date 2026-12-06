export const ITEM_IMAGE_BUCKET = "item-images";

/**
 * Public storage URL → object path inside the item-images bucket.
 * Returns null for external URLs or other buckets, so cleanup never
 * touches files it does not own.
 */
export function itemImagePath(
  url: string | null | undefined,
): string | null {
  if (!url) return null;
  const marker = `/${ITEM_IMAGE_BUCKET}/`;
  const at = url.indexOf(marker);
  if (at === -1) return null;

  const path = url.slice(at + marker.length).split(/[?#]/)[0];
  if (!path) return null;

  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}
