import type { NavLabels } from "@/lib/sanity/content";

export interface NavLink {
  href: string;
  label: string;
}

/**
 * Menü bağlantılarının hedef adresleri (route yapısı) TASARIM/mimari
 * kararıdır ve sabittir. Yalnızca görünen ETİKET metinleri, Site Ayarları
 * üzerinden yönetilebilir içeriktir (bkz. lib/sanity/content.ts NavLabels).
 */
export interface NavOptions {
  /**
   * "Bizden Kareler" bağlantısı yalnızca galeride en az bir görünür fotoğraf
   * varken gösterilir (sitemap ile tutarlı; bkz. app/sitemap.ts).
   */
  showGallery?: boolean;
}

export function buildNavLinks(nav: NavLabels, { showGallery = false }: NavOptions = {}): NavLink[] {
  return [
    { href: "/", label: nav.home },
    { href: "/hakkimizda", label: nav.about },
    { href: "/hizmetler", label: nav.services },
    { href: "/projeler", label: nav.projects },
    ...(showGallery ? [{ href: "/galeri", label: nav.gallery }] : []),
    { href: "/iletisim", label: nav.contact },
  ];
}
