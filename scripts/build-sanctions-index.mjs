// Builds a compact name index from the four official sanctions lists (OFAC, UN, UK FCDO, EU).
// Usage: node scripts/build-sanctions-index.mjs <folder-with-downloaded-files> <output-folder>
// Expected input files: ofac_sdn.csv, ofac_alt.csv, un.xml, uk.xml, eu.xml
// Output: <output>/b0.json .. b255.json (buckets) + meta.json
// Buckets are small so the Cloudflare Worker (free plan, 10 ms CPU) reads only the few it needs.
import fs from "fs";
import path from "path";

const [inDir, outDir] = process.argv.slice(2);
if (!inDir || !outDir) { console.error("usage: node build-sanctions-index.mjs <inDir> <outDir>"); process.exit(1); }
fs.mkdirSync(outDir, { recursive: true });

// ---- shared with the Worker (keep identical) -------------------------------------------
export const BUCKETS = 256;
export function normalise(s) {
  return String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9Ѐ-ӿ؀-ۿ一-鿿]+/g, " ").trim();
}
export function fnv(token) { let h = 0x811c9dc5; for (let i = 0; i < token.length; i++) { h ^= token.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h % BUCKETS; }
// ----------------------------------------------------------------------------------------

const xmlDecode = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const tag = (block, name) => { const m = block.match(new RegExp("<" + name + ">([\\s\\S]*?)</" + name + ">")); return m ? xmlDecode(m[1].trim()) : ""; };
const tagAll = (block, name) => [...block.matchAll(new RegExp("<" + name + ">([\\s\\S]*?)</" + name + ">", "g"))].map((m) => xmlDecode(m[1].trim()));

const entries = []; // {s, r, t, n (display), a: [alias display...], p (programme/regime), d (date listed)}

// --- OFAC (CSV, no header) ---
function parseCsv(text) {
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
    else if (c !== "\r") cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
const clean = (v) => (v || "").trim().replace(/^-0-$/, "");
{
  const byId = new Map();
  for (const r of parseCsv(fs.readFileSync(path.join(inDir, "ofac_sdn.csv"), "utf8"))) {
    if (r.length < 4 || !clean(r[1])) continue;
    const type = clean(r[2]).toLowerCase();
    byId.set(r[0].trim(), { s: "OFAC", r: r[0].trim(), t: type === "individual" ? "P" : (type === "vessel" || type === "aircraft") ? "V" : "E", n: clean(r[1]), a: [], p: clean(r[3]), d: "" });
  }
  for (const r of parseCsv(fs.readFileSync(path.join(inDir, "ofac_alt.csv"), "utf8"))) {
    const e = byId.get((r[0] || "").trim()); if (e && clean(r[3])) e.a.push(clean(r[3]));
  }
  entries.push(...byId.values());
}

// --- UN (XML) ---
{
  const xml = fs.readFileSync(path.join(inDir, "un.xml"), "utf8");
  for (const [kind, t] of [["INDIVIDUAL", "P"], ["ENTITY", "E"]]) {
    for (const m of xml.matchAll(new RegExp("<" + kind + ">([\\s\\S]*?)</" + kind + ">", "g"))) {
      const b = m[1];
      const name = [tag(b, "FIRST_NAME"), tag(b, "SECOND_NAME"), tag(b, "THIRD_NAME"), tag(b, "FOURTH_NAME")].filter(Boolean).join(" ");
      if (!name) continue;
      const aliases = tagAll(b, "ALIAS_NAME").filter(Boolean);
      entries.push({ s: "UN", r: tag(b, "REFERENCE_NUMBER") || tag(b, "DATAID"), t, n: name, a: aliases, p: tag(b, "UN_LIST_TYPE"), d: tag(b, "LISTED_ON") });
    }
  }
}

// --- UK FCDO (XML) ---
{
  const xml = fs.readFileSync(path.join(inDir, "uk.xml"), "utf8");
  for (const m of xml.matchAll(/<Designation>([\s\S]*?)<\/Designation>/g)) {
    const b = m[1];
    const kind = tag(b, "IndividualEntityShip");
    const names = [...b.matchAll(/<Name>([\s\S]*?)<\/Name>/g)].map((nm) => {
      const parts = [1, 2, 3, 4, 5, 6].map((i) => tag(nm[1], "Name" + i)).filter(Boolean).join(" ");
      return { name: parts, type: tag(nm[1], "NameType").toLowerCase() };
    }).filter((x) => x.name);
    if (!names.length) continue;
    const primary = names.find((x) => x.type === "primary name") || names[0];
    entries.push({ s: "UK", r: tag(b, "UniqueID"), t: kind === "Individual" ? "P" : kind === "Ship" ? "V" : "E", n: primary.name, a: names.filter((x) => x !== primary).map((x) => x.name), p: tag(b, "RegimeName"), d: tag(b, "DateDesignated") });
  }
}

// --- EU (XML) ---
{
  const xml = fs.readFileSync(path.join(inDir, "eu.xml"), "utf8");
  for (const m of xml.matchAll(/<sanctionEntity\b([^>]*)>([\s\S]*?)<\/sanctionEntity>/g)) {
    const attrs = m[1], b = m[2];
    const ref = (attrs.match(/euReferenceNumber="([^"]*)"/) || [])[1] || (attrs.match(/logicalId="([^"]*)"/) || [])[1] || "";
    const sub = (b.match(/<subjectType code="(\w+)"/) || [])[1] || "";
    const names = [...b.matchAll(/<nameAlias\b([^>]*)\/?>/g)].map((a) => (a[1].match(/wholeName="([^"]*)"/) || [])[1]).filter(Boolean).map(xmlDecode);
    if (!names.length) continue;
    const prog = (b.match(/programme="([^"]*)"/) || [])[1] || "";
    entries.push({ s: "EU", r: ref, t: sub === "person" ? "P" : "E", n: names[0], a: [...new Set(names.slice(1))], p: prog, d: ((b.match(/publicationDate="([^"]*)"/) || [])[1]) || "" });
  }
}

// --- buckets: each normalised name (primary or alias) is stored in the bucket of each of its RARE tokens ---
// Very common tokens (limited, company, bin, al ...) are left out of the index; the Worker skips them
// when it picks candidates and then checks the full name, so nothing is lost for real matches.
// Row format: [normalisedName, source, reference, type, displayName, programme]
const FREQUENT_AFTER = 600;
const df = new Map();
const prepared = entries.map((e) => {
  const norms = [...new Set([e.n, ...e.a].map(normalise).filter(Boolean))];
  norms.forEach((nm) => new Set(nm.split(" ")).forEach((t) => df.set(t, (df.get(t) || 0) + 1)));
  return { e, norms };
});
const frequent = [...df.entries()].filter(([, c]) => c > FREQUENT_AFTER).map(([t]) => t).sort();
const frequentSet = new Set(frequent);
const buckets = Array.from({ length: BUCKETS }, () => []);
let aliasRows = 0;
for (const { e, norms } of prepared) {
  const disp = e.n.slice(0, 80), prog = (e.p || "").slice(0, 40);
  for (const nm of norms) {
    const seen = new Set();
    const allToks = nm.split(" ").filter((t) => t.length >= 2);
    const rareToks = allToks.filter((t) => t.length >= 3 && !frequentSet.has(t));
    for (const tok of (rareToks.length ? rareToks : allToks)) {
      const bk = fnv(tok);
      if (!seen.has(bk)) { seen.add(bk); buckets[bk].push([nm, e.s, e.r, e.t, disp, prog]); aliasRows++; }
    }
  }
}
let total = 0, max = 0;
buckets.forEach((arr, i) => { const s = JSON.stringify(arr); total += s.length; max = Math.max(max, s.length); fs.writeFileSync(path.join(outDir, "b" + i + ".json"), s); });
const counts = {}; entries.forEach((e) => (counts[e.s] = (counts[e.s] || 0) + 1));
fs.writeFileSync(path.join(outDir, "meta.json"), JSON.stringify({ built: new Date().toISOString(), counts, buckets: BUCKETS, frequent: frequent }));
console.log("entries", entries.length, JSON.stringify(counts), "total bytes", total, "largest bucket bytes", max);
