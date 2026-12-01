"use client";

import { useCallback, useMemo, useRef, useState, type CSSProperties } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Maximize2 } from "lucide-react";
import GalleryLightbox from "./GalleryLightbox";
import { photoSources } from "./photo-src";
import { computeMasonry } from "@/lib/gallery/masonry";
import { masonrySizes } from "@/lib/gallery/image";
import { cn } from "@/lib/utils";
import type { GalleryPhoto } from "@/types";

export interface MasonryColumns {
  /** < 768px */
  base: number;
  /** ≥ 768px */
  md: number;
  /** ≥ 1280px */
  lg: number;
}

interface GalleryGridProps {
  photos: GalleryPhoto[];
  columns: MasonryColumns;
  /** Izgarada başlık/açıklama katmanı gösterilsin mi (galeri sayfası). */
  showCaptions?: boolean;
  /** Lightbox diyaloğunun erişilebilir adı. */
  lightboxLabel: string;
  className?: string;
}

/**
 * Masonry fotoğraf ızgarası + kendi lightbox'ı. Lightbox, YALNIZCA bu
 * ızgarada gösterilen fotoğraflar arasında gezinir (galeri sayfasında aktif
 * filtre, ana sayfada ön izleme fotoğrafları).
 */
export default function GalleryGrid({ photos, columns, showCaptions = false, lightboxLabel, className }: GalleryGridProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const reduceMotion = useReducedMotion();

  const layout = useMemo(() => {
    const base = computeMasonry(photos, columns.base).placements;
    const md = computeMasonry(photos, columns.md).placements;
    const lg = computeMasonry(photos, columns.lg).placements;
    return photos.map((_, index) => ({ base: base[index], md: md[index], lg: lg[index] }));
  }, [photos, columns.base, columns.md, columns.lg]);

  const sizes = useMemo(() => masonrySizes(columns), [columns]);

  // Kapatıldığında odak, lightbox'ta en son görüntülenen fotoğrafın
  // küçük resmine döner (açılış fotoğrafıyla aynıysa doğrudan oraya).
  const handleClose = useCallback((lastIndex: number) => {
    setActiveIndex(null);
    requestAnimationFrame(() => buttonRefs.current[lastIndex]?.focus({ preventScroll: false }));
  }, []);

  if (!photos.length) return null;

  const gridStyle = {
    "--n-base": columns.base,
    "--n-md": columns.md,
    "--n-lg": columns.lg,
  } as CSSProperties;

  return (
    <div className={cn("masonry-wrap", className)}>
      <ul className="masonry" style={gridStyle} role="list">
        {photos.map((photo, index) => {
          const place = layout[index];
          const itemStyle = {
            "--s": place.base.span,
            "--c-base": place.base.column,
            "--r-base": place.base.row,
            "--c-md": place.md.column,
            "--r-md": place.md.row,
            "--c-lg": place.lg.column,
            "--r-lg": place.lg.row,
          } as CSSProperties;
          const { src, srcSet } = photoSources(photo, "grid");
          const hasCaption = showCaptions && (photo.title || photo.description);

          return (
            <motion.li
              key={photo.id}
              className="masonry-item"
              style={itemStyle}
              initial={reduceMotion ? false : { opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: 0.6, delay: (index % Math.max(columns.lg, 1)) * 0.06, ease: [0.22, 1, 0.36, 1] }}
            >
              <button
                ref={(node) => {
                  buttonRefs.current[index] = node;
                }}
                type="button"
                onClick={() => setActiveIndex(index)}
                className="group relative block h-full w-full overflow-hidden border border-line bg-charcoal-dark text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-offwhite"
                style={photo.placeholderColor ? { backgroundColor: photo.placeholderColor } : undefined}
                aria-label={`Fotoğrafı büyüt: ${photo.title || photo.alt} (${index + 1} / ${photos.length})`}
                aria-haspopup="dialog"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- statik export: boyutlandırma Sanity CDN srcset ile yapılır */}
                <img
                  src={src}
                  srcSet={srcSet}
                  sizes={srcSet ? sizes : undefined}
                  alt={photo.alt}
                  width={photo.width}
                  height={photo.height}
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04] motion-reduce:transform-none"
                />
                <span className="absolute inset-0 bg-ink/0 transition-colors duration-300 group-hover:bg-ink/25" aria-hidden="true" />
                <span
                  className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center border border-ink-line-strong bg-ink/60 text-on-ink opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100"
                  aria-hidden="true"
                >
                  <Maximize2 className="h-4 w-4" />
                </span>
                {hasCaption && (
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/85 via-ink/45 to-transparent px-3 pt-8 pb-3 md:px-4 md:pt-10 md:pb-4">
                    {photo.title && (
                      <span className="line-clamp-2 block text-xs font-semibold tracking-wide text-on-ink md:text-sm">
                        {photo.title}
                      </span>
                    )}
                    {/* Dar mobil sütunlarda açıklama fotoğrafı kapatmasın diye yalnızca md+ ekranlarda; tam metin lightbox'ta. */}
                    {photo.description && (
                      <span className="mt-1 hidden text-xs leading-relaxed text-on-ink-soft md:line-clamp-2">
                        {photo.description}
                      </span>
                    )}
                  </span>
                )}
              </button>
            </motion.li>
          );
        })}
      </ul>

      <GalleryLightbox
        photos={photos}
        index={activeIndex}
        label={lightboxLabel}
        onNavigate={setActiveIndex}
        onClose={handleClose}
      />
    </div>
  );
}
