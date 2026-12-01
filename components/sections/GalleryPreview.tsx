import Reveal from "@/components/motion/Reveal";
import SectionHeading from "@/components/ui/SectionHeading";
import Button from "@/components/ui/Button";
import GalleryGrid from "@/components/gallery/GalleryGrid";
import type { GalleryPhoto } from "@/types";

interface GalleryPreviewProps {
  /** Öne çıkarılmış + görünür fotoğraflar (en fazla 6, panel sırasıyla). */
  photos: GalleryPhoto[];
}

/**
 * Ana sayfa "Bizden Kareler" bölümü — Seçili Projeler'in hemen ardından.
 * Öne çıkarılmış görünür fotoğraf yoksa bölüm tamamen gizlenir; altıdan az
 * fotoğraf varsa yalnızca mevcutlar gösterilir (placeholder yok).
 */
export default function GalleryPreview({ photos }: GalleryPreviewProps) {
  if (!photos.length) return null;

  return (
    <section className="section-y border-t border-line bg-charcoal" aria-label="Bizden Kareler">
      <div className="container-site">
        <Reveal>
          <SectionHeading
            eyebrow="Kurumsal"
            title="Bizden Kareler"
            description="Ofisimizden, ekibimizden ve şantiyelerimizden; işimizi nasıl yaptığımızı anlatan kareler."
          />
        </Reveal>

        <GalleryGrid
          className="mt-12 sm:mt-14"
          photos={photos}
          columns={{ base: 2, md: 3, lg: 3 }}
          lightboxLabel="Bizden Kareler ön izleme görüntüleyici"
        />

        <Reveal className="mt-12 flex justify-center sm:mt-14">
          <Button href="/galeri" variant="secondary" showArrow>
            Tüm Fotoğrafları Gör
          </Button>
        </Reveal>
      </div>
    </section>
  );
}
