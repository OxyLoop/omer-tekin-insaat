// Toplu yükleme aracının saf mantığı — Sanity'ye istek atmadan test edilir.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  validateImageFile,
  partitionFiles,
  createUploadItem,
  updateItem,
  resetForRetry,
  summarize,
  friendlyError,
  buildPhotoDocument,
  itemsReadyToCommit,
  uploadPhaseIdle,
  chunk,
  MAX_FILE_SIZE_BYTES,
} from "../lib/gallery/bulk-upload.ts";

const file = (name, type, size = 1000) => ({ name, type, size });

describe("dosya doğrulama", () => {
  test("JPG/PNG/WebP kabul edilir", () => {
    for (const f of [file("a.jpg", "image/jpeg"), file("b.png", "image/png"), file("c.webp", "image/webp")]) {
      assert.deepEqual(validateImageFile(f), { ok: true });
    }
  });
  test("geçersiz türler reddedilir", () => {
    for (const f of [file("a.pdf", "application/pdf"), file("b.gif", "image/gif"), file("c.heic", "image/heic"), file("x.exe", "")]) {
      assert.equal(validateImageFile(f).ok, false, f.name);
    }
  });
  test("MIME boşsa uzantıya bakılır", () => {
    assert.equal(validateImageFile(file("IMG_1.JPG", "")).ok, true);
  });
  test("boş ve çok büyük dosyalar reddedilir", () => {
    assert.equal(validateImageFile(file("a.jpg", "image/jpeg", 0)).ok, false);
    assert.equal(validateImageFile(file("a.jpg", "image/jpeg", MAX_FILE_SIZE_BYTES + 1)).ok, false);
    assert.equal(validateImageFile(file("a.jpg", "image/jpeg", MAX_FILE_SIZE_BYTES)).ok, true);
  });
  test("karışık seçim geçerli/geçersiz olarak ayrılır, sıra korunur", () => {
    const { accepted, rejected } = partitionFiles([
      file("1.jpg", "image/jpeg"),
      file("2.pdf", "application/pdf"),
      file("3.png", "image/png"),
    ]);
    assert.deepEqual(accepted.map((f) => f.name), ["1.jpg", "3.png"]);
    assert.equal(rejected.length, 1);
    assert.match(rejected[0].reason, /Desteklenmeyen/);
  });
});

describe("kuyruk durumu ve kısmi hatalar", () => {
  const base = [
    createUploadItem(file("1.jpg", "image/jpeg"), 0, "0|a", "u1"),
    createUploadItem(file("2.jpg", "image/jpeg"), 1, "0|b", "u2"),
    createUploadItem(file("3.jpg", "image/jpeg"), 2, "0|c", "u3"),
  ];

  test("bir dosyanın hatası diğerlerini etkilemez", () => {
    let items = updateItem(base, base[0].key, { status: "done", documentId: "d1" });
    items = updateItem(items, base[1].key, { status: "error", error: "x" });
    items = updateItem(items, base[2].key, { status: "done", documentId: "d3" });
    assert.equal(items[0].status, "done");
    assert.equal(items[2].status, "done");
    const s = summarize(items);
    assert.deepEqual([s.done, s.failed, s.finished], [2, 1, true]);
  });

  test("tekrar deneme: görsel yüklendiyse yalnızca kayıt adımı tekrarlanır, sıra ve kimlik korunur", () => {
    const failedAfterUpload = { ...base[1], status: "error", error: "x", assetId: "image-abc", progress: 100 };
    const retried = resetForRetry(failedAfterUpload);
    assert.equal(retried.status, "uploaded");
    assert.equal(retried.documentId, base[1].documentId, "aynı belge kimliği → createIfNotExists çoğaltmaz");
    assert.equal(retried.assetId, "image-abc");
    assert.equal(retried.progress, 100);
    assert.equal(retried.orderRank, "0|b");
    assert.equal(retried.error, undefined);

    const failedUpload = { ...base[1], status: "error", error: "x", progress: 40 };
    assert.equal(resetForRetry(failedUpload).progress, 0);
    assert.equal(resetForRetry(failedUpload).status, "queued");
    assert.equal(resetForRetry(base[0]), base[0], "hatasız öğe değişmez");
  });

  test("kullanıcı dostu hata mesajları", () => {
    assert.match(friendlyError(new Error("Failed to fetch")), /Bağlantı/);
    assert.match(friendlyError(new Error("Request failed 403")), /yetki/);
    assert.match(friendlyError("bilinmeyen"), /Tekrar deneyebilirsiniz/);
  });
});

