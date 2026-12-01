// "Bizden Kareler" saf mantık testleri — Node'un yerleşik test çalıştırıcısı
// ve tip ayıklama (type stripping) ile çalışır; ek bağımlılık gerekmez.
// Çalıştırma: npm test
import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { normalizeGallery, filterByCategory, HOME_GALLERY_LIMIT, EMPTY_GALLERY } from "../lib/gallery/normalize.ts";
import { computeMasonry, spanFor, UNITS_PER_COLUMN, GAP_UNITS } from "../lib/gallery/masonry.ts";
import { buildSrcSet, sanityImageUrl, masonrySizes, fallbackSrc, isSanityImageUrl } from "../lib/gallery/image.ts";
import { getGalleryFixture, GALLERY_FIXTURE_SCENARIOS, isGalleryFixtureScenario } from "../lib/gallery/fixtures.ts";

const CDN = "https://cdn.sanity.io/images/abc123/production/hash-3000x2000.jpg";

describe("normalizeGallery", () => {
  test("null / boş veri güvenli şekilde boş galeri döner", () => {
    assert.deepEqual(normalizeGallery(null), EMPTY_GALLERY);
    assert.deepEqual(normalizeGallery({}), EMPTY_GALLERY);
    assert.deepEqual(normalizeGallery({ photos: null, categories: null }), EMPTY_GALLERY);
  });

  test("tamamen boş galeri: bölüm ve kategori yok", () => {
    const result = normalizeGallery(getGalleryFixture("empty"));
    assert.equal(result.photos.length, 0);
    assert.equal(result.featured.length, 0);
    assert.equal(result.categories.length, 0, "fotoğrafı olmayan kategoriler filtrede görünmemeli");
  });

  test("tek fotoğraf", () => {
    const result = normalizeGallery(getGalleryFixture("one"));
    assert.equal(result.photos.length, 1);
    assert.equal(result.featured.length, 1);
    assert.equal(result.categories.length, 1);
  });

  test("altıdan az fotoğraf: placeholder eklenmez", () => {
    const result = normalizeGallery(getGalleryFixture("few"));
    assert.equal(result.featured.length, 4);
  });

  test("tam altı fotoğraf", () => {
    assert.equal(normalizeGallery(getGalleryFixture("six")).featured.length, 6);
  });

  test("altıdan fazla öne çıkarılmış: ana sayfada panel sırasıyla ilk 6", () => {
    const result = normalizeGallery(getGalleryFixture("overflow"));
    assert.equal(result.photos.length, 10);
    assert.equal(result.featured.length, HOME_GALLERY_LIMIT);
    assert.deepEqual(
      result.featured.map((p) => p.id),
      result.photos.slice(0, 6).map((p) => p.id),
    );
  });

  test("çok sayıda fotoğraf + yalnızca öne çıkarılanlar ana sayfada", () => {
    const result = normalizeGallery(getGalleryFixture("many"));
    assert.equal(result.photos.length, 60);
    assert.equal(result.featured.length, 6);
    assert.ok(result.featured.every((p) => p.featured));
  });

  test("karışık senaryo: gizli, taslak, görselsiz, kategorisiz, kopuk referans", () => {
    const result = normalizeGallery(getGalleryFixture("mixed"));
    const ids = result.photos.map((p) => p.id);
    assert.ok(!ids.some((id) => id.includes("hidden")), "gizli fotoğraflar görünmemeli");
    assert.ok(!ids.some((id) => id.startsWith("drafts.")), "taslaklar görünmemeli");
    assert.ok(!ids.includes("fixture-noimage"), "görseli olmayan kayıt atlanmalı");
    assert.ok(!result.featured.some((p) => p.id.includes("hidden")), "gizli + öne çıkarılmış ana sayfada görünmemeli");
    assert.ok(!result.featured.some((p) => !p.featured), "öne çıkarılmamışlar ana sayfada görünmemeli");

    const nocat = result.photos.find((p) => p.id === "fixture-nocat");
    assert.equal(nocat.categoryId, undefined);
    assert.equal(nocat.title, undefined);
    assert.equal(nocat.description, undefined);
    assert.ok(nocat.alt.length > 0, "alt metin her zaman dolu olmalı");

    const deadref = result.photos.find((p) => p.id === "fixture-deadref");
    assert.equal(deadref.categoryId, undefined, "silinmiş kategoriye referans kategorisiz sayılmalı");

    const slugs = result.categories.map((c) => c.slug);
    assert.ok(!slugs.includes("bos-kategori"), "yalnızca gizli fotoğrafı olan kategori filtrede görünmemeli");
    assert.deepEqual(slugs, ["ofis", "ekip", "toplantilar", "saha"], "kategoriler panel sırasını korumalı");
  });

  test("visible alanı tanımsızsa görünür kabul edilir; false ise elenir", () => {
    const result = normalizeGallery({
      photos: [
        { id: "a", url: CDN, width: 10, height: 10 },
        { id: "b", url: CDN, width: 10, height: 10, visible: false },
        { id: "a", url: CDN, width: 10, height: 10 },
      ],
    });
    assert.deepEqual(result.photos.map((p) => p.id), ["a"], "tekrarlanan kimlikler bir kez gösterilmeli");
  });

  test("boyut bilgisi eksikse makul varsayılan kullanılır", () => {
    const [photo] = normalizeGallery({ photos: [{ id: "x", url: CDN }] }).photos;
    assert.ok(photo.width > 0 && photo.height > 0);
  });
});

