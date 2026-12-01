# CLAUDE.md — Ömer Tekin Mühendislik ve İnşaat

@AGENTS.md

<!-- AGENTS.md, `next dev` tarafından otomatik üretilir/güncellenir (Next.js 16 ajan kuralları). Kapatmak için next.config'de `agentRules: false`. -->

Gerçek bir müşteriye teslim edilmiş, **canlıda olan** kurumsal web sitesi.
Canlı: https://omertekinmuhendislik.com · Repo: https://github.com/OxyLoop/omer-tekin-insaat (public, tek branch `main`).
Arayüz dili Türkçe; commit mesajları ve kod yorumları ağırlıklı Türkçe.

## Üretim güvenliği — kesin kurallar

- `main`'e her push **otomatik olarak canlıya deploy eder** (GitHub Actions → GitHub Pages). Kullanıcı açıkça istemeden commit/push yapma, workflow tetikleme.
- `npm run seed` (`scripts/seed-sanity.mjs`) yalnızca BOŞ bir dataset'i doldurmak içindir. Phase 4'te korumalar eklendi: dataset açıkça verilmeli (`--dataset`), `production` reddedilir (`--allow-production` + `SEED_CONFIRM_PRODUCTION=<projectId>/production` olmadan), varsayılan dry-run (`--write` olmadan yazmaz), dolu dataset'te durur, `createIfNotExists` kullanır (`--overwrite` production'da yasak). `.env.local` + `.env` okur. Yine de kullanıcı açıkça istemeden **çalıştırma**. `SANITY_API_WRITE_TOKEN` yerelde tanımlanmamalı.
- Yerelde `/admin` üzerinden kaydedilen her şey, `.env.local`'deki `NEXT_PUBLIC_SANITY_DATASET` hangi dataset'i gösteriyorsa ONA yazılır. Test için **`development`** dataset'i var (public, boş açıldı, production'dan kopyalanmadı). Production dışı dataset'te panel başlığı "— TEST (dataset)" gösterir. Production'a dönmeden önce `.env.local`'i kontrol et.
- `.env.local`'de `NEXT_PUBLIC_FORMSPREE_ENDPOINT` bilerek boş: doldurulursa yerel testler müşterinin gerçek e-postasına mesaj gönderir.
- Domain/DNS (Cloudflare), GitHub Pages ayarları, Sanity üyeleri ve müşteri erişimleri bu repodan yönetilmez; dokunma.
- Footer'daki "Designed & Developed by Arda Sarı" kredisi (LinkedIn: `https://www.linkedin.com/in/arda-sari`) korunmalı — `components/layout/Footer.tsx`.
- Tasarım kodda, içerik CMS'te: görsel/tasarım kararları Sanity alanı olarak açılmaz (bkz. `lib/sanity/object-position-overrides.ts`).

## Komutlar

Node, nvm ile kurulu (Node 22 LTS, `nvm alias default 22`). Paket yöneticisi **npm** (`package-lock.json`, lockfileVersion 3).

```bash
npm ci            # bağımlılıklar (lock dosyasına sadık; npm install kullanma)
npm run dev       # http://localhost:3000 (Turbopack)
npm run build     # statik export → out/
npm run lint      # eslint (eslint-config-next)
npx next typegen && npx tsc --noEmit   # CI ile aynı tip kontrolü (LayoutProps global tipi typegen ile üretilir)
rm -rf .next out && npm run build      # canlıyla karşılaştırma için TEMİZ build (aşağıdaki önbellek notuna bak)
npm test          # node --test "tests/**/*.test.mjs" — saf mantık testleri (ek bağımlılık yok)
GALLERY_FIXTURE=mixed npm run dev   # "Bizden Kareler"i yerel sahte veriyle çalıştır (bkz. aşağı)
# Gerçek Sanity entegrasyon testi — YALNIZCA development dataset (kodda sabit, başka dataset'i reddeder).
# Önce `npx sanity login` (kullanıcı kendisi yapar). `npm test` kapsamında değildir.
npx sanity exec tests/integration/sanity-dev.integration.mjs --with-user-token
CLEANUP_ONLY=1 npx sanity exec tests/integration/sanity-dev.integration.mjs --with-user-token   # itest- verisini sil
NEXT_PUBLIC_SANITY_DATASET=production npm run build   # .env.local development iken production verisiyle build
```

