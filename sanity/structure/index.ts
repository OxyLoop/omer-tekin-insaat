import type { StructureBuilder, StructureResolverContext } from "sanity/structure";
import { orderableDocumentListDeskItem } from "@sanity/orderable-document-list";
import { Images as ImagesIcon, Tags as TagsIcon, Upload as UploadIcon } from "lucide-react";
import BulkUploadPane from "../components/BulkUploadPane";

export function structure(S: StructureBuilder, context: StructureResolverContext) {
  return S.list()
    .title("İçerik Yönetimi")
    .items([
      S.listItem()
        .title("Ana Sayfa")
        .child(S.document().schemaType("homePage").documentId("homePage")),
      S.listItem()
        .title("Hakkımızda")
        .child(S.document().schemaType("aboutPage").documentId("aboutPage")),
      S.divider(),
      orderableDocumentListDeskItem({
        type: "project",
        title: "Projeler",
        S,
        context,
      }),
      orderableDocumentListDeskItem({
        type: "service",
        title: "Hizmetler",
        S,
        context,
      }),
      S.divider(),
      // "Bizden Kareler" — proje galerilerinden bağımsız kurumsal fotoğraflar.
      S.listItem()
        .id("bizden-kareler")
        .title("Bizden Kareler")
        .icon(ImagesIcon)
        .child(
          S.list()
            .id("bizden-kareler-menu")
            .title("Bizden Kareler")
            .items([
              orderableDocumentListDeskItem({
                type: "galleryPhoto",
                id: "gallery-photos",
                title: "Fotoğraflar (sürükle-bırak ile sırala)",
                icon: ImagesIcon,
                S,
                context,
              }),
              S.listItem()
                .id("gallery-bulk-upload")
                .title("Toplu Fotoğraf Yükle")
                .icon(UploadIcon)
                .child(S.component(BulkUploadPane).id("gallery-bulk-upload-pane").title("Toplu Fotoğraf Yükle")),
              S.divider(),
              orderableDocumentListDeskItem({
                type: "galleryCategory",
                id: "gallery-categories",
                title: "Kategoriler",
                icon: TagsIcon,
                S,
                context,
              }),
            ]),
        ),
      S.divider(),
      S.listItem()
        .title("Site Ayarları")
        .child(S.document().schemaType("siteSettings").documentId("siteSettings")),
    ]);
}
