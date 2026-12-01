import { defineField, defineType } from "sanity";
import { orderRankField, orderRankOrdering } from "@sanity/orderable-document-list";
// Ana sayfa sınırı tek yerde tanımlıdır; panel açıklamaları ve site aynı değeri kullanır.
import { HOME_GALLERY_LIMIT } from "../../../lib/gallery/normalize";

export { HOME_GALLERY_LIMIT };

/**
 * "Bizden Kareler" — ofis, ekip, toplantı ve saha gibi KURUMSAL fotoğraflar.
 * Proje galerilerinden (project.gallery) tamamen bağımsızdır.
 *
 * Her fotoğraf ayrı bir belgedir; böylece tek tek gizlenebilir, öne
 * çıkarılabilir, kategorilendirilebilir ve sürükle-bırak ile sıralanabilir.
 */

export default defineType({
  name: "galleryPhoto",
  title: "Bizden Kareler Fotoğrafı",
  type: "document",
  fields: [
    defineField({
      name: "image",
      title: "Fotoğraf",
      type: "image",
      options: { hotspot: true },
      description: "Fotoğrafı değiştirmek için mevcut görselin üzerindeki menüden “Replace” seçeneğini kullanın.",
      validation: (Rule) => Rule.required().error("Fotoğraf zorunludur."),
    }),
    defineField({
      name: "alt",
      title: "Alternatif Metin (Alt Text)",
      type: "string",
      description:
        "Görme engelli ziyaretçiler ve arama motorları için fotoğrafı kısaca tanımlayın. Örn: “Ekibimiz şantiyede beton dökümü öncesi kontrol yaparken”. Boş bırakılırsa başlık veya genel bir açıklama kullanılır.",
      validation: (Rule) =>
        Rule.max(160).warning("Alternatif metin kısa tutulmalıdır (en fazla 160 karakter)."),
    }),
    defineField({
      name: "title",
      title: "Başlık (isteğe bağlı)",
      type: "string",
      description: "Doluysa büyük görüntüleyicide ve galeri sayfasında fotoğrafın altında gösterilir.",
      validation: (Rule) => Rule.max(80),
    }),
    defineField({
      name: "description",
      title: "Açıklama (isteğe bağlı)",
      type: "text",
      rows: 3,
      description: "Doluysa başlığın altında kısa bir açıklama olarak gösterilir.",
      validation: (Rule) => Rule.max(300),
    }),
    defineField({
      name: "category",
      title: "Kategori",
      type: "reference",
      to: [{ type: "galleryCategory" }],
      description:
        "Galeri sayfasındaki filtrelerde hangi başlık altında görüneceğini belirler. Kategori listesini “Bizden Kareler → Kategoriler” bölümünden yönetebilirsiniz. Kategorisiz fotoğraflar yalnızca “Tümü” filtresinde görünür.",
      options: { disableNew: true },
    }),
    defineField({
      name: "featured",
      title: "Ana Sayfada Öne Çıkar",
      type: "boolean",
      description: `Açıksa fotoğraf ana sayfadaki “Bizden Kareler” bölümünde gösterilir. Ana sayfada EN FAZLA ${HOME_GALLERY_LIMIT} fotoğraf görünür: öne çıkarılmış ve görünür fotoğraflardan listedeki sıraya göre ilk ${HOME_GALLERY_LIMIT} tanesi.`,
      initialValue: false,
    }),
    defineField({
      name: "visible",
      title: "Sitede Görünür",
      type: "boolean",
      description: "Kapatılırsa fotoğraf silinmeden sitenin hiçbir yerinde gösterilmez.",
      initialValue: true,
    }),
    orderRankField({ type: "galleryPhoto", newItemPosition: "after" }),
  ],
  orderings: [orderRankOrdering],
  preview: {
    select: {
      title: "title",
      alt: "alt",
      category: "category.title",
      featured: "featured",
      visible: "visible",
      media: "image",
    },
    prepare({ title, alt, category, featured, visible, media }) {
      const badges = [
        category ? `📁 ${category}` : "📁 Kategorisiz",
        visible === false ? "🚫 Gizli" : "👁 Görünür",
        featured ? "⭐ Ana sayfada" : null,
      ].filter(Boolean);
      return {
        title: title || alt || "Başlıksız fotoğraf",
        subtitle: badges.join("  ·  "),
        media,
      };
    },
  },
});
