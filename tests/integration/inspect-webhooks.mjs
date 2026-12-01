/**
 * Proje webhook ayarlarını SALT OKUNUR inceler (Management API, GET).
 * Gizli değerler (header değerleri, secret) ASLA yazdırılmaz; yalnızca
 * header ADLARI ve "secret tanımlı mı" bilgisi gösterilir.
 * Çalıştırma: npx sanity exec tests/integration/inspect-webhooks.mjs --with-user-token
 */
import { getCliClient } from "sanity/cli";

const client = getCliClient({ apiVersion: "2025-02-19", useProjectHostname: false, useCdn: false });
const { projectId } = client.config();
const hooks = await client.request({ url: `/hooks/projects/${projectId}`, method: "GET" });

for (const hook of Array.isArray(hooks) ? hooks : [hooks]) {
  const headerNames = Object.keys(hook.headers ?? {});
  const auth = Object.entries(hook.headers ?? {}).find(([name]) => name.toLowerCase() === "authorization")?.[1];
  console.log(JSON.stringify({
    name: hook.name,
    type: hook.type,
    dataset: hook.dataset,
    httpMethod: hook.httpMethod,
    apiVersion: hook.apiVersion,
    on: hook.rule?.on ?? hook.on,
    filter: hook.rule?.filter ?? hook.filter ?? null,
    projection: hook.rule?.projection ?? hook.projection ?? null,
    includeDrafts: hook.includeDrafts,
    includeAllVersions: hook.includeAllVersions,
    isDisabled: hook.isDisabled,
    isDisabledByUser: hook.isDisabledByUser,
    headerNames,
    authorizationScheme: typeof auth === "string" ? auth.split(" ")[0] : null,
    authorizationLooksLikeFineGrainedPat: typeof auth === "string" ? /^Bearer github_pat_/.test(auth) : null,
    secretSet: Boolean(hook.secret),
    urlHost: hook.url ? new URL(hook.url).host + new URL(hook.url).pathname : null,
  }, null, 2));
}
