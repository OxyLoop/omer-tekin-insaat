/**
 * YALNIZCA YEREL GELİŞTİRME / TEST İÇİN "Bizden Kareler" sahte verileri.
 *
 * Gerçek müşteri fotoğrafları henüz yokken galeriyi Sanity production
 * dataset'ine HİÇBİR veri yazmadan geliştirmek ve test etmek için kullanılır.
 *
 * Etkinleştirme: .env.local içinde (veya komut satırında)
 *   GALLERY_FIXTURE=mixed   (empty | one | few | six | overflow | many | mixed)
 *
 * Güvenlik:
 *  - Değişken NEXT_PUBLIC_ öneki ALMAZ; yalnızca build/sunucu tarafında okunur.
 *  - GitHub Actions / CI ortamında (production build) her zaman YOK SAYILIR
 *    (bkz. lib/sanity/content.ts → resolveGalleryFixture).
 *  - Görseller harici dosya değildir: satır içi SVG (data URI) veya repoda
 *    zaten bulunan public/ görselleri kullanılır; hiçbir yeni dosya
 *    production çıktısına eklenmez.
 *
 * Saf modül: yalnızca `import type` kullanır (Node testleriyle çalışır).
 */
import type { RawGallery, RawGalleryPhoto } from "./normalize";

export const GALLERY_FIXTURE_SCENARIOS = ["empty", "one", "few", "six", "overflow", "many", "mixed"] as const;
export type GalleryFixtureScenario = (typeof GALLERY_FIXTURE_SCENARIOS)[number];

/** Fixture verisi olduğunu build çıktısında tespit etmeyi sağlayan işaret. */
export const FIXTURE_MARKER = "fixture-";

const categories = [
  { id: `${FIXTURE_MARKER}cat-ofis`, title: "Ofis", slug: "ofis" },
  { id: `${FIXTURE_MARKER}cat-ekip`, title: "Ekip", slug: "ekip" },
  { id: `${FIXTURE_MARKER}cat-toplanti`, title: "Toplantılar", slug: "toplantilar" },
  { id: `${FIXTURE_MARKER}cat-saha`, title: "Saha", slug: "saha" },
  // Hiç görünür fotoğrafı olmayan kategori — filtre menüsünde GÖRÜNMEMELİ.
  { id: `${FIXTURE_MARKER}cat-bos`, title: "Boş Kategori", slug: "bos-kategori" },
];

const shapes: Array<[number, number]> = [
  [1600, 1067], // 3:2 yatay
  [1067, 1600], // 2:3 dikey
  [1600, 1600], // kare
  [1600, 900], // 16:9
  [1200, 1600], // 3:4 dikey
  [1800, 1200],
  [1000, 1500],
  [2400, 1000], // panoramik (hafif kırpılır)
];

const tones = ["#2b2d31", "#3a3c40", "#4a4740", "#343a3f", "#40403a", "#2f3438"];

