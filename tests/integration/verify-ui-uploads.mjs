/**
 * Studio "Toplu Fotoğraf Yükle" paneliyle (arayüzden) yüklenen "ui*" dosyalarının
 * development dataset'indeki tutarlılığını doğrular: çoğalma, sıra, kategori, kimlik biçimi.
 * Çalıştırma: npx sanity exec tests/integration/verify-ui-uploads.mjs --with-user-token
 * Salt okunur; YALNIZCA development dataset.
 */
import { getCliClient } from "sanity/cli";
const client = getCliClient({ apiVersion: "2025-01-01", dataset: "development", useCdn: false, perspective: "raw" });
if (client.config().dataset !== "development") throw new Error("yalnızca development");
const docs = await client.fetch(`*[_type == "galleryPhoto" && image.asset->originalFilename match "ui*"] | order(orderRank asc){ _id, orderRank, "file": image.asset->originalFilename, "asset": image.asset._ref, "cat": category->title, visible, featured }`);
const byAsset = new Map(); docs.forEach(d => byAsset.set(d.asset, (byAsset.get(d.asset) || 0) + 1));
const dupAssets = [...byAsset.values()].filter(n => n > 1).length;
const files = docs.map(d => d.file); const dupFiles = files.length - new Set(files).size;
const groups = { ui1: 0, ui6: 0, ui20: 0, ui40: 0 }; files.forEach(f => { const g = f.split("-")[0]; groups[g] = (groups[g] || 0) + 1; });
const num = (f) => { const [g, n] = f.replace(".jpg", "").split("-"); return ({ ui1: 0, ui6: 1000, ui20: 2000, ui40: 3000 })[g] + Number(n); };
const seq = docs.map(d => num(d.file)); const ordered = seq.every((v, i) => i === 0 || v > seq[i - 1]);
const ranksUnique = new Set(docs.map(d => d.orderRank)).size === docs.length;
const cats = [...new Set(docs.map(d => d.cat))];
const ids = docs.map(d => d._id); const badIds = ids.filter(id => !/^galleryPhoto-[0-9a-f-]{36}$/.test(id));
const drafts = await client.fetch(`count(*[_id in path("drafts.**") && _type == "galleryPhoto" && image.asset->originalFilename match "ui*"])`);
console.log(JSON.stringify({ total: docs.length, groups, dupAssets, dupFiles, orderedByUpload: ordered, ranksUnique, categories: cats, allVisible: docs.every(d => d.visible === true), anyFeatured: docs.some(d => d.featured), badIds: badIds.length, drafts }, null, 1));
