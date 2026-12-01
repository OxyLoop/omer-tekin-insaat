/**
 * "Bizden Kareler" için Sanity Image CDN URL / srcset yardımcıları.
 *
 * Site statik export ile yayınlandığı için (next.config: images.unoptimized)
 * next/image srcset üretmez. Bu yüzden boyutlandırma doğrudan Sanity Image
 * CDN'in URL parametreleriyle yapılır: ?w=…&auto=format&fit=max&q=…
 *  - auto=format → tarayıcı destekliyorsa WebP/AVIF döner.
 *  - fit=max     → orijinalden büyük görsel üretilmez (gereksiz büyük dosya yok).
 *
 * Saf modül: Node testleri için başka modül içe aktarmaz.
 */

/** Masonry ızgarasındaki küçük görseller için aday genişlikler (px). */
export const GRID_WIDTHS = [320, 480, 640, 800, 1080, 1440] as const;
/** Büyük görüntüleyici (lightbox) için aday genişlikler (px). */
export const LIGHTBOX_WIDTHS = [960, 1440, 1920, 2560, 3200] as const;

const SANITY_CDN = /^https:\/\/cdn\.sanity\.io\/images\//;

export function isSanityImageUrl(src: string): boolean {
  return SANITY_CDN.test(src);
}

export function sanityImageUrl(src: string, width: number, quality = 80): string {
  if (!isSanityImageUrl(src)) return src;
  const base = src.split("?")[0];
  return `${base}?w=${Math.round(width)}&q=${quality}&auto=format&fit=max`;
}

/**
 * Orijinal genişliği aşmayan adaylarla bir srcset dizesi üretir. Orijinal,
 * en büyük adaydan küçükse orijinal genişliği de son aday olarak eklenir.
 * Sanity dışı (ör. yerel test fixture) görseller için `undefined` döner.
 */
export function buildSrcSet(
  src: string,
  naturalWidth: number,
  candidates: readonly number[] = GRID_WIDTHS,
  quality = 80,
): string | undefined {
  if (!isSanityImageUrl(src)) return undefined;
  const limit = naturalWidth > 0 ? naturalWidth : Number.POSITIVE_INFINITY;
  const widths = candidates.filter((width) => width < limit);
  if (Number.isFinite(limit) && !widths.includes(limit)) widths.push(limit);
  if (!widths.length) widths.push(candidates[0]);
  return widths.map((width) => `${sanityImageUrl(src, width, quality)} ${width}w`).join(", ");
}

/** srcset desteklemeyen ortamlar için makul varsayılan `src`. */
export function fallbackSrc(src: string, naturalWidth: number, preferred = 1080): string {
  const width = naturalWidth > 0 ? Math.min(preferred, naturalWidth) : preferred;
  return sanityImageUrl(src, width);
}

/**
 * Masonry sütun sayılarına göre `sizes` değeri üretir. Kırılım noktaları
 * globals.css'teki .masonry kurallarıyla (768px / 1280px) aynıdır.
 */
export function masonrySizes(columns: { base: number; md: number; lg: number }): string {
  // container-site en fazla 1440px; bunun üzerinde görsel daha da büyümez.
  return [
    `(min-width: 1440px) ${Math.ceil(1440 / columns.lg)}px`,
    `(min-width: 1280px) ${Math.ceil(100 / columns.lg)}vw`,
    `(min-width: 768px) ${Math.ceil(100 / columns.md)}vw`,
    `${Math.ceil(100 / columns.base)}vw`,
  ].join(", ");
}
