/**
 * Sanity'den (veya yerel test fixture'larından) gelen ham galeri verisini,
 * arayüzün kullandığı güvenli GalleryContent biçimine dönüştürür.
 *
 * Savunma katmanı: GROQ sorgusu zaten gizli/taslak/görseli eksik belgeleri
 * dışlar; burada aynı kurallar bir kez daha uygulanır ki eksik veya beklenmedik
 * veri hiçbir ziyaretçi arayüzüne ulaşmasın.
 *
 * Saf modül: Node testleri için yalnızca `import type` kullanır.
 */
import type { GalleryCategory, GalleryContent, GalleryPhoto } from "../../types";

export const HOME_GALLERY_LIMIT = 6;

export interface RawGalleryPhoto {
  id?: string | null;
  title?: string | null;
  description?: string | null;
  alt?: string | null;
  featured?: boolean | null;
  visible?: boolean | null;
  categoryId?: string | null;
  url?: string | null;
  width?: number | null;
  height?: number | null;
  color?: string | null;
}

export interface RawGalleryCategory {
  id?: string | null;
  title?: string | null;
  slug?: string | null;
}

export interface RawGallery {
  photos?: RawGalleryPhoto[] | null;
  categories?: RawGalleryCategory[] | null;
}

export const EMPTY_GALLERY: GalleryContent = { photos: [], featured: [], categories: [] };

function clean(value: string | null | undefined): string | undefined {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed ? trimmed : undefined;
}

export function normalizeGallery(raw: RawGallery | null | undefined, homeLimit = HOME_GALLERY_LIMIT): GalleryContent {
  if (!raw) return EMPTY_GALLERY;

  const categoryList: GalleryCategory[] = [];
  const categoryIds = new Set<string>();
  for (const category of raw.categories ?? []) {
    const id = clean(category?.id);
    const title = clean(category?.title);
    const slug = clean(category?.slug);
    if (!id || !title || !slug || categoryIds.has(id)) continue;
    categoryIds.add(id);
    categoryList.push({ id, title, slug });
  }

  const seen = new Set<string>();
  const photos: GalleryPhoto[] = [];
  for (const item of raw.photos ?? []) {
    if (!item || item.visible === false) continue;
    const id = clean(item.id);
    const src = clean(item.url);
    if (!id || !src || seen.has(id)) continue;
    // Taslak belgeler hiçbir koşulda gösterilmez (sorgu "published"
    // perspektifiyle çalışsa da ek güvence).
    if (id.startsWith("drafts.")) continue;
    seen.add(id);

    const title = clean(item.title);
    const description = clean(item.description);
    const categoryId = clean(item.categoryId);
    photos.push({
      id,
      src,
      width: item.width && item.width > 0 ? item.width : 1200,
      height: item.height && item.height > 0 ? item.height : 900,
      alt: clean(item.alt) ?? title ?? "Ömer Tekin Mühendislik ve İnşaat kurumsal fotoğrafı",
      title,
      description,
      // Silinmiş/yayında olmayan kategoriye işaret eden referans kategorisiz sayılır.
      categoryId: categoryId && categoryIds.has(categoryId) ? categoryId : undefined,
      featured: item.featured === true,
      placeholderColor: clean(item.color),
    });
  }

  const usedCategories = new Set(photos.map((photo) => photo.categoryId).filter(Boolean));
  return {
    photos,
    featured: photos.filter((photo) => photo.featured).slice(0, Math.max(0, homeLimit)),
    categories: categoryList.filter((category) => usedCategories.has(category.id)),
  };
}

export function filterByCategory(photos: readonly GalleryPhoto[], categoryId: string | null): GalleryPhoto[] {
  if (!categoryId) return [...photos];
  return photos.filter((photo) => photo.categoryId === categoryId);
}
