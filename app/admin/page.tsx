import type { Metadata } from "next";
import StudioClient from "@/components/admin/StudioClient";

export const metadata: Metadata = {
  title: "Yönetim Paneli",
  description: "Ömer Tekin Mühendislik ve İnşaat içerik yönetim paneli.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false },
  },
};

// Statik export ile uyumlu tek bir kabuk (shell) sayfa: out/admin/index.html.
// Sanity Studio kendi iç yönlendirmesini (belge düzenleme, listeler vb.)
// tamamen istemci tarafında, window.location üzerinden yönetir.
// Alt adreslere (/admin/structure/...) doğrudan erişim:
//  - GitHub Pages: sunucu 404.html döner → app/not-found.tsx Studio'yu açar.
//  - next dev: next.config.ts'teki yalnızca-geliştirme rewrite'ı bu sayfaya yönlendirir.
// (Önceden app/admin/[[...tool]]/page.tsx idi; catch-all rota static export'ta
// tek parametre setiyle sınırlı olduğu için dev'de alt adresler hata veriyordu.)

export default function AdminPage() {
  return <StudioClient />;
}