Testler Node 22'nin yerleşik test çalıştırıcısı + tip ayıklama (type stripping) ile `.mjs` dosyalarından `.ts` modüllerini doğrudan içe aktarır. Bu yüzden `lib/gallery/{normalize,masonry,image,bulk-upload,fixtures}.ts` **saf** kalmalı: yalnızca `import type` ve göreli yol (alias `@/` yok). Doğrulama = test + lint + tsc + build + tarayıcıda kontrol.
Yerel build'i canlıyla karşılaştırmak için `out/` HTML'leri canlı sayfalarla birebir aynı olmalı (aynı Sanity verisi okunur).

## Mimari

- **Next.js 16.3 App Router + React 19.2 + TypeScript 5.9**, **Tailwind CSS 4** (`app/globals.css`, `@tailwindcss/postcss`), **Framer Motion 13**, `lucide-react` ikonlar.
- **Tamamen statik**: `next.config.ts` → `output: "export"`, `trailingSlash: true`, `images.unoptimized`. Çalışan sitede sunucu yok; Sanity verisi **yalnızca build sırasında** okunur. İçerik değişikliği canlıya ancak yeniden build ile yansır.
- **İçerik katmanı**: bileşenler Sanity'yi doğrudan sorgulamaz; tek giriş noktası `lib/sanity/content.ts` (`server-only`). Sanity yapılandırılmamışsa veya hata verirse `data/*.ts` içindeki gerçek yedek içerik kullanılır. **Projelerin yedeği yoktur** — proje verisinin tek kaynağı Sanity'dir. Hizmetler Sanity'de yoksa `data/services.ts` kullanılır (şu an canlıda durum bu).
- `lib/sanity/`: `env.ts` (env okuma, `isSanityConfigured`), `client.ts` (useCdn, `perspective: "published"`), `queries.ts` (GROQ), `types.ts`, `image.ts` (`@sanity/image-url`).
- `lib/paths.ts`: `siteUrl` sabit (`https://omertekinmuhendislik.com`), `basePath` = `NEXT_PUBLIC_BASE_PATH`. `getAssetPath()` yalnızca düz `<img>`/metadata için; `ImageWithFallback` basePath'i kendi ekler — iki kez ekleme (geçmişte 404 hatası buydu).
- Tema: açık/koyu mod (`components/theme/ThemeScript.tsx`, `ThemeToggle.tsx`).

### Sayfalar (`app/`)

| Rota | Dosya |
|---|---|
| `/` | `app/page.tsx` — Hero, AboutPreview, Stats (koşullu), ServicesPreview, FeaturedProjects, QualityStatement, CTA, ContactPreview |
| `/hakkimizda/` | `app/hakkimizda/page.tsx` |
| `/hizmetler/` | `app/hizmetler/page.tsx` |
| `/projeler/` | `app/projeler/page.tsx` + `components/projects/ProjectsExplorer.tsx` (durum filtresi: Tümü / Tamamlanan / Devam Eden) |
| `/projeler/[slug]/` | `generateStaticParams` Sanity slug'larından; proje yoksa `_placeholder` → 404 |
| `/galeri/` | "Bizden Kareler" — `app/galeri/page.tsx` + `components/gallery/GalleryExplorer.tsx` (dinamik kategori filtresi). Görünür fotoğraf yoksa boş durum + `noindex` |
| `/iletisim/` | Formspree formu (`components/contact/ContactForm.tsx`, KVKK onayı) + Google Maps iframe (API anahtarsız) |
| `/admin/` | Sanity Studio (`app/admin/page.tsx` → `components/admin/StudioClient.tsx`), noindex. Tek kabuk sayfa; alt adresler (bkz. "Admin yönlendirme") |
| `robots.txt`, `sitemap.xml` | `app/robots.ts`, `app/sitemap.ts` (force-static) |