describe("toplu kayıt (transaction) hazırlığı", () => {
  const items = [
    { ...createUploadItem(file("a.jpg", "image/jpeg"), 0, "0|hzzzzz:", "aaaa"), status: "uploaded", assetId: "image-a" },
    { ...createUploadItem(file("b.jpg", "image/jpeg"), 1, "0|i00007:", "bbbb"), status: "error", error: "x" },
    { ...createUploadItem(file("c.jpg", "image/jpeg"), 2, "0|i0000f:", "cccc"), status: "uploaded", assetId: "image-c" },
    { ...createUploadItem(file("d.jpg", "image/jpeg"), 3, "0|i0000n:", "dddd"), status: "done", assetId: "image-d" },
  ];

  test("belge kimlikleri benzersiz, noktasız (herkese açık okunabilir) ve öngörülebilir", () => {
    const ids = items.map((i) => i.documentId);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.every((id) => id.startsWith("galleryPhoto-") && !id.includes(".")));
  });

  test("yalnızca görseli yüklenmiş ve kaydı bekleyen öğeler commit edilir, seçim sırasıyla", () => {
    assert.deepEqual(itemsReadyToCommit(items).map((i) => i.fileName), ["a.jpg", "c.jpg"]);
  });

  test("yükleme sürerken commit başlamaz", () => {
    assert.equal(uploadPhaseIdle(items), true);
    assert.equal(uploadPhaseIdle([...items, { ...items[0], status: "uploading" }]), false);
    assert.equal(uploadPhaseIdle([...items, { ...items[0], status: "queued" }]), false);
  });

  test("oluşturulan belge: kimlik, görsel referansı, ortak kategori, bayraklar, sıra", () => {
    const doc = buildPhotoDocument(items[0], { categoryId: "cat-ofis", featured: true, visible: false });
    assert.deepEqual(doc, {
      _id: "galleryPhoto-aaaa",
      _type: "galleryPhoto",
      image: { _type: "image", asset: { _type: "reference", _ref: "image-a" } },
      category: { _type: "reference", _ref: "cat-ofis" },
      featured: true,
      visible: false,
      orderRank: "0|hzzzzz:",
    });
    const noCategory = buildPhotoDocument(items[2], { categoryId: "", featured: false, visible: true });
    assert.equal("category" in noCategory, false);
    assert.throws(() => buildPhotoDocument(items[1], { categoryId: "", featured: false, visible: true }));
  });

  test("sıra değerleri seçim sırasıyla artan", () => {
    const ranks = items.map((i) => i.orderRank);
    assert.deepEqual([...ranks].sort(), ranks);
  });

  test("büyük gruplar parçalara bölünür (40 → 50'lik tek parça, 120 → 3 parça)", () => {
    assert.equal(chunk(Array.from({ length: 40 })).length, 1);
    assert.deepEqual(chunk(Array.from({ length: 120 })).map((c) => c.length), [50, 50, 20]);
    assert.deepEqual(chunk([]), []);
  });

  test("özet: kayıt bekleyenler bitmemiş sayılır", () => {
    const s = summarize(items);
    assert.equal(s.finished, false);
    assert.equal(s.done, 1);
    assert.equal(s.failed, 1);
  });
});
