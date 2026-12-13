// Name matcher for the sanctions index. The SAME logic is copied into the Cloudflare Worker (keep in step).
const BUCKETS = 256;
function normalise(s) {
  return String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9Ѐ-ӿ؀-ۿ一-鿿]+/g, " ").trim();
}
function fnv(token) { let h = 0x811c9dc5; for (let i = 0; i < token.length; i++) { h ^= token.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h % BUCKETS; }
const LEGAL = new Set(["plc", "ltd", "limited", "llc", "inc", "incorporated", "corp", "corporation", "co", "company", "sa", "sarl", "gmbh", "ag", "bv", "nv", "spa", "srl", "the", "and", "of", "de", "la", "le", "llp", "lp", "pty", "oy", "ab", "as", "kg", "ooo", "jsc"]);
const coreTokens = (norm) => norm.split(" ").filter((t) => t && !LEGAL.has(t));

// getBucket(i) -> array of rows [norm, source, ref, type, display, programme] (async). meta = {frequent:[...]}
export async function screenName(name, meta, getBucket) {
  const q = normalise(name);
  const qCore = coreTokens(q);
  if (qCore.length === 0) return { name, matches: [], note: "no usable name" };
  const freq = new Set(meta.frequent || []);
  let pick = qCore.filter((t) => t.length >= 3 && !freq.has(t));
  if (!pick.length) pick = qCore.filter((t) => t.length >= 2);
  pick = [...new Set(pick)].slice(0, 6);
  const bks = [...new Set(pick.map(fnv))];
  const qset = new Set(qCore), found = new Map();
  for (const b of bks) {
    for (const row of (await getBucket(b)) || []) {
      const aCore = coreTokens(row[0]);
      if (!aCore.length) continue;
      const aset = new Set(aCore);
      const aInQ = aCore.every((t) => qset.has(t));       // listed name fully inside the query
      const qInA = qCore.every((t) => aset.has(t));       // query fully inside the listed name
      if (!aInQ && !qInA) continue;
      const exact = aInQ && qInA;
      if (!exact && Math.min(aCore.length, qCore.length) < 2) continue; // single-word partials are noise
      const key = row[1] + ":" + row[2];
      const kind = exact ? "exact" : aInQ ? "listed-name-inside-query" : "query-inside-listed-name";
      const prev = found.get(key);
      if (!prev || (kind === "exact" && prev.kind !== "exact")) found.set(key, { source: row[1], ref: row[2], type: row[3], listed_as: row[4], programme: row[5], matched_name: row[0], kind });
    }
  }
  const matches = [...found.values()].sort((x, y) => (x.kind === "exact" ? 0 : 1) - (y.kind === "exact" ? 0 : 1)).slice(0, 8);
  return { name, matches };
}
