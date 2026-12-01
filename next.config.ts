import type { NextConfig } from "next";

const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  output: "export",
  basePath: basePath,
  assetPrefix: basePath ? `${basePath}/` : undefined,
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
  // YALNIZCA `next dev`: /admin/... alt adreslerine doğrudan erişim/yenileme
  // için isteği /admin kabuğuna yönlendirir (adres çubuğu değişmez, Studio
  // kendi yönlendirmesini window.location'dan yapar). Statik export'ta
  // (production) rewrite desteklenmez ve gerekmez: GitHub Pages bu adresler
  // için 404.html döner, app/not-found.tsx de Studio'yu açar.
  ...(process.env.NODE_ENV === "development"
    ? {
        // beforeFiles: dosya sistemi rotalarından önce değerlendirilir.
        async rewrites() {
          return { beforeFiles: [{ source: "/admin/:path+", destination: "/admin/" }], afterFiles: [], fallback: [] };
        },
      }
    : {}),
};

export default nextConfig;
