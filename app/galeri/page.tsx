import type { Metadata } from "next";
import { ImageOff } from "lucide-react";
import Button from "@/components/ui/Button";
import GalleryExplorer from "@/components/gallery/GalleryExplorer";
import { getGallery } from "@/lib/sanity/content";
import { pageOpenGraph } from "@/lib/seo";
import { sanityImageUrl } from "@/lib/gallery/image";

const DESCRIPTION =
  "Ömer Tekin Mühendislik ve İnşaat'ın ofisinden, ekibinden, toplantılarından ve şantiyelerinden kurumsal fotoğraflar.";

export async function generateMetadata(): Promise<Metadata> {
  const { photos } = await getGallery();
  const cover = photos[0];
  // Sosyal paylaşım görseli olarak ilk fotoğraf (yalnızca Sanity CDN görseli ise).
  const ogImage = cover && cover.src.startsWith("https://cdn.sanity.io/") ? sanityImageUrl(cover.src, 1200) : undefined;

  return {
    title: "Bizden Kareler",
    description: DESCRIPTION,
    alternates: { canonical: "/galeri" },
    openGraph: await pageOpenGraph("/galeri", {
      title: "Bizden Kareler",
      description: DESCRIPTION,
      ...(ogImage ? { images: [{ url: ogImage, alt: cover.alt }] } : {}),
    }),
    // Galeride görünür fotoğraf yokken sayfa menüde ve sitemap'te de yer
    // almaz; arama motorlarının boş sayfayı dizine eklememesi için noindex.
    ...(photos.length === 0 ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function GaleriPage() {
  const { photos, categories } = await getGallery();

  return (
    <div>
      <section className="border-b border-line bg-charcoal-dark pt-36 pb-16 sm:pt-40 sm:pb-20">
        <div className="container-site">
          <span className="mb-5 flex items-center gap-3 text-xs font-semibold tracking-[0.25em] text-muted uppercase">
            <span className="h-px w-8 bg-line-strong" />
            Kurumsal
          </span>
          <h1 className="text-4xl leading-[1.1] font-semibold tracking-tight sm:text-5xl lg:text-6xl">
            Bizden Kareler
          </h1>
          <p className="mt-6 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
            Ofisimizden, ekibimizden, toplantılarımızdan ve şantiyelerimizden; işimizi nasıl yaptığımızı anlatan kareler.
          </p>
        </div>
      </section>

      <section className="section-y">
        <div className="container-site">
          {photos.length > 0 ? (
            <GalleryExplorer photos={photos} categories={categories} />
          ) : (
            <div className="flex flex-col items-center border border-line px-8 py-20 text-center">
              <ImageOff className="h-8 w-8 text-muted" aria-hidden="true" />
              <h2 className="mt-6 text-xl font-semibold tracking-tight sm:text-2xl">Fotoğraflar çok yakında</h2>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-muted sm:text-base">
                Bu galeri şu anda hazırlanıyor. Bu süreçte tamamlanan ve devam eden projelerimizi inceleyebilirsiniz.
              </p>
              <Button href="/projeler" variant="secondary" showArrow className="mt-8">
                Projelerimizi İnceleyin
              </Button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
