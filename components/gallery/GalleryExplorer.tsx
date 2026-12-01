"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import GalleryGrid, { type MasonryColumns } from "./GalleryGrid";
import { filterByCategory } from "@/lib/gallery/normalize";
import { cn } from "@/lib/utils";
import type { GalleryCategory, GalleryPhoto } from "@/types";

const PAGE_COLUMNS: MasonryColumns = { base: 2, md: 3, lg: 4 };

interface GalleryExplorerProps {
  photos: GalleryPhoto[];
  /** Yalnızca görünür fotoğrafı olan kategoriler (sunucuda süzülmüş). */
  categories: GalleryCategory[];
}

/**
 * /galeri sayfası: dinamik kategori filtreleri + masonry ızgara + lightbox.
 * Filtreleme tamamen istemci tarafındadır; tüm veri build sırasında gömülür.
 * Lightbox yalnızca aktif filtredeki fotoğraflar arasında gezinir.
 */
export default function GalleryExplorer({ photos, categories }: GalleryExplorerProps) {
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const reduceMotion = useReducedMotion();

  const filtered = useMemo(() => filterByCategory(photos, categoryId), [photos, categoryId]);
  const activeCategory = categories.find((category) => category.id === categoryId);

  const filters = [{ id: null as string | null, title: "Tümü", count: photos.length }].concat(
    categories.map((category) => ({
      id: category.id,
      title: category.title,
      count: photos.filter((photo) => photo.categoryId === category.id).length,
    })),
  );

  return (
    <div>
      {categories.length > 0 && (
        <div className="flex flex-wrap gap-3" role="group" aria-label="Fotoğraf kategorileri">
          {filters.map((filter) => {
            const active = filter.id === categoryId;
            return (
              <button
                key={filter.id ?? "all"}
                type="button"
                aria-pressed={active}
                onClick={() => setCategoryId(filter.id)}
                className={cn(
                  "border px-5 py-2.5 text-sm font-medium tracking-wide transition-colors duration-300",
                  active
                    ? "border-offwhite bg-offwhite text-charcoal"
                    : "border-line-strong text-muted hover:border-offwhite hover:text-offwhite",
                )}
              >
                {filter.title}
                <span className={cn("ml-2 text-xs tabular-nums", active ? "text-charcoal/60" : "text-muted/80")}>
                  {filter.count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <p className="sr-only" aria-live="polite">
        {activeCategory ? `${activeCategory.title} kategorisinde` : "Tüm kategorilerde"} {filtered.length} fotoğraf gösteriliyor.
      </p>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={categoryId ?? "all"}
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, y: -8 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          className={categories.length > 0 ? "mt-10 sm:mt-12" : undefined}
        >
          <GalleryGrid
            photos={filtered}
            columns={PAGE_COLUMNS}
            showCaptions
            lightboxLabel={activeCategory ? `Bizden Kareler — ${activeCategory.title}` : "Bizden Kareler fotoğraf görüntüleyici"}
          />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
