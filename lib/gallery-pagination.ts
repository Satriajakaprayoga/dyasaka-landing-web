export const GALLERY_PAGE_SIZE = 24;

export type GalleryPage = {
  page: number;
  totalPages: number;
  from: number;
  to: number;
};

export function getGalleryPage(
  requestedPage: string | string[] | undefined,
  total: number,
): GalleryPage {
  const rawPage = Array.isArray(requestedPage) ? requestedPage[0] : requestedPage;
  const parsedPage = rawPage && /^\d+$/.test(rawPage) ? Number(rawPage) : 1;
  const totalPages = Math.max(1, Math.ceil(Math.max(0, total) / GALLERY_PAGE_SIZE));
  const page = Math.min(
    totalPages,
    Math.max(1, Number.isSafeInteger(parsedPage) ? parsedPage : 1),
  );

  return {
    page,
    totalPages,
    from: (page - 1) * GALLERY_PAGE_SIZE,
    to: page * GALLERY_PAGE_SIZE - 1,
  };
}