Ortak: `Navbar`, `MobileMenu`, `Footer` (admin'de gizlenir), `WhatsAppButton`, `StructuredData` (JSON-LD), `Lightbox` + `ProjectGallery`.

### Bizden Kareler (kurumsal fotoğraf galerisi)

Proje galerilerinden **tamamen bağımsız**. Proje `Lightbox.tsx` / `ProjectGallery.tsx` bilerek değiştirilmedi.

- Veri: `getGallery()` (`lib/sanity/content.ts`, React `cache` ile build başına tek sorgu) → `galleryQuery` → `normalizeGallery()` (`lib/gallery/normalize.ts`). Gizli (`visible == false`), taslak (`drafts.`), görselsiz kayıtlar hem GROQ'ta hem normalize'da elenir. `featured` = öne çıkarılmış + görünür, panel sırasıyla ilk `HOME_GALLERY_LIMIT` (6). Kategoriler yalnızca görünür fotoğrafı olanlar.
- Görünürlük tutarlılığı: görünür fotoğraf yoksa ana sayfa bölümü, menü bağlantısı (`buildNavLinks(nav, { showGallery })` — Navbar + Footer site haritası), sitemap girdisi birlikte gizlenir; `/galeri` yine üretilir (boş durum, noindex). Menü etiketi `siteSettings.navGalleryLabel`.
- UI: `components/sections/GalleryPreview.tsx` (ana sayfa, FeaturedProjects'ten hemen sonra, 2/3/3 sütun) · `components/gallery/GalleryGrid.tsx` (masonry + kendi lightbox'ı) · `GalleryLightbox.tsx` (portal; zoom/pan/pinch/swipe, klavye, odak tuzağı, odak iadesi, scroll kilidi, reduced-motion) · `GalleryExplorer.tsx` (galeri sayfası, 2/3/4 sütun).
- Masonry: JS ölçümü yok. `lib/gallery/masonry.ts` konumları build'de hesaplar (sütun başına 50 birim, 3 birim boşluk, en kısa sütun), `app/globals.css` `.masonry` kuralları `cqw` ile satır yüksekliğini bir birime eşitler. **50/3 sabitleri ve 768/1280 kırılımları iki dosyada aynı olmalı.** DOM sırası = panel sırası = Tab sırası = lightbox sırası.
- Görseller: statik export'ta `next/image` srcset üretmez → düz `<img>` + Sanity CDN parametreleri (`lib/gallery/image.ts`: `?w=&q=&auto=format&fit=max`, orijinali aşmayan srcset, sütun sayısından `sizes`). Lightbox'ta zoom arttıkça `sizes` büyür → daha yüksek çözünürlük yalnızca gerektiğinde.
- Sanity: `galleryPhoto` (image zorunlu, alt, title, description, `category` → `galleryCategory` güçlü referans, `featured`, `visible`, `orderRank`) ve `galleryCategory` (title, slug, `orderRank`). Güçlü referans = kullanılan kategori silinemez (fotoğraf asla silinmez); kopuk referans arayüzde kategorisiz sayılır. Studio menüsü: Bizden Kareler → Fotoğraflar (orderable) / Toplu Fotoğraf Yükle (`sanity/components/BulkUploadPane.tsx`, `S.component`) / Kategoriler (orderable).
- Toplu yükleme (kullanıcının Studio oturumuyla): 1) görseller tek tek `client.observable.assets.upload` (aynı anda 3, ilerleme), 2) kuyruk boşalınca belgeler **tek transaction** (`createIfNotExists`, 50'lik parçalar). Belge kimliği kuyruğa alınırken üretilir (`galleryPhoto-<uuid>`, noktasız → herkese açık okunur) → tekrar denemede çoğalma yok; transaction atomik → yarım grup oluşmaz. Sıra: `lexorank`, oturum içi ayrılan son değerden devam. Saf mantık `lib/gallery/bulk-upload.ts`. API düzeyi development'ta doğrulandı (entegrasyon testi); Studio arayüzü üzerinden toplu yükleme ayrıca elle doğrulanmalı.
- Yerel test verisi: `GALLERY_FIXTURE=empty|one|few|six|overflow|many|mixed` (`lib/gallery/fixtures.ts`, data-URI SVG + mevcut public görseller). `GITHUB_ACTIONS`/`CI` varken **her zaman yok sayılır**. Build sonrası sızıntı kontrolü: `grep -rlE "fixture-|TEST</text>" out/` boş olmalı.

### Sanity CMS

- Proje ID `uh9xqnlp` (gizli değil), dataset `production` (public okuma). Studio yapılandırması `sanity.config.ts`, CLI `sanity.cli.ts`.
- Şemalar `sanity/schemaTypes/`: belgeler `siteSettings`, `homePage`, `aboutPage` (singleton — silinemez/çoğaltılamaz), `project`, `service` (sürükle-bırak sıralama: `@sanity/orderable-document-list`, `orderRank`; `active` = "Yayında"). Objeler: `seo`, `statItem`, `valueItem`, `socialLink`, `galleryImage`.
- Panel menüsü `sanity/structure/index.ts`. "Unpublish" eylemi tüm belgelerde gizli. Medya kütüphanesi: `sanity-plugin-media`.
- Studio basePath'i çalışma zamanında `window.location`'dan hesaplanır (GitHub Pages alt yolu sorunu için).
- Giriş/yetki tamamen Sanity hesabıyla; kodda parola mantığı yok. Müşteri kılavuzu: `ADMIN_GUIDE.md`.

## Ortam değişkenleri (`.env.example`)

| Değişken | Gizli? | Not |
|---|---|---|
| `NEXT_PUBLIC_SANITY_PROJECT_ID` | Hayır | Boşsa site yedek içerikle derlenir, proje sayfası olmaz, /admin "yapılandırılmadı" der |
| `NEXT_PUBLIC_SANITY_DATASET` | Hayır | `production` |
| `NEXT_PUBLIC_SANITY_API_VERSION` | Hayır | `2025-01-01` |
| `NEXT_PUBLIC_BASE_PATH` | Hayır | Özel domain kökünden yayın → boş |
| `NEXT_PUBLIC_FORMSPREE_ENDPOINT` | Yarı (tarayıcıya gömülür) | CI'da GitHub secret; yerelde boş bırak |
| `SANITY_API_READ_TOKEN` | Evet | Yalnızca dataset private olursa |
| `SANITY_API_WRITE_TOKEN` | Evet | Yalnızca seed script'i — yerelde tanımlama |
| `GALLERY_FIXTURE` | Hayır | Yalnızca yerel; galeri test senaryosu. CI'da yok sayılır |

`.env*` gitignore'da (`.env.example` hariç).

## Webhook davranışı (doğrulandı)

- Tek webhook: "GitHub yeniden derleme", **dataset: production** → `development`'a yazmak deploy tetiklemez. `sanity hooks list` ile görülür (header'larda GitHub PAT var — yazdırma).
- Sanity "document" türü webhook: transaction'daki **her belge için ayrı istek** (development'ta 40 belgelik transaction → dinleyicide 40 olay, 1 transactionId). "transaction" türü: transaction başına tek istek AMA filtre/projection desteklemez, manage UI'dan oluşturulamaz → önerilmez.
- **Filtresiz mevcut webhook her görsel yüklemesinde de tetikleniyor** (2026-12-01 production logu: teslim saatleri `sanity.imageAsset` `_updatedAt` ile saniyesi saniyesine aynı). Muhtemelen document türü, filtresiz (CLI tür göstermiyor; `sanity hooks logs` ile teslimler görülür — header'larda PAT var, çıktıyı filtrele).
- **Güncel durum (2026-12-01, kullanıcı manage UI'da yaptı, salt okunur doğrulandı):** tür `document`, dataset `production`, on create/update/delete, drafts/versions hariç, filtre `_type in ["project","service","siteSettings","homePage","aboutPage","galleryPhoto","galleryCategory"]`, projection `{"event_type": "sanity-content-updated"}` (workflow `repository_dispatch.types` ile eşleşir), header'lar `Accept` + `Authorization: Bearer <fine-grained PAT>` (PAT yenilendi, eskisi iptal). Görsel (asset) yüklemeleri artık deploy tetiklemez. **Yeni bir belge türü eklenirse bu filtreye de eklenmeli**, yoksa o türdeki değişiklikler canlıya yansımaz.
- Salt okunur inceleme: `npx sanity exec tests/integration/inspect-webhooks.mjs --with-user-token` (header DEĞERLERİNİ yazdırmaz).
- GitHub `pages` concurrency (`cancel-in-progress: false`): en fazla 1 çalışan + 1 bekleyen run; yeni bekleyen, eskisini iptal eder. Yani N istek ≤ 2 deploy üretir ama N workflow run kaydı (çoğu iptal) oluşur.
- Webhook/workflow ayarlarını kullanıcı onayı olmadan değiştirme. Önerilen çözüm Phase 3 raporunda: webhook'u "transaction" türüne çevirmek (+ isteğe bağlı workflow'da sadece `repository_dispatch` için debounce işi).

## Deploy ve domain

- `.github/workflows/deploy.yml`: tetikleyiciler `push` (main), `workflow_dispatch`, `repository_dispatch: sanity-content-updated` (Sanity webhook'u GitHub PAT ile çağırır — README §8). Phase 4 (henüz push edilmedi): **Node 22**, `npm ci` → lint → `next typegen` + `tsc --noEmit` → `npm test` → build (`NEXT_PUBLIC_SANITY_DATASET: production` sabit, `GALLERY_FIXTURE: ""`) → `out/`'ta test/development verisi grep kontrolü → `actions/deploy-pages`. Herhangi bir adım başarısızsa deploy işi (`needs: build`) çalışmaz. Workflow yalnızca main push'ta çalışır (PR'da CI yok).
- Secrets: `NEXT_PUBLIC_FORMSPREE_ENDPOINT`, `NEXT_PUBLIC_SANITY_PROJECT_ID`, `SANITY_API_READ_TOKEN`. (`vars.NEXT_PUBLIC_SANITY_DATASET` artık kullanılmıyor; dataset workflow'da `production` olarak sabit.)
- Domain: Cloudflare DNS (NS `jillian/kai.ns.cloudflare.com`), apex → GitHub Pages A kayıtları, `www` → `oxyloop.github.io` CNAME; `www` ve eski `oxyloop.github.io/omer-tekin-insaat/` 301 ile apex'e yönlenir. Custom domain repo'daki dosyayla değil GitHub Pages ayarlarıyla tanımlı (`public/CNAME` yok — Actions deploy'da gerekmez).

## Yerel build önbelleği tuzağı

- Next, build sırasında yapılan Sanity fetch'lerini `.next/cache/fetch-cache` içinde saklar ve sonraki yerel build'lerde YENİDEN KULLANABİLİR → yerel `out/` eski içerik gösterebilir (2026-12-01: Demirtaş galerisi yerelde 1, canlıda 11 görsel). Canlıyla karşılaştırmadan önce `rm -rf .next out`. CI etkilenmez (yalnızca `cache: npm`, `.next` önbelleğe alınmaz).
- Canlı karşılaştırması yalnızca metinle yapılmaz: Sanity görsel ID'leri ve `aria-label`'lar da karşılaştırılmalı.

## Canlıya geçiş / rollback

- Rollback noktası: Bizden Kareler öncesi `main` = `c588b2f56757bc304dc2e4c4ea0ec62486a41138` ("Footer'a geliştirici kredisi ekle").
- Geri alma: `main` üzerinde merge commit'i `git revert -m 1 <merge-sha>` + push (otomatik redeploy). Sanity'deki yeni türler veri kaybı olmadan kalır; eski Studio bunları görmezden gelir.
- Production içerik müşteri tarafından aktif düzenleniyor; içerik Sanity'de yaşadığı için kod deploy'u müşteri değişikliklerini silmez.

## Depo hijyeni

- `.gitignore`: `.env*` (örnek hariç), `out/`, `.next/`, `/docs/phase3-screenshots/` (yerelde kalır, commit edilmez), `/test-results/`, `*.log`, `.claude/settings.local.json`.
- Commit'e girmemesi gerekenler: `.env.local`, ekran görüntüleri, `out/`. `AGENTS.md` (`next dev` üretir) ve `CLAUDE.md` korunur.

## Bilinen notlar / teknik borç

- Bağımlılıklar (Phase 4): `next`/`eslint-config-next` 16.4.6 (sabit), `npm audit fix` (force YOK) ile lock içinde `sanity` 6.25.0, `next-sanity` 13.5.1, `sanity-plugin-media` 6.6.6, `@sanity/ui` 4.4.14, `cross-spawn` 7.1.2 vb. `npm audit`: 37 → 18 (critical 0, high 2, moderate 16) — kalanların hepsi Sanity CLI zinciri (`@sanity/cli`, oclif, `js-yaml`, `smol-toml`, `minimatch` …); npm'in önerdiği "düzeltme" `sanity@5` (geri sürüm) → uygulanmaz. Statik siteye gönderilmez; yalnızca yerel/CI CLI araçlarını etkiler.
- `data/company.ts` `founded` alanı boş (TODO).
- `lexorank` ve `@sanity/ui` toplu yükleme paneli için doğrudan bağımlılık olarak eklendi (zaten kurulu sürümler; yeni indirme yok). `@sanity/icons` v5 adlandırılmış ikon export etmiyor — Studio ikonları için `lucide-react` kullanılıyor.
- **Admin yönlendirme (Phase 4):** Studio `app/admin/page.tsx` tek sayfası (eskiden `[[...tool]]` catch-all). Alt adreslere doğrudan erişim/yenileme:
  - GitHub Pages: sunucu `404.html` döner (HTTP 404) → `app/not-found.tsx` adres `/admin` ile başlıyorsa Studio'yu render eder. 404.html'deki statik site menüsü/footer/WhatsApp React tarafından sahiplenilmediği için `components/admin/AdminPathScript.tsx` (head'de, boyamadan önce) `<html data-admin-path>` ekler; `globals.css` `[data-site-chrome]` işaretli öğeleri gizler (Navbar header, Footer, WhatsAppButton'da `data-site-chrome`).
  - `next dev`: `next.config.ts` içinde YALNIZCA development'ta `beforeFiles` rewrite `/admin/:path+ → /admin/`. Production build'de rewrite tanımlanmaz (export uyarısı yok).
  - Yerel GitHub Pages benzetimi: `out/` klasörünü 404.html fallback'li bir statik sunucuyla `localhost:3333`'te sun (CORS listesinde var).
- Dev ortamında development dataset'inde proje yok → `/projeler/demirtas-projesi/` dev'de 500 verir (beklenen; production build'de sayfa üretilir).
- Studio sistem diyalogları (silme onayı, "Delete anyway", hata bildirimleri) Sanity'nin İngilizce metinleri; Türkçe dil paketi eklenmedi.
- Studio arayüzü testleri: tarayıcıda toplu yükleme `DataTransfer` + `drop` olayıyla, ağ hataları XHR/fetch yamasıyla simüle edildi; sonuçlar `tests/integration/verify-ui-uploads.mjs` ile doğrulanır (salt okunur, development).
- Navbar 6 bağlantıyla 1024–1279px aralığında dar: bağlantı yatay boşluğu orada `px-3` (xl'de `px-4`). Yeni menü öğesi eklenirse 1024px'te tekrar kontrol et.
- Windows→macOS: CRLF yok, büyük/küçük harf çakışması yok, platforma özgü script yok.
