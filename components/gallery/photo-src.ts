import { getAssetPath } from "@/lib/paths";
import { buildSrcSet, fallbackSrc, GRID_WIDTHS, isSanityImageUrl, LIGHTBOX_WIDTHS } from "@/lib/gallery/image";
import type { GalleryPhoto } from "@/types";

/**
 * Bir galeri fotoğrafı için <img> kaynak özniteliklerini üretir.
 * Sanity görselleri CDN üzerinden boyutlandırılır (srcset); yerel test
 * görselleri (public/ veya data URI) olduğu gibi kullanılır.
 */
export function photoSources(photo: GalleryPhoto, variant: "grid" | "lightbox") {
  if (isSanityImageUrl(photo.src)) {
    const widths = variant === "grid" ? GRID_WIDTHS : LIGHTBOX_WIDTHS;
    return {
      src: fallbackSrc(photo.src, photo.width, variant === "grid" ? 800 : 1920),
      srcSet: buildSrcSet(photo.src, photo.width, widths, variant === "grid" ? 75 : 85),
    };
  }
  const src = photo.src.startsWith("/") ? getAssetPath(photo.src) : photo.src;
  return { src, srcSet: undefined };
}
