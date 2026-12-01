/**
 * "Bizden Kareler" toplu yükleme aracının saf (yan etkisiz) mantığı.
 * Studio bileşeninden (sanity/components/BulkUploadPane.tsx) ayrı tutulur ki
 * Sanity'ye hiçbir istek atmadan otomatik testlerle doğrulanabilsin
 * (bkz. tests/gallery-bulk-upload.test.mjs).
 *
 * Not: Bu dosya Node'un yerleşik tip ayıklama (type stripping) özelliğiyle
 * test edildiği için yalnızca `import type` kullanır ve başka modül içe
 * aktarmaz.
 */

export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const ACCEPTED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"] as const;
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
export const UPLOAD_CONCURRENCY = 3;
/** Tek transaction'da oluşturulacak en fazla belge (büyük yüklemeler parçalara bölünür). */
export const COMMIT_CHUNK_SIZE = 50;

/**
 * Akış: queued → uploading → uploaded (görsel hazır, belge bekliyor)
 *       → creating (transaction) → done | error
 * Belgeler, yükleme kuyruğu boşaldığında TOPLU olarak tek transaction ile
 * oluşturulur (bkz. BulkUploadPane). Böylece içerik tek seferde yayınlanır.
 */
export type UploadStatus = "queued" | "uploading" | "uploaded" | "creating" | "done" | "error";

export interface UploadItem {
  /** Yerel benzersiz anahtar (dosya adı + boyut + sıra). */
  key: string;
  fileName: string;
  size: number;
  status: UploadStatus;
  /** 0–100 arası yükleme yüzdesi. */
  progress: number;
  /** Görsel varlığı (asset) yüklendiyse kimliği — tekrar denemede yeniden yüklenmez. */
  assetId?: string;
  /**
   * Belge kimliği — kuyruğa alınırken BİR KEZ üretilir ve tekrar denemelerde
   * aynen kullanılır. Belgeler `createIfNotExists` ile yazıldığı için, yanıtı
   * kaybolan (ama aslında başarılı olan) bir işlem tekrar denendiğinde kayıt
   * çoğalmaz. Nokta (.) içermez — noktalı kimlikler herkese açık okunamaz.
   */
  documentId: string;
  /** Sıralama değeri — seçim sırasında ayrılır, tekrar denemede korunur. */
  orderRank?: string;
  error?: string;
}

export interface FileLike {
  name: string;
  size: number;
  type: string;
}

export type FileValidation = { ok: true } | { ok: false; reason: string };

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot).toLowerCase() : "";
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Dosya türünü ve boyutunu yüklemeden ÖNCE kontrol eder. */
export function validateImageFile(file: FileLike): FileValidation {
  const typeOk = (ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type);
  // Bazı tarayıcılar/işletim sistemleri MIME türünü boş bildirebilir; bu
  // durumda uzantıya bakılır.
  const extOk = (ACCEPTED_EXTENSIONS as readonly string[]).includes(extensionOf(file.name));
  if (!(typeOk || (!file.type && extOk))) {
    return { ok: false, reason: "Desteklenmeyen dosya türü. Yalnızca JPG, PNG ve WebP fotoğraflar yüklenebilir." };
  }
  if (file.size <= 0) {
    return { ok: false, reason: "Dosya boş görünüyor." };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      reason: `Dosya çok büyük (${formatBytes(file.size)}). En fazla ${formatBytes(MAX_FILE_SIZE_BYTES)} olabilir.`,
    };
  }
  return { ok: true };
}

/**
 * Seçilen dosyaları geçerli/geçersiz olarak ayırır. Geçersiz dosyalar kuyruğa
 * hiç alınmaz ve kullanıcıya nedeniyle birlikte bildirilir.
 */
export function partitionFiles<T extends FileLike>(files: readonly T[]) {
  const accepted: T[] = [];
  const rejected: Array<{ file: T; reason: string }> = [];
  for (const file of files) {
    const result = validateImageFile(file);
    if (result.ok) accepted.push(file);
    else rejected.push({ file, reason: result.reason });
  }
  return { accepted, rejected };
}