describe("filterByCategory", () => {
  const { photos } = normalizeGallery(getGalleryFixture("mixed"));
  test("null → tümü (yeni dizi)", () => {
    const all = filterByCategory(photos, null);
    assert.equal(all.length, photos.length);
    assert.notEqual(all, photos);
  });
  test("kategori filtresi sırayı korur", () => {
    const ofis = filterByCategory(photos, "fixture-cat-ofis");
    assert.ok(ofis.length > 0);
    assert.ok(ofis.every((p) => p.categoryId === "fixture-cat-ofis"));
    const order = photos.filter((p) => p.categoryId === "fixture-cat-ofis").map((p) => p.id);
    assert.deepEqual(ofis.map((p) => p.id), order);
  });
});

describe("computeMasonry", () => {
  test("yatay / dikey en-boy oranları birim yüksekliğine doğru yansır", () => {
    assert.equal(spanFor(1600, 800), UNITS_PER_COLUMN / 2);
    assert.equal(spanFor(800, 1600), UNITS_PER_COLUMN * 2);
    assert.equal(spanFor(1000, 1000), UNITS_PER_COLUMN);
    assert.equal(spanFor(0, 0), UNITS_PER_COLUMN, "geçersiz boyut kare kabul edilir");
    assert.ok(spanFor(5000, 100) >= 1, "aşırı panoramik en az 1 birim");
  });

  test("her öğe en kısa sütuna yerleşir ve çakışma olmaz", () => {
    const items = [
      { width: 1000, height: 2000 },
      { width: 1000, height: 500 },
      { width: 1000, height: 500 },
      { width: 1000, height: 1000 },
    ];
    const { placements } = computeMasonry(items, 2);
    assert.deepEqual(placements[0], { column: 1, row: 1, span: 100 });
    assert.deepEqual(placements[1], { column: 2, row: 1, span: 25 });
    assert.deepEqual(placements[2], { column: 2, row: 1 + 25 + GAP_UNITS, span: 25 });
    assert.equal(placements[3].column, 2);

    for (const columns of [1, 2, 3, 4]) {
      const fixture = normalizeGallery(getGalleryFixture("many")).photos;
      const { placements: places } = computeMasonry(fixture, columns);
      const byColumn = new Map();
      for (const p of places) {
        assert.ok(p.column >= 1 && p.column <= columns);
        const list = byColumn.get(p.column) ?? [];
        list.push(p);
        byColumn.set(p.column, list);
      }
      for (const list of byColumn.values()) {
        list.sort((a, b) => a.row - b.row);
        for (let i = 1; i < list.length; i += 1) {
          assert.ok(list[i].row >= list[i - 1].row + list[i - 1].span + GAP_UNITS, "aynı sütunda üst üste binme olmamalı");
        }
      }
    }
  });

  test("boş liste ve geçersiz sütun sayısı güvenli", () => {
    assert.deepEqual(computeMasonry([], 3), { placements: [], rows: 0 });
    assert.equal(computeMasonry([{ width: 1, height: 1 }], 0).placements[0].column, 1);
  });

  test("çok sayıda fotoğrafta satır sayısı tarayıcı ızgara sınırının altında kalır", () => {
    const many = Array.from({ length: 200 }, () => ({ width: 1000, height: 1500 }));
    assert.ok(computeMasonry(many, 2).rows < 10000);
  });
});

describe("Sanity Image CDN yardımcıları", () => {
  test("URL parametreleri: genişlik, otomatik format, büyütmeme", () => {
    const url = sanityImageUrl(`${CDN}?w=1`, 640);
    assert.equal(url, `${CDN}?w=640&q=80&auto=format&fit=max`);
  });
  test("srcset orijinal genişliği aşmaz", () => {
    const srcset = buildSrcSet(CDN, 900);
    const widths = srcset.split(", ").map((part) => Number(part.split(" ")[1].replace("w", "")));
    assert.ok(widths.every((w) => w <= 900));
    assert.equal(widths.at(-1), 900);
  });
  test("Sanity dışı (yerel test) görsellerde srcset yok", () => {
    assert.equal(buildSrcSet("/hero-project.png", 1600), undefined);
    assert.equal(buildSrcSet("data:image/svg+xml,abc", 1600), undefined);
    assert.equal(isSanityImageUrl("https://example.com/a.jpg"), false);
  });
  test("fallback src ve sizes", () => {
    assert.match(fallbackSrc(CDN, 500), /w=500/);
    assert.equal(
      masonrySizes({ base: 2, md: 3, lg: 4 }),
      "(min-width: 1440px) 360px, (min-width: 1280px) 25vw, (min-width: 768px) 34vw, 50vw",
    );
  });
});

describe("fixture güvenliği", () => {
  test("yalnızca tanımlı senaryolar kabul edilir", () => {
    for (const s of GALLERY_FIXTURE_SCENARIOS) assert.ok(isGalleryFixtureScenario(s));
    assert.equal(isGalleryFixtureScenario(undefined), false);
    assert.equal(isGalleryFixtureScenario("production"), false);
  });
  test("fixture görselleri harici bir adrese işaret etmez", () => {
    for (const s of GALLERY_FIXTURE_SCENARIOS) {
      for (const photo of getGalleryFixture(s).photos) {
        if (!photo.url) continue;
        assert.ok(photo.url.startsWith("data:image/svg+xml") || photo.url.startsWith("/"), photo.url.slice(0, 40));
      }
    }
  });
});
