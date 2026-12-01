/**
 * "Bizden Kareler" — GERÇEK Sanity entegrasyon testi (YALNIZCA development dataset).
 *
 * Çalıştırma (Sanity CLI ile giriş yapılmış olmalı; token koda yazılmaz,
 * CLI kullanıcının kendi oturumunu enjekte eder):
 *
 *   npx sanity exec tests/integration/sanity-dev.integration.mjs --with-user-token
 *
 * GÜVENLİK: Dataset sabit olarak "development"tır; başka bir dataset'e
 * bağlanmayı reddeder. Production'a ASLA yazmaz. Test belgeleri "itest-"
 * önekiyle oluşturulur ve sonunda (KEEP_TEST_DATA=1 değilse) silinmez —
 * frontend kontrolü için bırakılır; temizlik için CLEANUP_ONLY=1 kullanın.
 *
 * `npm test` kapsamında DEĞİLDİR (ağ + yetki gerektirir).
 */
import { getCliClient } from "sanity/cli";
import { deflateSync } from "node:zlib";
import { LexoRank } from "lexorank";

const DATASET = "development";
const API_VERSION = "2025-01-01";
const PREFIX = "itest-";

const client = getCliClient({ apiVersion: API_VERSION, dataset: DATASET, useCdn: false, perspective: "raw" });
if (client.config().dataset !== DATASET) {
  throw new Error(`GÜVENLİK: dataset "${client.config().dataset}" — yalnızca "${DATASET}" kabul edilir.`);
}

const results = [];
const record = (name, status, detail = "") => {
  results.push({ name, status, detail });
  console.log(`${status === "PASS" ? "✔" : status === "FAIL" ? "✘" : "•"} [${status}] ${name}${detail ? ` — ${detail}` : ""}`);
};
const check = (name, condition, detail = "") => record(name, condition ? "PASS" : "FAIL", detail);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const now = () => performance.now();