export function createUploadItem(file: FileLike, index: number, orderRank: string | undefined, uuid: string): UploadItem {
  return {
    key: `${index}-${file.name}-${file.size}`,
    fileName: file.name,
    size: file.size,
    status: "queued",
    progress: 0,
    orderRank,
    documentId: `galleryPhoto-${uuid}`,
  };
}

export interface UploadOptions {
  categoryId: string;
  featured: boolean;
  visible: boolean;
}

/** Bir yükleme öğesinden oluşturulacak (yayınlanmış) galeri belgesi. */
export function buildPhotoDocument(item: UploadItem, options: UploadOptions) {
  if (!item.assetId) throw new Error("Görsel henüz yüklenmedi.");
  return {
    _id: item.documentId,
    _type: "galleryPhoto" as const,
    image: { _type: "image" as const, asset: { _type: "reference" as const, _ref: item.assetId } },
    ...(options.categoryId ? { category: { _type: "reference" as const, _ref: options.categoryId } } : {}),
    featured: options.featured,
    visible: options.visible,
    ...(item.orderRank ? { orderRank: item.orderRank } : {}),
  };
}

/** Görseli yüklenmiş, belgesi henüz oluşturulmamış öğeler (seçim sırasıyla). */
export function itemsReadyToCommit(items: readonly UploadItem[]): UploadItem[] {
  return items.filter((item) => item.status === "uploaded" && Boolean(item.assetId));
}

/** Yükleme aşaması bitti mi? (kuyrukta veya yüklenmekte olan dosya yok) */
export function uploadPhaseIdle(items: readonly UploadItem[]): boolean {
  return !items.some((item) => item.status === "queued" || item.status === "uploading");
}

export function chunk<T>(list: readonly T[], size = COMMIT_CHUNK_SIZE): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < list.length; index += Math.max(1, size)) out.push(list.slice(index, index + Math.max(1, size)));
  return out;
}

/** Bir öğeyi değiştirmeden, güncellenmiş kopyasıyla yeni bir liste döndürür. */
export function updateItem(items: readonly UploadItem[], key: string, patch: Partial<UploadItem>): UploadItem[] {
  return items.map((item) => (item.key === key ? { ...item, ...patch } : item));
}

/**
 * Başarısız bir öğeyi tekrar kuyruğa alır. Görsel zaten yüklendiyse
 * (assetId varsa) yalnızca belge oluşturma adımı tekrarlanır.
 */
export function resetForRetry(item: UploadItem): UploadItem {
  if (item.status !== "error") return item;
  // Görsel yüklendiyse doğrudan "belge bekliyor" durumuna döner; aynı
  // documentId ve orderRank korunur (çoğalma ve sıra kayması olmaz).
  return item.assetId
    ? { ...item, status: "uploaded", error: undefined, progress: 100 }
    : { ...item, status: "queued", error: undefined, progress: 0 };
}

export function summarize(items: readonly UploadItem[]) {
  const count = (status: UploadStatus) => items.filter((item) => item.status === status).length;
  const done = count("done");
  const failed = count("error");
  const active = count("uploading") + count("creating");
  const queued = count("queued") + count("uploaded");
  return { total: items.length, done, failed, active, queued, finished: active === 0 && queued === 0 };
}

/** Kullanıcıya gösterilecek, teknik olmayan Türkçe hata mesajı üretir. */
export function friendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (/network|failed to fetch|timeout/i.test(message)) {
    return "Bağlantı hatası. İnternet bağlantınızı kontrol edip tekrar deneyin.";
  }
  if (/permission|unauthorized|forbidden|401|403/i.test(message)) {
    return "Bu işlem için yetkiniz yok. Lütfen yeniden giriş yapın.";
  }
  if (/too large|413/i.test(message)) {
    return "Dosya sunucu tarafından çok büyük bulundu.";
  }
  return "Yükleme başarısız oldu. Tekrar deneyebilirsiniz.";
}
