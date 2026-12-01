"use client";

/**
 * "Bizden Kareler" — Toplu Fotoğraf Yükleme paneli (Sanity Studio içinde).
 *
 * Akış:
 *   1. Dosyalar tarayıcıda doğrulanır (tür + boyut) — geçersizler kuyruğa alınmaz.
 *   2. Görseller (asset) TEK TEK yüklenir (aynı anda en fazla 3, ilerleme
 *      yüzdesiyle). Bir görselin başarısız olması diğerlerini etkilemez.
 *   3. Yükleme kuyruğu boşalınca, başarıyla yüklenen görsellerin belgeleri
 *      TOPLU olarak tek bir transaction ile oluşturulur (en fazla 50'lik
 *      parçalar). İçerik tek seferde yayınlanır; webhook "transaction" türünde
 *      ayarlıysa tek bir yeniden derleme tetiklenir (bkz. CLAUDE.md).
 *   4. Her öğenin belge kimliği kuyruğa alınırken üretilir ve `createIfNotExists`
 *      kullanılır: tekrar denemede başarılı kayıtlar ÇOĞALMAZ.
 *
 * Bu bileşen YALNIZCA Studio'da, oturum açmış ve yazma yetkisi olan bir
 * kullanıcının kendi oturumuyla çalışır; kodda token yoktur.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { useClient } from "sanity";
import { Badge, Box, Button, Card, Checkbox, Flex, Heading, Select, Stack, Text } from "@sanity/ui";
import { LexoRank } from "lexorank";

import {
  ACCEPTED_EXTENSIONS,
  buildPhotoDocument,
  chunk,
  itemsReadyToCommit,
  uploadPhaseIdle,
  type UploadOptions,
  ACCEPTED_IMAGE_TYPES,
  MAX_FILE_SIZE_BYTES,
  UPLOAD_CONCURRENCY,
  createUploadItem,
  formatBytes,
  friendlyError,
  partitionFiles,
  resetForRetry,
  summarize,
  updateItem,
  type UploadItem,
} from "@/lib/gallery/bulk-upload";
import { HOME_GALLERY_LIMIT } from "../schemaTypes/documents/galleryPhoto";

interface CategoryOption {
  _id: string;
  title: string;
}

const API_VERSION = "2025-01-01";

const statusLabel: Record<UploadItem["status"], string> = {
  queued: "Sırada",
  uploading: "Yükleniyor",
  uploaded: "Kayıt bekliyor",
  creating: "Kaydediliyor",
  done: "Tamamlandı",
  error: "Hata",
};

const statusTone: Record<UploadItem["status"], "default" | "primary" | "positive" | "critical"> = {
  queued: "default",
  uploading: "primary",
  uploaded: "primary",
  creating: "primary",
  done: "positive",
  error: "critical",
};

export default function BulkUploadPane() {
  const client = useClient({ apiVersion: API_VERSION });

  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [categoryId, setCategoryId] = useState("");
  const [featured, setFeatured] = useState(false);
  const [visible, setVisible] = useState(true);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [rejected, setRejected] = useState<Array<{ name: string; reason: string }>>([]);
  const [dragging, setDragging] = useState(false);

  // Dosya nesneleri state'e konmaz (serileştirilemez); anahtara göre burada tutulur.
  const filesRef = useRef(new Map<string, File>());
  // Yükleme sırasında seçilen ayarların, kullanıcı sonradan değiştirse bile
  // o dosya için sabit kalması amacıyla öğe bazında saklanır.
  const optionsRef = useRef(new Map<string, UploadOptions>());
  const inputRef = useRef<HTMLInputElement>(null);
  const runningRef = useRef(new Set<string>());
  const committingRef = useRef(false);
  // Bu oturumda ayrılmış en son sıra değeri — art arda seçilen gruplar,
  // henüz kaydedilmemiş olsalar bile birbirinin sırasıyla çakışmaz.
  const lastReservedRankRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    client
      .fetch<CategoryOption[]>(
        `*[_type == "galleryCategory" && !(_id in path("drafts.**"))] | order(orderRank asc){ _id, title }`,
      )
      .then((result) => {
        if (!cancelled) setCategories(result ?? []);
      })
      .catch(() => {
        if (!cancelled) setCategories([]);
      });
    return () => {
      cancelled = true;
    };
  }, [client]);

  const addFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (!files.length) return;
      const { accepted, rejected: invalid } = partitionFiles(files);
      setRejected(invalid.map(({ file, reason }) => ({ name: file.name, reason })));
      if (!accepted.length) return;

      // Yeni fotoğraflar listenin SONUNA, seçim sırasıyla eklenir.
      let lastRank: string | null = null;
      try {
        lastRank = await client.fetch<string | null>(
          `*[_type == "galleryPhoto" && defined(orderRank)] | order(orderRank desc)[0].orderRank`,
        );
      } catch {
        lastRank = null;
      }
      const reserved = lastReservedRankRef.current;
      const startFrom = reserved && (!lastRank || reserved > lastRank) ? reserved : lastRank;
      let rank: LexoRank;
      try {
        rank = startFrom ? LexoRank.parse(startFrom) : LexoRank.min();
      } catch {
        rank = LexoRank.min();
      }

      const offset = Date.now();
      const newItems = accepted.map((file, index) => {
        rank = rank.genNext().genNext();
        const item = createUploadItem(file, offset + index, rank.toString(), crypto.randomUUID());
        filesRef.current.set(item.key, file);
        optionsRef.current.set(item.key, { categoryId, featured, visible });
        return item;
      });
      lastReservedRankRef.current = rank.toString();
      setItems((prev) => [...prev, ...newItems]);
    },
    [client, categoryId, featured, visible],
  );

  // 1. aşama: yalnızca görseli (asset) yükler.
  const uploadAsset = useCallback(
    async (item: UploadItem) => {
      const file = filesRef.current.get(item.key);
      if (!file) {
        setItems((prev) => updateItem(prev, item.key, { status: "error", error: "Dosya bulunamadı, lütfen yeniden seçin." }));
        return;
      }

      try {
        setItems((prev) => updateItem(prev, item.key, { status: "uploading", progress: 0 }));
        const assetId = await new Promise<string>((resolve, reject) => {
            client.observable.assets.upload("image", file, { filename: file.name }).subscribe({
              next: (event) => {
                if (event.type === "progress") {
                  setItems((prev) => updateItem(prev, item.key, { progress: Math.round(event.percent) }));
                } else if (event.type === "response") {
                  const id = (event.body as { document?: { _id?: string } })?.document?._id;
                  if (id) resolve(id);
                  else reject(new Error("Görsel yüklendi ancak kimlik alınamadı."));
                }
              },
              error: reject,
            });
          });
        setItems((prev) => updateItem(prev, item.key, { status: "uploaded", assetId, progress: 100 }));
        // Görsel artık Sanity'de; tekrar denemede dosyaya gerek yok.
        filesRef.current.delete(item.key);
      } catch (error) {
        setItems((prev) => updateItem(prev, item.key, { status: "error", error: friendlyError(error) }));
      }
    },
    [client],
  );

  // 2. aşama: yüklenen görsellerin belgelerini toplu transaction ile oluşturur.
  const commitDocuments = useCallback(
    async (ready: UploadItem[]) => {
      for (const group of chunk(ready)) {
        const keys = new Set(group.map((item) => item.key));
        setItems((prev) => prev.map((item) => (keys.has(item.key) ? { ...item, status: "creating" } : item)));
        try {
          const transaction = client.transaction();
          for (const item of group) {
            const options = optionsRef.current.get(item.key) ?? { categoryId: "", featured: false, visible: true };
            transaction.createIfNotExists(buildPhotoDocument(item, options));
          }
          await transaction.commit({ visibility: "async" });
          setItems((prev) => prev.map((item) => (keys.has(item.key) ? { ...item, status: "done" } : item)));
        } catch (error) {
          const message = friendlyError(error);
          setItems((prev) =>
            prev.map((item) => (keys.has(item.key) ? { ...item, status: "error", error: `Kayıt oluşturulamadı: ${message}` } : item)),
          );
        }
      }
    },
    [client],
  );

  // Basit bir iş kuyruğu: aynı anda en fazla UPLOAD_CONCURRENCY dosya işlenir.
  useEffect(() => {
    const running = runningRef.current;
    const slots = UPLOAD_CONCURRENCY - running.size;
    if (slots <= 0) return;
    const next = items.filter((item) => item.status === "queued" && !running.has(item.key)).slice(0, slots);
    for (const item of next) {
      running.add(item.key);
      uploadAsset(item).finally(() => {
        running.delete(item.key);
        // Bir slot boşaldığında kuyruğun yeniden değerlendirilmesi için
        // state'i (değiştirmeden) tetikle.
        setItems((prev) => [...prev]);
      });
    }
  }, [items, uploadAsset]);

  // Yükleme kuyruğu boşaldığında bekleyen belgeleri toplu olarak kaydet.
  useEffect(() => {
    if (committingRef.current || runningRef.current.size > 0 || !uploadPhaseIdle(items)) return;
    const ready = itemsReadyToCommit(items);
    if (!ready.length) return;
    committingRef.current = true;
    commitDocuments(ready).finally(() => {
      committingRef.current = false;
      setItems((prev) => [...prev]);
    });
  }, [items, commitDocuments]);

  const summary = useMemo(() => summarize(items), [items]);

  const retry = (key: string) => setItems((prev) => prev.map((item) => (item.key === key ? resetForRetry(item) : item)));
  const retryAll = () => setItems((prev) => prev.map(resetForRetry));
  const clearFinished = () => setItems((prev) => prev.filter((item) => item.status !== "done"));

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer?.files?.length) void addFiles(event.dataTransfer.files);
  };

  return (
    <Box padding={4} style={{ maxWidth: 880 }}>
      <Stack gap={5}>
        <Stack gap={3}>
          <Heading as="h2" size={2}>
            Toplu Fotoğraf Yükleme
          </Heading>
          <Text size={1} muted>
            Birden fazla fotoğrafı tek seferde yükleyin. Her fotoğraf ayrı bir kayıt olarak listenin sonuna
            eklenir; daha sonra “Fotoğraflar” listesinden başlık, açıklama ve alternatif metin
            ekleyebilir, sürükle-bırak ile sıralayabilirsiniz.
          </Text>
          <Text size={1} muted>
            Ana sayfada en fazla {HOME_GALLERY_LIMIT} fotoğraf gösterilir (öne çıkarılmış ve görünür
            olanlardan listedeki sıraya göre ilk {HOME_GALLERY_LIMIT} tanesi).
          </Text>
        </Stack>

        <Card padding={4} radius={2} border tone="transparent">
          <Stack gap={4}>
            <Text size={1} weight="semibold">
              Bu yüklemedeki tüm fotoğraflara uygulanacak ayarlar
            </Text>
            <Stack gap={2}>
              <Text size={1} as="label" htmlFor="bulk-category">
                Ortak kategori (isteğe bağlı)
              </Text>
              <Select
                id="bulk-category"
                value={categoryId}
                onChange={(event) => setCategoryId(event.currentTarget.value)}
              >
                <option value="">Kategori atama (sonra da seçilebilir)</option>
                {categories.map((category) => (
                  <option key={category._id} value={category._id}>
                    {category.title}
                  </option>
                ))}
              </Select>
              {categories.length === 0 && (
                <Text size={1} muted>
                  Henüz yayınlanmış kategori yok. “Kategoriler” bölümünden yeni kategori ekleyebilirsiniz.
                </Text>
              )}
            </Stack>
            <Flex align="center" gap={3} as="label">
              <Checkbox checked={visible} onChange={(event) => setVisible(event.currentTarget.checked)} />
              <Text size={1}>Sitede görünür olsun</Text>
            </Flex>
            <Flex align="center" gap={3} as="label">
              <Checkbox checked={featured} onChange={(event) => setFeatured(event.currentTarget.checked)} />
              <Text size={1}>Ana sayfada öne çıkar</Text>
            </Flex>
            <Text size={1} muted>
              Not: Kaydedilen fotoğraflar doğrudan yayınlanır ve site birkaç dakika içinde otomatik olarak
              güncellenir. Bir fotoğrafı silmeden gizlemek için “Sitede Görünür” seçeneğini kapatabilirsiniz.
            </Text>
          </Stack>
        </Card>

        <Card
          padding={5}
          radius={3}
          border
          tone={dragging ? "primary" : "default"}
          style={{ borderStyle: "dashed", borderWidth: 2, textAlign: "center", cursor: "pointer" }}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              inputRef.current?.click();
            }
          }}
          aria-label="Fotoğraf seçin veya buraya sürükleyin"
        >
          <Stack gap={3}>
            <Text size={2} weight="semibold">
              Fotoğrafları buraya sürükleyip bırakın
            </Text>
            <Text size={1} muted>
              veya tıklayarak bilgisayarınızdan seçin — JPG, PNG, WebP · dosya başına en fazla{" "}
              {formatBytes(MAX_FILE_SIZE_BYTES)}
            </Text>
          </Stack>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={[...ACCEPTED_IMAGE_TYPES, ...ACCEPTED_EXTENSIONS].join(",")}
            style={{ display: "none" }}
            onChange={(event) => {
              if (event.currentTarget.files) void addFiles(event.currentTarget.files);
              event.currentTarget.value = "";
            }}
          />
        </Card>

        {rejected.length > 0 && (
          <Card padding={4} radius={2} tone="critical" border>
            <Stack gap={3}>
              <Text size={1} weight="semibold">
                {rejected.length} dosya yüklenmedi:
              </Text>
              {rejected.map((entry) => (
                <Text key={entry.name} size={1}>
                  {entry.name} — {entry.reason}
                </Text>
              ))}
            </Stack>
          </Card>
        )}

        {items.length > 0 && (
          <Stack gap={3}>
            <Flex align="center" justify="space-between" gap={3} wrap="wrap">
              <Text size={1} weight="semibold">
                {summary.done} / {summary.total} tamamlandı
                {summary.failed > 0 ? ` · ${summary.failed} hata` : ""}
                {!summary.finished ? " · yükleniyor…" : ""}
              </Text>
              <Flex gap={2}>
                {summary.failed > 0 && (
                  <Button text="Başarısızları Tekrar Dene" tone="critical" mode="ghost" onClick={retryAll} />
                )}
                {summary.done > 0 && summary.finished && (
                  <Button text="Tamamlananları Listeden Kaldır" mode="ghost" onClick={clearFinished} />
                )}
              </Flex>
            </Flex>

            {items.map((item) => (
              <Card key={item.key} padding={3} radius={2} border>
                <Stack gap={3}>
                  <Flex align="center" justify="space-between" gap={3}>
                    <Box flex={1} style={{ minWidth: 0 }}>
                      <Text size={1} textOverflow="ellipsis">
                        {item.fileName}{" "}
                        <span style={{ opacity: 0.6 }}>({formatBytes(item.size)})</span>
                      </Text>
                    </Box>
                    <Badge tone={statusTone[item.status]}>{statusLabel[item.status]}</Badge>
                    {item.status === "error" && (
                      <Button text="Tekrar Dene" mode="ghost" fontSize={1} padding={2} onClick={() => retry(item.key)} />
                    )}
                  </Flex>
                  {(item.status === "uploading" || item.status === "uploaded" || item.status === "creating") && (
                    <div
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={item.progress}
                      aria-label={`${item.fileName} yükleme ilerlemesi`}
                      style={{ height: 4, borderRadius: 2, background: "var(--card-border-color)" }}
                    >
                      <div
                        style={{
                          height: "100%",
                          width: `${item.progress}%`,
                          borderRadius: 2,
                          background: "var(--card-focus-ring-color)",
                          transition: "width 0.2s",
                        }}
                      />
                    </div>
                  )}
                  {item.error && (
                    <Text size={1} style={{ color: "var(--card-badge-critical-fg-color, #c33)" }}>
                      {item.error}
                    </Text>
                  )}
                </Stack>
              </Card>
            ))}
          </Stack>
        )}
      </Stack>
    </Box>
  );
}