// ---------------------------------------------------------------------------
// Basit PNG üretici (bağımlılıksız): farklı en-boy oranlarında degrade görseller
// ---------------------------------------------------------------------------
const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typed = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typed));
  return Buffer.concat([length, typed, crc]);
}
function makePng(width, height, seed) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  const base = [(seed * 47) % 200, (seed * 89) % 200, (seed * 131) % 200];
  for (let y = 0; y < height; y += 1) {
    const row = y * (width * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const i = row + 1 + x * 3;
      const t = (x / width + y / height) / 2;
      raw[i] = Math.min(255, base[0] + t * 55);
      raw[i + 1] = Math.min(255, base[1] + t * 55);
      raw[i + 2] = Math.min(255, base[2] + t * 55);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}
const SHAPES = [
  [1200, 800],
  [800, 1200],
  [1000, 1000],
  [1280, 720],
  [900, 1200],
  [1500, 1000],
  [700, 1050],
];

async function uploadAll(count, startSeed) {
  // Görseller tek tek (aynı anda en fazla 3) yüklenir — toplu yükleme panelinin 1. aşaması.
  const started = now();
  const assets = new Array(count);
  let next = 0;
  async function worker() {
    while (next < count) {
      const index = next++;
      const [w, h] = SHAPES[(startSeed + index) % SHAPES.length];
      const asset = await client.assets.upload("image", makePng(w, h, startSeed + index), {
        filename: `${PREFIX}${startSeed + index}-${w}x${h}.png`,
      });
      assets[index] = asset._id;
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  return { assets, ms: Math.round(now() - started) };
}

async function lastPhotoRank() {
  return client.fetch(`*[_type == "galleryPhoto" && defined(orderRank)] | order(orderRank desc)[0].orderRank`);
}

/** Toplu yükleme panelinin 2. aşaması: belgeleri tek transaction ile oluşturur. */
async function commitPhotos(assetIds, { categoryId, featured = false, visible = true, idStart }) {
  let rank = LexoRank.parse((await lastPhotoRank()) ?? LexoRank.min().toString());
  const docs = assetIds.map((assetId, index) => {
    rank = rank.genNext().genNext();
    return {
      _id: `galleryPhoto-${PREFIX}${idStart + index}`,
      _type: "galleryPhoto",
      image: { _type: "image", asset: { _type: "reference", _ref: assetId } },
      ...(categoryId ? { category: { _type: "reference", _ref: categoryId } } : {}),
      featured,
      visible,
      orderRank: rank.toString(),
    };
  });
  const transaction = client.transaction();
  docs.forEach((doc) => transaction.createIfNotExists(doc));
  const started = now();
  const result = await transaction.commit({ visibility: "sync" });
  return { docs, result, ms: Math.round(now() - started) };
}

/** Bir işlem sırasında dinleyiciden gelen mutasyon olaylarını sayar (webhook davranışına yakın gözlem). */
async function observeMutations(filter, action) {
  const events = [];
  let resolveWelcome;
  const welcomed = new Promise((resolve) => (resolveWelcome = resolve));
  const subscription = client
    .listen(filter, {}, { includeResult: false, events: ["welcome", "mutation"], visibility: "query" })
    .subscribe((event) => {
      if (event.type === "welcome") resolveWelcome();
      if (event.type === "mutation") events.push({ documentId: event.documentId, transactionId: event.transactionId });
    });
  await Promise.race([welcomed, sleep(5000)]);
  const value = await action();
  await sleep(4000);
  subscription.unsubscribe();
  return { value, events, transactions: new Set(events.map((e) => e.transactionId)).size };
}

async function cleanup() {
  const ids = await client.fetch(`*[_id match "*${PREFIX}*"]._id`);
  const photoIds = ids.filter((id) => id.includes("galleryPhoto"));
  const otherIds = ids.filter((id) => !id.includes("galleryPhoto"));
  if (photoIds.length) {
    const tx = client.transaction();
    photoIds.forEach((id) => tx.delete(id));
    await tx.commit();
  }
  if (otherIds.length) {
    const tx = client.transaction();
    otherIds.forEach((id) => tx.delete(id));
    await tx.commit();
  }
  const assetIds = await client.fetch(`*[_type == "sanity.imageAsset" && originalFilename match "${PREFIX}*"]._id`);
  for (const id of assetIds) await client.delete(id).catch(() => {});
  console.log(`Temizlik: ${photoIds.length} fotoğraf, ${otherIds.length} kategori, ${assetIds.length} görsel silindi.`);
}

// ---------------------------------------------------------------------------
async function main() {
  console.log(`Sanity proje ${client.config().projectId} / dataset ${client.config().dataset}`);
  await cleanup();
  if (process.env.CLEANUP_ONLY === "1") return;

  // ---- Kategoriler ---------------------------------------------------------
  let rank = LexoRank.min();
  const cat = (key, title, slug) => {
    rank = rank.genNext().genNext();
    return { _id: `${PREFIX}cat-${key}`, _type: "galleryCategory", title, slug: { _type: "slug", current: slug }, orderRank: rank.toString() };
  };
  const categories = [cat("ofis", "Ofis", "ofis"), cat("ekip", "Ekip", "ekip"), cat("toplanti", "Toplantılar", "toplantilar"), cat("saha", "Saha", "saha"), cat("silinecek", "Kullanılmayan", "kullanilmayan")];
  const catTx = client.transaction();
  categories.forEach((c) => catTx.createOrReplace(c));
  await catTx.commit({ visibility: "sync" });
  const created = await client.fetch(`*[_type == "galleryCategory" && _id match "${PREFIX}*"] | order(orderRank asc).title`);
  check("Kategori oluşturma (Ofis, Ekip, Toplantılar, Saha + 1)", created.length === 5, created.join(", "));

  // Sıralama: Saha'yı Ofis ile Ekip arasına taşı (orderable-document-list'in yaptığı gibi "between").
  const ofisRank = LexoRank.parse(categories[0].orderRank);
  const ekipRank = LexoRank.parse(categories[1].orderRank);
  await client.patch(`${PREFIX}cat-saha`).set({ orderRank: ofisRank.between(ekipRank).toString() }).commit({ visibility: "sync" });
  const reordered = await client.fetch(`*[_type == "galleryCategory" && _id match "${PREFIX}*"] | order(orderRank asc).title`);
  check("Kategori sıralamasını değiştirme", reordered.slice(0, 3).join(",") === "Ofis,Saha,Ekip", reordered.join(", "));

  await client.patch(`${PREFIX}cat-toplanti`).set({ title: "Toplantılar ve Sunumlar" }).commit({ visibility: "sync" });
  const renamed = await client.fetch(`*[_id == "${PREFIX}cat-toplanti"][0].title`);
  check("Kategori adını düzenleme", renamed === "Toplantılar ve Sunumlar", renamed);
  await client.patch(`${PREFIX}cat-toplanti`).set({ title: "Toplantılar" }).commit({ visibility: "sync" });

  await client.delete(`${PREFIX}cat-silinecek`);
  const deleted = await client.fetch(`count(*[_id == "${PREFIX}cat-silinecek"])`);
  check("Kullanılmayan kategoriyi silme", deleted === 0);

  // ---- Tekli yükleme -----------------------------------------------------------
  const single = await uploadAll(1, 100);
  const one = await commitPhotos(single.assets, { categoryId: `${PREFIX}cat-ofis`, featured: true, idStart: 1 });
  check("Tekli fotoğraf yükleme + kayıt", (await client.fetch(`count(*[_id == "galleryPhoto-${PREFIX}1"])`)) === 1, `yükleme ${single.ms} ms, kayıt ${one.ms} ms`);

  // Kullanılan kategorinin silinmesi engellenmeli (güçlü referans).
  try {
    await client.delete(`${PREFIX}cat-ofis`);
    check("Kullanılan kategorinin silinmesi engellenir", false, "silme BAŞARILI oldu (beklenmiyordu)");
  } catch (error) {
    const message = String(error?.message || error);
    check("Kullanılan kategorinin silinmesi engellenir", /reference|referenced|Mutation\(s\) failed/i.test(message), message.slice(0, 140));
  }

  // ---- Toplu yükleme: 6, 20, 40 ----------------------------------------------
  const perf = [];
  let idCursor = 2;
  const categoryCycle = [`${PREFIX}cat-ofis`, `${PREFIX}cat-ekip`, `${PREFIX}cat-toplanti`, `${PREFIX}cat-saha`];
  for (const [i, size] of [6, 20, 40].entries()) {
    const uploaded = await uploadAll(size, 200 + i * 100);
    const observed = await observeMutations(`*[_type == "galleryPhoto" && _id match "galleryPhoto-${PREFIX}*"]`, () =>
      commitPhotos(uploaded.assets, { categoryId: categoryCycle[i % 4], featured: i === 0, idStart: idCursor }),
    );
    idCursor += size;
    perf.push({ size, uploadMs: uploaded.ms, commitMs: observed.value.ms, events: observed.events.length, transactions: observed.transactions });
    check(
      `Toplu yükleme ${size} fotoğraf (tek transaction)`,
      observed.value.result.results.length === size,
      `yükleme ${uploaded.ms} ms (${Math.round(uploaded.ms / size)} ms/foto), kayıt ${observed.value.ms} ms, dinleyici: ${observed.events.length} belge olayı / ${observed.transactions} transaction`,
    );
  }

  // Ortak kategori: 20'lik grup tek kategoriye atanmış olmalı.
  const commonCat = await client.fetch(`array::unique(*[_type == "galleryPhoto" && _id in $ids].category._ref)`, {
    ids: Array.from({ length: 20 }, (_, k) => `galleryPhoto-${PREFIX}${8 + k}`),
  });
  check("Ortak kategori atama", commonCat.length === 1, commonCat.join(","));

  // ---- Tekrar deneme: aynı transaction yeniden gönderilirse çoğalma olmamalı ----
  const before = await client.fetch(`count(*[_type == "galleryPhoto" && _id match "galleryPhoto-${PREFIX}*"])`);
  const replay = client.transaction();
  for (let k = 2; k < 8; k += 1) {
    replay.createIfNotExists({ _id: `galleryPhoto-${PREFIX}${k}`, _type: "galleryPhoto", featured: false, visible: true });
  }
  await replay.commit({ visibility: "sync" });
  const after = await client.fetch(`count(*[_type == "galleryPhoto" && _id match "galleryPhoto-${PREFIX}*"])`);
  const untouched = await client.fetch(`*[_id == "galleryPhoto-${PREFIX}2"][0]{ featured, "hasImage": defined(image.asset) }`);
  check("Tekrar denemede başarılı kayıtlar çoğalmaz (createIfNotExists)", before === after && untouched.featured === true && untouched.hasImage, `${before} → ${after}`);

  // ---- Kısmi hata: geçersiz dosya reddedilir, diğerleri etkilenmez ------------
  let invalidRejected = false;
  try {
    await client.assets.upload("image", Buffer.from("bu bir görsel değil"), { filename: `${PREFIX}gecersiz.png` });
  } catch {
    invalidRejected = true;
  }
  const partial = await uploadAll(2, 900);
  await commitPhotos(partial.assets, { categoryId: `${PREFIX}cat-saha`, idStart: 500 });
  check("Geçersiz dosya sunucuda da reddedilir; diğer yüklemeler etkilenmez", invalidRejected && (await client.fetch(`count(*[_id in ["galleryPhoto-${PREFIX}500","galleryPhoto-${PREFIX}501"]])`)) === 2);

  // Başarısız transaction (geçersiz referans) → hiçbir belge oluşmamalı, tekrar deneme başarılı olmalı.
  const failing = await uploadAll(2, 950);
  let txFailed = false;
  try {
    await client
      .transaction()
      .createIfNotExists({ _id: `galleryPhoto-${PREFIX}600`, _type: "galleryPhoto", image: { _type: "image", asset: { _type: "reference", _ref: failing.assets[0] } }, visible: true })
      .createIfNotExists({ _id: `galleryPhoto-${PREFIX}601`, _type: "galleryPhoto", category: { _type: "reference", _ref: "olmayan-kategori" }, visible: true })
      .commit();
  } catch {
    txFailed = true;
  }
  const afterFail = await client.fetch(`count(*[_id in ["galleryPhoto-${PREFIX}600","galleryPhoto-${PREFIX}601"]])`);
  check("Transaction atomik: hatalı grupta hiçbir belge oluşmaz", txFailed && afterFail === 0, `txFailed=${txFailed}, oluşan=${afterFail}`);
  await commitPhotos(failing.assets, { categoryId: `${PREFIX}cat-saha`, idStart: 600 });
  check("Başarısız grubu yeniden kaydetme", (await client.fetch(`count(*[_id in ["galleryPhoto-${PREFIX}600","galleryPhoto-${PREFIX}601"]])`)) === 2);

  // ---- Sıralama tutarlılığı ---------------------------------------------------
  const ranks = await client.fetch(`*[_type == "galleryPhoto" && _id match "galleryPhoto-${PREFIX}*"] | order(orderRank asc){ _id, orderRank }`);
  const unique = new Set(ranks.map((r) => r.orderRank)).size === ranks.length;
  const numericOrder = ranks.map((r) => Number(r._id.split(PREFIX)[1]));
  const monotonic = numericOrder.every((n, idx) => idx === 0 || n > numericOrder[idx - 1]);
  check("Sıralama değerleri benzersiz ve yükleme sırasıyla tutarlı", unique && monotonic, `${ranks.length} kayıt`);

  // Sıralama değiştirme: son fotoğrafı en başa al.
  const first = LexoRank.parse(ranks[0].orderRank);
  const last = ranks[ranks.length - 1];
  await client.patch(last._id).set({ orderRank: LexoRank.min().between(first).toString() }).commit({ visibility: "sync" });
  const newFirst = await client.fetch(`*[_type == "galleryPhoto" && _id match "galleryPhoto-${PREFIX}*"] | order(orderRank asc)[0]._id`);
  check("Fotoğraf sıralamasını değiştirme", newFirst === last._id, newFirst);

  // ---- Düzenleme, değiştirme, görünürlük, öne çıkarma, silme -------------------
  await client.patch(`galleryPhoto-${PREFIX}3`).set({ title: "Ofis toplantı odası", description: "Haftalık proje değerlendirme toplantısı.", alt: "Toplantı masası ve ekran" }).commit({ visibility: "sync" });
  const edited = await client.fetch(`*[_id == "galleryPhoto-${PREFIX}3"][0]{ title, description, alt }`);
  check("Başlık, açıklama ve alt text düzenleme", edited.title === "Ofis toplantı odası" && Boolean(edited.description) && edited.alt === "Toplantı masası ve ekran");

  const replacement = await uploadAll(1, 990);
  await client.patch(`galleryPhoto-${PREFIX}4`).set({ "image.asset._ref": replacement.assets[0] }).commit({ visibility: "sync" });
  check("Fotoğraf değiştirme (aynı belge, yeni görsel)", (await client.fetch(`*[_id == "galleryPhoto-${PREFIX}4"][0].image.asset._ref`)) === replacement.assets[0]);

  await client.patch(`galleryPhoto-${PREFIX}5`).set({ visible: false, featured: true }).commit({ visibility: "sync" });
  check("Görünürlüğü kapatma (silmeden gizleme)", (await client.fetch(`*[_id == "galleryPhoto-${PREFIX}5"][0].visible`)) === false);

  // 6'dan fazla öne çıkarılmış: 20'lik grubun 4 tanesini de öne çıkar → toplam > 6 görünür featured.
  const extraFeatured = client.transaction();
  for (let k = 8; k < 12; k += 1) extraFeatured.patch(`galleryPhoto-${PREFIX}${k}`, (p) => p.set({ featured: true }));
  await extraFeatured.commit({ visibility: "sync" });
  const featuredVisible = await client.fetch(`count(*[_type == "galleryPhoto" && featured == true && visible != false && _id match "galleryPhoto-${PREFIX}*"])`);
  check("Ana sayfada öne çıkarma (6'dan fazla öne çıkarılmış veri hazırlandı)", featuredVisible > 6, `${featuredVisible} görünür + öne çıkarılmış`);

  await client.delete(`galleryPhoto-${PREFIX}6`);
  check("Fotoğraf silme", (await client.fetch(`count(*[_id == "galleryPhoto-${PREFIX}6"])`)) === 0);

  // ---- Taslak / yayınlanmış ---------------------------------------------------
  // Studio'nun yaptığı gibi: taslak, yayınlanmış belgenin tam kopyası + değişiklik
  // (orderRank dahil — aksi halde sıralama eklentisi "sırası yok" uyarısı verir).
  const published7 = await client.getDocument(`galleryPhoto-${PREFIX}7`);
  await client.createOrReplace({ ...published7, _id: `drafts.galleryPhoto-${PREFIX}7`, title: "TASLAK BAŞLIK — sitede görünmemeli" });
  const anonymous = client.withConfig({ token: undefined, useCdn: false, perspective: "published", withCredentials: false });
  const publicView = await anonymous.fetch(`*[_id == "galleryPhoto-${PREFIX}7"][0].title`);
  const publicDraft = await anonymous.fetch(`count(*[_id == "drafts.galleryPhoto-${PREFIX}7"])`);
  check("Taslak değişiklik yayınlanmış veriyi etkilemez ve herkese açık okunamaz", publicView !== "TASLAK BAŞLIK — sitede görünmemeli" && publicDraft === 0, `public başlık=${publicView ?? "(yok)"}, taslak görünür=${publicDraft}`);

  // Gizli fotoğraf herkese açık galeri sorgusunda yer almamalı.
  const publicGallery = await anonymous.fetch(`*[_type == "galleryPhoto" && visible != false && defined(image.asset)]._id`);
  check("Gizli fotoğraf herkese açık sorguda yok", !publicGallery.includes(`galleryPhoto-${PREFIX}5`), `${publicGallery.length} görünür`);

  console.log("\nPERFORMANS", JSON.stringify(perf));
  const failed = results.filter((r) => r.status === "FAIL").length;
  console.log(`\nSONUÇ: ${results.length - failed} PASS / ${failed} FAIL`);
  if (failed) process.exitCode = 1;
}

main().catch((error) => {
  console.error("Beklenmeyen hata:", error?.message || error);
  process.exitCode = 1;
});
