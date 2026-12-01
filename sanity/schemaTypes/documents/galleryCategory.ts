import { defineField, defineType } from "sanity";
import { orderRankField, orderRankOrdering } from "@sanity/orderable-document-list";

/**
 * "Bizden Kareler" galerisinin kategorileri (ör. Ofis, Ekip, Toplantılar,
 * Saha). Kategoriler yalnızca müşteri tarafından panelden oluşturulur; kodda
 * sabit (hardcode) kategori yoktur.
 *
 * Referans bütünlüğü: Fotoğraflar kategoriye standart (güçlü) referansla
 * bağlıdır. Bu yüzden bir kategori hâlâ bir fotoğrafta kullanılıyorsa Sanity
 * silme işlemini ENGELLER ve hangi fotoğrafların bu kategoriyi kullandığını
 * listeler. Böylece kategori silmek hiçbir zaman fotoğraf silmez; önce ilgili
 * fotoğraflara başka bir kategori atanmalı veya kategorileri kaldırılmalıdır.
 */
export default defineType({
  name: "galleryCategory",
  title: "Galeri Kategorisi",
  type: "document",
  fields: [
    defineField({
      name: "title",
      title: "Kategori Adı",
      type: "string",
      description: "Galeri sayfasındaki filtre butonunda görünen ad. Örn: Ofis, Ekip, Saha",
      validation: (Rule) => Rule.required().error("Kategori adı zorunludur.").max(40),
    }),
    defineField({
      name: "slug",
      title: "Bağlantı (Slug)",
      type: "slug",
      description: "Kategori adından otomatik oluşturmak için “Generate” butonuna tıklayın. Her kategori için benzersiz olmalıdır.",
      options: { source: "title", maxLength: 64 },
      validation: (Rule) => Rule.required().error("Slug zorunludur — “Generate” butonuna tıklayın."),
    }),
    orderRankField({ type: "galleryCategory", newItemPosition: "after" }),
  ],
  orderings: [orderRankOrdering],
  preview: {
    select: { title: "title", subtitle: "slug.current" },
  },
});
