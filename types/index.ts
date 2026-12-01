export type ProjectStatus = "completed" | "ongoing";

export interface ProjectImage {
  src: string;
  alt: string;
  /** CSS object-position value (ör. "60% 40%") — ana obje kadraj dışına taşarsa kullanılır. */
  objectPosition?: string;
}

export interface PageSeo {
  title?: string;
  description?: string;
  ogImage?: string;
}

export interface Project {
  id: string;
  slug: string;
  name: string;
  location: string;
  year: string;
  category: string;
  status: ProjectStatus;
  description: string;
  summary: string;
  coverImage: string;
  /** Kapak görseli için CSS object-position değeri (ör. "center 40%"). */
  coverImageObjectPosition?: string;
  images: ProjectImage[];
  area?: string;
  client?: string;
  /** Projenin ayrı tanıtım sitesi (panelden girilir). Varsa detay sayfasında düğme gösterilir. */
  projectSite?: { url: string; label: string };
  featured?: boolean;
  seo?: PageSeo;
}

export interface Service {
  id: string;
  slug: string;
  number: string;
  title: string;
  shortDescription: string;
  longDescription: string;
}

export interface Stat {
  id: string;
  value: string;
  label: string;
  isPlaceholder: boolean;
}

export interface CompanyValue {
  title: string;
  description: string;
}

export interface ContactInfo {
  phone: string;
  phoneDisplay: string;
  whatsapp: string;
  email: string;
  instagram: string;
  instagramHandle: string;
  address: string;
  workingHours: {
    days: string;
    hours: string;
  };
  /** Adres bazlı arama sorgusu (koordinat uydurmamak için adres metni kullanılır). */
  mapsQuery: string;
  mapsEmbedUrl: string;
  mapsDirectionsUrl: string;
}

// ---------------------------------------------------------------------------
// "Bizden Kareler" — kurumsal fotoğraf galerisi (proje galerilerinden bağımsız)
// ---------------------------------------------------------------------------

export interface GalleryCategory {
  id: string;
  title: string;
  slug: string;
}

export interface GalleryPhoto {
  id: string;
  /** Orijinal görsel adresi (Sanity CDN) — boyutlandırma parametreleri eklenmeden. */
  src: string;
  /** Orijinal piksel genişliği — en-boy oranı ve srcset sınırı için kullanılır. */
  width: number;
  height: number;
  alt: string;
  title?: string;
  description?: string;
  categoryId?: string;
  featured: boolean;
  /** Görsel yüklenene kadar gösterilecek baskın renk (layout shift ve boş alan önleme). */
  placeholderColor?: string;
}

export interface GalleryContent {
  /** Görünür fotoğrafların tamamı, panel sıralamasına göre. */
  photos: GalleryPhoto[];
  /** Ana sayfa ön izlemesi: öne çıkarılmış + görünür, en fazla 6. */
  featured: GalleryPhoto[];
  /** Yalnızca en az bir görünür fotoğrafı olan kategoriler, panel sıralamasına göre. */
  categories: GalleryCategory[];
}