function svgDataUri(width: number, height: number, label: string, tone: string): string {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${tone}"/><stop offset="1" stop-color="#151619"/></linearGradient></defs>` +
    `<rect width="100%" height="100%" fill="url(#g)"/>` +
    `<rect x="4%" y="4%" width="92%" height="92%" fill="none" stroke="#c6c6c6" stroke-opacity=".25" stroke-width="${Math.max(2, width / 400)}"/>` +
    `<text x="50%" y="50%" fill="#f5f5f3" fill-opacity=".85" font-family="system-ui,sans-serif" font-size="${Math.round(Math.min(width, height) / 12)}" text-anchor="middle" dominant-baseline="middle">${label}</text>` +
    `<text x="50%" y="62%" fill="#9a9a9a" font-family="system-ui,sans-serif" font-size="${Math.round(Math.min(width, height) / 22)}" text-anchor="middle">${width}×${height} · TEST</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Repoda zaten bulunan gerçek fotoğraflar (yalnızca gerçekçi test görünümü için). */
const localPhotos: Array<{ url: string; width: number; height: number }> = [
  { url: "/corporate-engineering.png", width: 1536, height: 1024 },
  { url: "/engineering-quality.png", width: 1672, height: 941 },
  { url: "/tekin-residence-2.png", width: 1536, height: 1024 },
];

function makePhoto(index: number, overrides: Partial<RawGalleryPhoto> = {}): RawGalleryPhoto {
  const [width, height] = shapes[index % shapes.length];
  const category = categories[index % 4];
  const useLocal = index % 7 === 3;
  const local = localPhotos[index % localPhotos.length];
  const hasTitle = index % 3 !== 2;
  const hasDescription = index % 4 === 0;
  return {
    id: `${FIXTURE_MARKER}photo-${index + 1}`,
    url: useLocal ? local.url : svgDataUri(width, height, `${category.title} #${index + 1}`, tones[index % tones.length]),
    width: useLocal ? local.width : width,
    height: useLocal ? local.height : height,
    title: hasTitle ? `${category.title} — örnek fotoğraf ${index + 1}` : null,
    description: hasDescription
      ? "Test açıklaması: Bu metin yalnızca yerel geliştirme için oluşturulmuştur ve production'a taşınmaz."
      : null,
    alt: `Test fotoğrafı ${index + 1} (${category.title})`,
    categoryId: category.id,
    featured: true,
    visible: true,
    color: tones[index % tones.length],
    ...overrides,
  };
}

function range(count: number, map: (index: number) => RawGalleryPhoto): RawGalleryPhoto[] {
  return Array.from({ length: count }, (_, index) => map(index));
}

export function isGalleryFixtureScenario(value: string | undefined): value is GalleryFixtureScenario {
  return Boolean(value) && (GALLERY_FIXTURE_SCENARIOS as readonly string[]).includes(value as string);
}

export function getGalleryFixture(scenario: GalleryFixtureScenario): RawGallery {
  switch (scenario) {
    case "empty":
      return { photos: [], categories };
    case "one":
      return { photos: [makePhoto(0)], categories };
    case "few":
      return { photos: range(4, (i) => makePhoto(i)), categories };
    case "six":
      return { photos: range(6, (i) => makePhoto(i)), categories };
    case "overflow":
      // Altıdan fazla öne çıkarılmış: ana sayfada yalnızca ilk 6 görünmeli.
      return { photos: range(10, (i) => makePhoto(i)), categories };
    case "many":
      return { photos: range(60, (i) => makePhoto(i, { featured: i < 8 })), categories };
    case "mixed":
    default:
      return {
        categories,
        photos: [
          ...range(14, (i) =>
            makePhoto(i, {
              // Bazıları öne çıkarılmamış.
              featured: i % 2 === 0,
            }),
          ),
          // Gizli fotoğraflar — hiçbir arayüzde görünmemeli (öne çıkarılmış olsa bile).
          makePhoto(20, { id: `${FIXTURE_MARKER}hidden-1`, visible: false, title: "GİZLİ — görünmemeli" }),
          makePhoto(21, {
            id: `${FIXTURE_MARKER}hidden-2`,
            visible: false,
            categoryId: `${FIXTURE_MARKER}cat-bos`,
            title: "GİZLİ — boş kategori",
          }),
          // Kategorisiz, başlıksız ve açıklamasız.
          makePhoto(22, { id: `${FIXTURE_MARKER}nocat`, categoryId: null, title: null, description: null }),
          // Silinmiş bir kategoriye işaret eden referans → kategorisiz sayılmalı.
          makePhoto(23, { id: `${FIXTURE_MARKER}deadref`, categoryId: "silinmis-kategori", featured: false }),
          // Taslak (drafts.) — görünmemeli.
          makePhoto(24, { id: `drafts.${FIXTURE_MARKER}draft`, title: "TASLAK — görünmemeli" }),
          // Görseli eksik kayıt — atlanmalı.
          makePhoto(25, { id: `${FIXTURE_MARKER}noimage`, url: null }),
        ],
      };
  }
}
