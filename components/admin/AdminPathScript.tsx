import { basePath } from "@/lib/paths";

/**
 * GitHub Pages'te /admin/structure/... gibi Studio alt adreslerine doğrudan
 * erişildiğinde (veya sayfa yenilendiğinde) sunucu 404.html döner ve Studio'yu
 * app/not-found.tsx açar. Bu durumda 404.html'deki statik site menüsü, footer
 * ve WhatsApp butonu React tarafından sahiplenilmez ve Studio'nun üzerinde
 * kalır. Bu script, sayfa boyanmadan ÖNCE adresi kontrol eder ve <html>'e
 * data-admin-path özniteliği ekler; app/globals.css'teki kural da
 * [data-site-chrome] işaretli öğeleri gizler. Normal /admin sayfasında bu
 * öğeler zaten hiç render edilmez; bu yalnızca 404 yolu için bir güvencedir.
 */
const ADMIN_PATH_SCRIPT = `
(function () {
  try {
    var path = window.location.pathname.slice(${JSON.stringify(basePath)}.length) || "/";
    if (path === "/admin" || path.indexOf("/admin/") === 0) {
      document.documentElement.setAttribute("data-admin-path", "");
    }
  } catch (e) {}
})();
`;

export default function AdminPathScript() {
  return <script dangerouslySetInnerHTML={{ __html: ADMIN_PATH_SCRIPT }} />;
}
