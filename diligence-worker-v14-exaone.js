/*
 * diligence-worker-v14.js
 * Jericho Due Diligence Engine - Cloudflare Worker - VERSION v14
 * Previous deployed version: v13.  Pairs with Diligence-v31.html.
 *
 * Changes in v14, all driven by the first live run (South Africa, 23 Aug 2026):
 *  A. SOCIAL MEDIA IS EXCLUDED, NOT DOWN-WEIGHTED. v13 tagged LinkedIn and
 *     Facebook as Tier 4 "claim only", which still let them reach the model -
 *     and the model took the company's registration number from a LinkedIn
 *     profile, in preference to the number in the uploaded CIS. Social results
 *     are now dropped before the evidence block is assembled. The model never
 *     sees them. Press-release wires and B2B marketplaces remain Tier 4 rather
 *     than excluded; they are self-published but not social media.
 *  B. IDENTIFIERS FROM DOCUMENTS ALWAYS REACH THE REPORT. In v13 they were
 *     only surfaced when a registry lookup was possible, so for countries with
 *     no machine-readable registry (South Africa, most of the OHADA states)
 *     the number extracted from the counterparty's own paperwork was invisible
 *     to the model. It is now always stated, clearly labelled as a claim.
 *  C. not_checked. "not_found" may only describe a check that ran and returned
 *     nothing. A registry that could not be reached is not_checked.
 *  D. Internal machine markers (OUTCOME:, SHAPE CHECK:, HTTP STATUS:, Tier
 *     labels) must not be copied into report text. v13 leaked
 *     "[OUTCOME: not_machine_readable]" into a red flag shown to the reader.
 *
 * Changes in v13 (all agreed with Rafael before build):
 *  1. Country matching rewritten. v12 used substring containment, which mapped
 *     Ukraine -> "uk" (UK Companies House), Equatorial Guinea / Guinea-Bissau /
 *     Papua New Guinea -> "guinea", and Republic of the Congo -> the DRC note.
 *     v13 uses normalised exact alias matching with a strictly bounded
 *     multi-token fallback. Single-token aliases (uk, uae, drc, guinea, congo)
 *     are exact-match only and can never be reached by the fallback.
 *  2. Live official registry lookup by registration number, for jurisdictions
 *     with a verified free, fetchable, deterministic-URL registry.
 *     Verified by live fetch on 22 Aug 2026: UK Companies House, Belgium KBO.
 *     Everything else is capability C/D -> manual link + web-search fallback.
 *  3. EU VAT validation via the official European Commission VIES REST API
 *     (free, no key, no registration). Verified live 22 Aug 2026.
 *  4. Registry/VIES outcomes are computed HERE, deterministically, as an enum.
 *     The model is told exactly what wording each enum value permits. It is
 *     never allowed to turn "we could not read the registry" into "not found".
 *  5. Source tiering: the company's own website domain is now passed in and
 *     tiered as company-controlled; Tier 4 list expanded with press-release
 *     wires and B2B supplier marketplaces (self-published / pay-to-place).
 *  6. New request mode "documents": a separate, isolated AI pass that reviews
 *     uploaded document text against the finished report. The main report path
 *     is unchanged, so a failure in the document pass cannot damage a report.
 *  7. Cache prefix bumped to diligence-v14: and the cache key now includes the
 *     primary identifier; registry and VIES results are cached with the rest.
 *
 * Required Cloudflare settings (AI): EXAONE_API_KEY (secret) and/or an AI binding named "AI";
 *   MISTRAL_API_KEY is now optional (last resort).
 * Others: SERPER_API_KEY (optional),
 *   DILIGENCE_CACHE (optional KV binding).
 */

const WORKER_VERSION = "v14";
const CACHE_PREFIX = "diligence-v15:";
const FETCH_TIMEOUT_MS = 9000;

/* ------------------------------------------------------------------ */
/* Country resolution                                                  */
/* ------------------------------------------------------------------ */

function normCountry(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/*
 * capability:
 *   "A" = deterministic URL from an identifier, server-rendered, shape-checkable
 *   "C" = registry exists online but is not machine-readable for free
 *   "D" = no functional free online registry
 * Only capability "A" entries are fetched. C and D fall through to the
 * web-search fallback ladder, which is the agreed behaviour, not a failure.
 */
const COUNTRY_REGISTRY = [
  {
    id: "uk",
    aliases: ["united kingdom", "uk", "gb", "great britain", "england", "scotland", "wales", "northern ireland", "britain"],
    capability: "A",
    adapter: "uk_ch",
    link: "UK Companies House: https://find-and-update.company-information.service.gov.uk/"
  },
  {
    id: "belgium",
    aliases: ["belgium", "belgie", "belgique", "belgien", "kingdom of belgium"],
    capability: "A",
    adapter: "be_kbo",
    link: "Belgium KBO/BCE (Crossroads Bank for Enterprises public search): https://kbopub.economie.fgov.be"
  },
  {
    id: "united states",
    aliases: ["united states", "usa", "us", "u s a", "united states of america", "america"],
    capability: "C",
    link: "SEC EDGAR full-text search: https://www.sec.gov/edgar/search/ (covers SEC filers only - most private companies are registered at state level, e.g. Delaware Division of Corporations, and are not in EDGAR)"
  },
  {
    id: "south africa",
    aliases: ["south africa", "republic of south africa", "rsa"],
    capability: "C",
    link: "South Africa CIPC (via eServices/BizPortal): https://www.cipc.co.za - free public search requires a registered account, so no automated check was performed"
  },
  {
    id: "zimbabwe",
    aliases: ["zimbabwe"],
    capability: "D",
    link: "Zimbabwe Companies and Deeds Office - no reliable free online public search as of last check; registry office contact required for verification."
  },
  {
    id: "zambia",
    aliases: ["zambia"],
    capability: "C",
    link: "Zambia PACRA Business Search (free name/status search): https://search.pacra.org.zm/ - not verified as machine-readable, so no automated check was performed"
  },
  {
    id: "nigeria",
    aliases: ["nigeria"],
    capability: "C",
    link: "Nigeria CAC public search portal: https://www.cac.gov.ng (Public Search / name and RC-number lookup)"
  },
  {
    id: "uae",
    aliases: ["united arab emirates", "uae", "u a e", "emirates"],
    capability: "C",
    link: "UAE National Economic Register: https://ner.economy.ae/Search_By_BN.aspx | DIFC Public Register: https://www.difc.com/business/public-register | ADGM Public Register: https://www.adgm.com/public-registers"
  },
  {
    id: "drc",
    aliases: ["democratic republic of the congo", "democratic republic of congo", "dr congo", "drc", "congo kinshasa", "congo drc", "the democratic republic of the congo"],
    capability: "D",
    link: "DRC RCCM registry has NO functional online public search - it is paper-based, in-person only, at the Tribunaux de Commerce (Kinshasa/Lubumbashi). State this limitation explicitly rather than treating absence of online data as a clean result."
  },
  {
    id: "congo republic",
    aliases: ["congo", "republic of the congo", "republic of congo", "congo brazzaville", "the congo"],
    capability: "D",
    link: "Republic of the Congo (Brazzaville) - RCCM registry (OHADA system), no confirmed free online public search. NOTE: this is a different country from the Democratic Republic of the Congo; do not conflate the two."
  },
  {
    id: "mexico",
    aliases: ["mexico", "estados unidos mexicanos"],
    capability: "C",
    link: "Mexico SIGER (Sistema Integral de Gestion Registral): https://www.gob.mx/tramites/ficha/consulta-al-sistema-integral-de-gestion-registral-siger/SE1147 | SAT (tax status verification): https://www.sat.gob.mx | RUG (movable-asset lien registry): https://rug.economia.gob.mx"
  },
  {
    id: "netherlands",
    aliases: ["netherlands", "the netherlands", "holland", "nederland"],
    capability: "C",
    link: "Netherlands KVK (Chamber of Commerce) search: https://www.kvk.nl/zoeken/ - free search is interactive only; extracts are paid"
  },
  {
    id: "germany",
    aliases: ["germany", "deutschland", "federal republic of germany"],
    capability: "C",
    link: "Germany Handelsregister (commercial register): https://www.handelsregister.de - session-based search, not machine-readable for free"
  },
  {
    id: "kazakhstan",
    aliases: ["kazakhstan"],
    capability: "C",
    link: "Kazakhstan Bureau of National Statistics BIN lookup: https://stat.gov.kz | eGov.kz business registration services: https://egov.kz (company names/directors usually only in Kazakh/Russian, no standardized Latin transliteration - anchor on the BIN number, not the name)"
  },
  {
    id: "turkey",
    aliases: ["turkey", "turkiye", "republic of turkiye", "republic of turkey"],
    capability: "C",
    link: "Turkey MERSIS central registry (Ministry of Trade): https://mersis.gtb.gov.tr | Trade Registry Gazette full-text search: https://www.ticaretsicil.gov.tr"
  },
  {
    id: "india",
    aliases: ["india", "bharat", "republic of india"],
    capability: "C",
    link: "India MCA (Ministry of Corporate Affairs) company/LLP master data: https://www.mca.gov.in"
  },
  {
    id: "brazil",
    aliases: ["brazil", "brasil"],
    capability: "C",
    link: "Brazil Receita Federal CNPJ lookup (free, federal): https://www.gov.br/receitafederal - note: full historical/ownership documents are held separately at the state-level Junta Comercial for the relevant state, not the federal CNPJ system"
  },
  {
    id: "ghana",
    aliases: ["ghana"],
    capability: "C",
    link: "Ghana Registrar General's Department / Office of the Registrar of Companies: https://www.rgd.gov.gh - note: the direct online name-search sub-page has been unreliable/intermittently down"
  },
  {
    id: "botswana",
    aliases: ["botswana"],
    capability: "C",
    link: "Botswana CIPA (Companies and Intellectual Property Authority): https://www.cipa.co.bw"
  },
  {
    id: "namibia",
    aliases: ["namibia"],
    capability: "C",
    link: "Namibia BIPA (Business and Intellectual Property Authority): https://www.bipa.na - note: sources conflict on whether free public online company search is actually functional; treat as requiring direct confirmation with BIPA"
  },
  {
    id: "gabon",
    aliases: ["gabon"],
    capability: "D",
    link: "Gabon company registry (RCCM, OHADA system) has no confirmed free online public search - in-person/agent verification required, same caveat as DRC."
  },
  {
    id: "guinea",
    aliases: ["guinea", "republic of guinea", "guinea conakry"],
    capability: "D",
    link: "Guinea (Conakry) company registry (RCCM, OHADA system) has no confirmed free online public search - in-person/agent verification required."
  },
  {
    id: "equatorial guinea",
    aliases: ["equatorial guinea", "guinea ecuatorial"],
    capability: "D",
    link: "Equatorial Guinea company registry (OHADA RCCM system) has no confirmed free online public search. NOTE: a different country from Guinea and from Guinea-Bissau."
  },
  {
    id: "guinea bissau",
    aliases: ["guinea bissau", "guine bissau", "republic of guinea bissau"],
    capability: "D",
    link: "Guinea-Bissau company registry (OHADA RCCM system) has no confirmed free online public search. NOTE: a different country from Guinea and from Equatorial Guinea."
  },
  {
    id: "papua new guinea",
    aliases: ["papua new guinea", "png"],
    capability: "C",
    link: "Papua New Guinea Investment Promotion Authority (IPA) online registry: https://www.ipa.gov.pg - NOTE: a different country from Guinea; not verified as machine-readable, so no automated check was performed."
  },
  {
    id: "mozambique",
    aliases: ["mozambique", "mocambique"],
    capability: "D",
    link: "Mozambique company registry has no confirmed free online public search - in-person/agent verification required, same caveat as DRC."
  },
  {
    id: "australia",
    aliases: ["australia"],
    capability: "C",
    link: "Australia ASIC company/business name registers: https://connectonline.asic.gov.au (free name search; extracts are paid)"
  },
  {
    id: "chile",
    aliases: ["chile"],
    capability: "C",
    link: "Chile Registro de Empresas y Sociedades: https://www.registrodeempresasysociedades.cl | SII (tax status): https://www.sii.cl"
  },
  {
    id: "peru",
    aliases: ["peru"],
    capability: "C",
    link: "Peru SUNARP (National Superintendency of Public Registries): https://www.sunarp.gob.pe"
  },
  {
    id: "indonesia",
    aliases: ["indonesia"],
    capability: "C",
    link: "Indonesia AHU Online (Ministry of Law, company registry): https://ahu.go.id"
  },
  {
    id: "philippines",
    aliases: ["philippines", "the philippines"],
    capability: "C",
    link: "Philippines SEC company registry: https://www.sec.gov.ph | DTI Business Name Registration System (BNRS): https://bnrs.dti.gov.ph"
  }
];

const COUNTRY_EXACT = (function () {
  const m = new Map();
  for (const entry of COUNTRY_REGISTRY) {
    for (const a of entry.aliases) {
      const k = normCountry(a);
      if (k && !m.has(k)) m.set(k, entry);
    }
  }
  return m;
})();

function resolveCountry(input) {
  const key = normCountry(input);
  if (!key) return null;

  const exact = COUNTRY_EXACT.get(key);
  if (exact) return exact;

  // Bounded fallback: every token of a MULTI-token alias must be present as a
  // whole word. Single-token aliases are deliberately excluded here - that is
  // what stops "ukraine" reaching the alias "uk".
  const inputTokens = new Set(key.split(" "));
  const hits = [];
  for (const entry of COUNTRY_REGISTRY) {
    let best = 0;
    for (const a of entry.aliases) {
      const tokens = normCountry(a).split(" ").filter(Boolean);
      if (tokens.length < 2) continue;
      if (tokens.every(function (t) { return inputTokens.has(t); })) {
        if (tokens.length > best) best = tokens.length;
      }
    }
    if (best) hits.push({ entry: entry, specificity: best });
  }
  if (!hits.length) return null;

  // The most specific alias wins: "democratic republic of the congo" (5 words)
  // beats "republic of the congo" (4 words) for the input "Congo, Democratic
  // Republic of the". A tie means genuine ambiguity - refuse rather than guess.
  hits.sort(function (a, b) { return b.specificity - a.specificity; });
  if (hits.length > 1 && hits[0].specificity === hits[1].specificity) return null;
  return hits[0].entry;
}

/* ------------------------------------------------------------------ */
/* Identifier normalisation and validation                             */
/* ------------------------------------------------------------------ */

function beNormalise(raw) {
  let d = String(raw || "").replace(/\D/g, "");
  if (d.length === 9) d = "0" + d;
  return d;
}

function beChecksumOk(id) {
  if (!/^[01]\d{9}$/.test(id)) return false;
  const base = parseInt(id.slice(0, 8), 10);
  const check = parseInt(id.slice(8), 10);
  return (97 - (base % 97)) === check;
}

function ukNormalise(raw) {
  let s = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (/^\d{1,8}$/.test(s)) s = s.padStart(8, "0");
  return s;
}

function ukFormatOk(id) {
  return /^[A-Z]{2}\d{6}$/.test(id) || /^\d{8}$/.test(id);
}

/* ------------------------------------------------------------------ */
/* Name comparison (used to describe, never to conclude)               */
/* ------------------------------------------------------------------ */

const LEGAL_FORM_WORDS = new Set([
  "ltd", "limited", "plc", "llp", "llc", "inc", "incorporated", "corp", "corporation",
  "co", "company", "nv", "sa", "bv", "bvba", "srl", "sprl", "cv", "cvba", "vzw", "asbl",
  "gmbh", "ag", "kg", "ohg", "ug", "sarl", "sas", "sasu", "spa", "srls", "oy", "ab", "as",
  "pty", "pte", "sdn", "bhd", "pt", "sl", "slu", "cia", "holding", "holdings", "group",
  "international", "trading", "the", "and", "of"
]);

function nameTokens(name) {
  return normCountry(name)
    .split(" ")
    .filter(function (t) { return t && !LEGAL_FORM_WORDS.has(t); });
}

function nameOverlap(a, b) {
  const ta = nameTokens(a), tb = nameTokens(b);
  if (!ta.length || !tb.length) return null;
  const sb = new Set(tb);
  let shared = 0;
  for (const t of ta) if (sb.has(t)) shared++;
  const denom = Math.max(ta.length, tb.length);
  return { shared: shared, of: denom, ratio: Math.round((shared / denom) * 100) / 100 };
}

/* ------------------------------------------------------------------ */
/* HTML -> text                                                        */
/* ------------------------------------------------------------------ */

function htmlToText(html) {
  let t = String(html || "");
  t = t.replace(/<script[\s\S]*?<\/script>/gi, " ");
  t = t.replace(/<style[\s\S]*?<\/style>/gi, " ");
  t = t.replace(/<br\s*\/?>/gi, "\n");
  // Break BEFORE these tags as well as after them. Without the leading break, a
  // value followed by a <span> qualifier ("Intermelodi<span>Naam in het
  // Nederlands, sinds ...</span>") merges into one line and the parsed company
  // name comes out with the qualifier glued to it.
  t = t.replace(/<(p|div|dd|dt|li|tr|td|th|h1|h2|h3|h4|h5|h6|table|section|span)\b/gi, "\n<$1");
  t = t.replace(/<\/(p|div|dd|dt|li|tr|td|th|h1|h2|h3|h4|h5|h6|table|section|span)>/gi, "\n");
  t = t.replace(/<[^>]+>/g, " ");
  t = t.replace(/&nbsp;/gi, " ")
       .replace(/&amp;/gi, "&")
       .replace(/&quot;/gi, '"')
       .replace(/&#0?39;/gi, "'")
       .replace(/&apos;/gi, "'")
       .replace(/&lt;/gi, "<")
       .replace(/&gt;/gi, ">");
  t = t.replace(/[ \t\u00a0]+/g, " ");
  t = t.replace(/\n[ \t]*/g, "\n");
  t = t.replace(/\n{2,}/g, "\n");
  return t.trim();
}

function firstMatch(text, patterns) {
  for (const p of patterns) {
    const m = text.match(p);
    if (m && m[1]) {
      const v = m[1].replace(/\s+/g, " ").trim();
      if (v) return v;
    }
  }
  return null;
}

/*
 * Reads the value that follows a label, across up to maxLines lines, stopping
 * at the next label. Needed because addresses run over several lines and a
 * half-captured address would look like a mismatch when it is only truncation.
 */
function linesAfterLabel(text, labelRe, maxLines) {
  const m = text.match(labelRe);
  if (!m) return null;
  const rest = text.slice(m.index + m[0].length);
  const lines = rest.split("\n").map(function (s) { return s.trim(); }).filter(function (s) { return s.length; });
  const out = [];
  for (const l of lines) {
    if (/^(sinds|depuis|since|seit)\b/i.test(l)) continue;
    if (/:$/.test(l)) break;
    out.push(l);
    if (out.length >= maxLines) break;
  }
  return out.length ? out.join(", ") : null;
}

async function fetchWithTimeout(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, FETCH_TIMEOUT_MS);
  try {
    const opts = Object.assign({}, options || {}, { signal: controller.signal });
    return await fetch(url, opts);
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ */
/* Registry adapters                                                   */
/* ------------------------------------------------------------------ */

const ADAPTERS = {
  uk_ch: {
    label: "UK Companies House",
    idLabel: "company number",
    normalise: ukNormalise,
    validate: function (id) { return ukFormatOk(id) ? "format_ok" : "format_failed"; },
    buildUrl: function (id) {
      return "https://find-and-update.company-information.service.gov.uk/company/" + encodeURIComponent(id);
    },
    // The record page must show the company number we asked for. A search page,
    // an error page or a bot-block will not satisfy both conditions.
    shapeCheck: function (text, id) {
      return /company\s*number/i.test(text) && text.replace(/\s+/g, "").indexOf(id) !== -1;
    },
    parse: function (text, html, id) {
      let name = null;
      const h1 = html.match(/<h1[^>]*>([\s\S]{1,300}?)<\/h1>/i);
      if (h1) name = htmlToText(h1[1]).replace(/\s+/g, " ").trim() || null;
      if (!name) name = firstMatch(text, [/\n([A-Z0-9][^\n]{2,120})\nCompany number/i]);
      return {
        name: name,
        registrationNumber: id,
        status: firstMatch(text, [/Company status\s*\n?\s*([^\n]{1,60})/i]),
        companyType: firstMatch(text, [/Company type\s*\n?\s*([^\n]{1,80})/i]),
        incorporated: firstMatch(text, [/Incorporated on\s*\n?\s*([^\n]{1,40})/i]),
        address: linesAfterLabel(text, /Registered office address\s*/i, 3)
      };
    }
  },

  be_kbo: {
    label: "Belgium KBO/BCE Public Search",
    idLabel: "enterprise number",
    normalise: beNormalise,
    validate: function (id) { return beChecksumOk(id) ? "checksum_ok" : "checksum_failed"; },
    buildUrl: function (id) {
      return "https://kbopub.economie.fgov.be/kbopub/toonondernemingps.html?ondernemingsnummer=" +
        encodeURIComponent(id.replace(/^0/, "")) + "&lang=nl";
    },
    shapeCheck: function (text, id) {
      const dotted = id.slice(0, 4) + "." + id.slice(4, 7) + "." + id.slice(7);
      const flat = text.replace(/\s+/g, "");
      return /ondernemingsnummer|numero d entreprise|numero d'entreprise|enterprise number|unternehmensnummer/i.test(text) &&
        (flat.indexOf(dotted) !== -1 || flat.indexOf(id) !== -1);
    },
    parse: function (text, html, id) {
      return {
        name: firstMatch(text, [
          /(?:^|\n)\s*Naam:\s*\n?\s*([^\n]{1,140})/,
          /(?:^|\n)\s*Nom:\s*\n?\s*([^\n]{1,140})/,
          /(?:^|\n)\s*Name:\s*\n?\s*([^\n]{1,140})/
        ]),
        registrationNumber: id,
        status: firstMatch(text, [/(?:^|\n)\s*Status:\s*\n?\s*([^\n]{1,60})/i, /(?:^|\n)\s*Statut:\s*\n?\s*([^\n]{1,60})/i]),
        legalSituation: firstMatch(text, [/Rechtstoestand:\s*\n?\s*([^\n]{1,80})/i, /Situation juridique:\s*\n?\s*([^\n]{1,80})/i]),
        incorporated: firstMatch(text, [/Begindatum:\s*\n?\s*([^\n]{1,40})/i, /Date de debut:\s*\n?\s*([^\n]{1,40})/i, /Start date:\s*\n?\s*([^\n]{1,40})/i]),
        address: linesAfterLabel(text, /(?:Adres van de zetel|Adresse du siege|Address of the registered office):\s*/i, 3),
        legalForm: firstMatch(text, [/Rechtsvorm:\s*\n?\s*([^\n]{1,120})/i, /Forme legale:\s*\n?\s*([^\n]{1,120})/i]),
        databaseDate: firstMatch(text, [/Toestand databank op\s*([^\n]{1,40})/i])
      };
    }
  }
};

/*
 * Returns a fully-populated result object. outcome is one of:
 *   record_found | no_record | not_machine_readable | no_online_registry |
 *   not_attempted_no_identifier | identifier_unusable
 * Nothing else may ever be reported, and the model is not allowed to
 * paraphrase these into each other.
 */
async function runRegistryCheck(entry, identifier, companyName) {
  const base = {
    country: entry ? entry.id : null,
    registryLabel: entry ? (entry.link || "") : "",
    capability: entry ? entry.capability : "unknown",
    attempted: false,
    url: null,
    httpStatus: null,
    shapeCheck: "n/a",
    outcome: "no_online_registry",
    fetchedAt: null,
    identifierUsed: null,
    identifierValidation: null,
    fields: null,
    nameComparison: null,
    error: null
  };

  if (!entry) {
    // Distinct from no_online_registry: we simply have no entry for this
    // country. Saying "this country has no online registry" would be a claim we
    // have not checked - e.g. Ukraine has one, we just do not have it on file.
    base.outcome = "country_not_on_file";
    base.note = "This Worker has no registry entry on file for this country, so no automated check was attempted. " +
      "This is a gap in the tool, not a finding about the company or the country.";
    return base;
  }
  if (entry.capability !== "A" || !ADAPTERS[entry.adapter]) {
    base.outcome = entry.capability === "D" ? "no_online_registry" : "not_machine_readable";
    base.note = entry.capability === "D"
      ? "No functional free online registry for this jurisdiction."
      : "A registry exists online for this jurisdiction but is not freely machine-readable (account, payment, session, JavaScript or CAPTCHA). No automated check was attempted.";
    return base;
  }

  const adapter = ADAPTERS[entry.adapter];

  if (!identifier || !identifier.raw) {
    base.outcome = "not_attempted_no_identifier";
    base.note = "This registry can only be queried by " + adapter.idLabel +
      ", and no registration number was available from the uploaded documents.";
    return base;
  }

  const id = adapter.normalise(identifier.raw);
  const validation = adapter.validate(id);
  base.identifierUsed = id;
  base.identifierValidation = validation;

  if (validation !== "checksum_ok" && validation !== "format_ok") {
    base.outcome = "identifier_unusable";
    base.note = "The registration number taken from the uploaded document (" + identifier.raw +
      ") does not pass the format/checksum rule for a " + adapter.label + " " + adapter.idLabel +
      ". No lookup was attempted, because querying a malformed number could return a different company.";
    return base;
  }

  const url = adapter.buildUrl(id);
  base.url = url;
  base.attempted = true;
  base.fetchedAt = new Date().toISOString().slice(0, 10);

  let resp;
  try {
    resp = await fetchWithTimeout(url, {
      headers: {
        "User-Agent": "JerichoDueDiligence/1.0 (single targeted per-entity lookup)",
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "nl,en;q=0.8,fr;q=0.6"
      }
    });
  } catch (e) {
    base.outcome = "not_machine_readable";
    base.error = (e && e.message) ? e.message : "fetch failed";
    base.note = "The registry could not be reached from this server (" + base.error +
      "). This says nothing about the company - the check simply did not run.";
    return base;
  }

  base.httpStatus = resp.status;

  if (resp.status === 404) {
    base.outcome = "no_record";
    base.note = "The registry responded, and there is no record under " + adapter.idLabel + " " + id + ".";
    return base;
  }
  if (!resp.ok) {
    base.outcome = "not_machine_readable";
    base.note = "The registry returned HTTP " + resp.status + ". The check did not run; this is not evidence about the company.";
    return base;
  }

  let html = "";
  try {
    html = await resp.text();
  } catch (e) {
    base.outcome = "not_machine_readable";
    base.note = "The registry response could not be read.";
    return base;
  }

  const text = htmlToText(html);

  if (!adapter.shapeCheck(text, id)) {
    base.shapeCheck = "failed";
    // A 200 that is not a record page: search form, interstitial, bot block,
    // JS shell, or "not found" styled as a normal page. We must NOT call this
    // "no record" - that is the false-negative that would libel a real company.
    if (/geen\s+onderneming|not found|no results|geen resultaten|aucune entreprise/i.test(text)) {
      base.outcome = "no_record";
      base.note = "The registry responded with a no-result page for " + adapter.idLabel + " " + id + ".";
    } else {
      base.outcome = "not_machine_readable";
      base.note = "The registry returned a page that is not a recognisable entity record (it may be a search form, " +
        "a bot-protection challenge or a changed page layout). The check did not produce a result either way. " +
        "Open the URL manually.";
    }
    return base;
  }

  base.shapeCheck = "passed";
  base.outcome = "record_found";
  base.fields = adapter.parse(text, html, id);

  const missing = [];
  for (const k of Object.keys(base.fields)) {
    if (base.fields[k] === null || base.fields[k] === undefined) missing.push(k);
  }
  if (missing.length) {
    base.parseNote = "Record confirmed present, but these fields could not be read automatically: " +
      missing.join(", ") + ". Do not state values for them - open the URL.";
  }

  if (base.fields && base.fields.name && companyName) {
    base.nameComparison = nameOverlap(base.fields.name, companyName);
  }

  return base;
}

function registryEvidenceText(r, entry) {
  if (!r) return "Registry check did not run.";
  const lines = [];
  lines.push("OUTCOME: " + r.outcome);
  if (r.url) lines.push("URL FETCHED: " + r.url + (r.fetchedAt ? " (fetched " + r.fetchedAt + ")" : ""));
  if (r.httpStatus) lines.push("HTTP STATUS: " + r.httpStatus + " | SHAPE CHECK: " + r.shapeCheck);
  if (r.identifierUsed) lines.push("IDENTIFIER USED: " + r.identifierUsed + " (validation: " + r.identifierValidation + ")");
  if (r.fields) {
    lines.push("REGISTRY RECORD AS PUBLISHED:");
    for (const k of Object.keys(r.fields)) {
      if (r.fields[k]) lines.push("  " + k + ": " + r.fields[k]);
    }
  }
  if (r.parseNote) lines.push("PARSE NOTE: " + r.parseNote);
  if (r.nameComparison) {
    lines.push("NAME TOKEN OVERLAP with the company name being researched: " +
      r.nameComparison.shared + " of " + r.nameComparison.of + " significant words (" +
      Math.round(r.nameComparison.ratio * 100) + "%). This is a mechanical string comparison only. " +
      "A low overlap can mean a misread registration number OR a false claim - you may state both possibilities, " +
      "you may not assert either one.");
  }
  if (r.note) lines.push("NOTE: " + r.note);
  if (entry && entry.link) lines.push("MANUAL REGISTRY LINK FOR A HUMAN: " + entry.link);
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* EU VIES VAT check                                                   */
/* ------------------------------------------------------------------ */

const EU_VAT_CC = {
  "austria": "AT", "belgium": "BE", "bulgaria": "BG", "croatia": "HR", "cyprus": "CY",
  "czech republic": "CZ", "czechia": "CZ", "denmark": "DK", "estonia": "EE", "finland": "FI",
  "france": "FR", "germany": "DE", "greece": "EL", "hungary": "HU", "ireland": "IE",
  "italy": "IT", "latvia": "LV", "lithuania": "LT", "luxembourg": "LU", "malta": "MT",
  "netherlands": "NL", "the netherlands": "NL", "holland": "NL", "poland": "PL",
  "portugal": "PT", "romania": "RO", "slovakia": "SK", "slovenia": "SI", "spain": "ES",
  "sweden": "SE", "northern ireland": "XI"
};

function euCountryCode(companyCountry) {
  return EU_VAT_CC[normCountry(companyCountry)] || null;
}

async function runViesCheck(companyCountry, vatCandidate, companyName) {
  const out = {
    attempted: false, url: null, outcome: "not_attempted", isValid: null,
    name: null, address: null, requestDate: null, countryCode: null,
    vatNumber: null, note: null, nameComparison: null
  };

  const cc = euCountryCode(companyCountry);
  if (!cc) {
    out.outcome = "not_applicable";
    out.note = "Not an EU/XI jurisdiction - VIES does not cover it.";
    return out;
  }
  if (!vatCandidate) {
    out.outcome = "not_attempted_no_vat";
    out.note = "No VAT number was available from the uploaded documents.";
    return out;
  }

  let num = String(vatCandidate).toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (num.slice(0, 2) === cc) num = num.slice(2);
  if (cc === "BE") num = beNormalise(num);
  if (!num) {
    out.outcome = "not_attempted_no_vat";
    return out;
  }

  out.countryCode = cc;
  out.vatNumber = num;
  out.url = "https://ec.europa.eu/taxation_customs/vies/rest-api/ms/" + cc + "/vat/" + encodeURIComponent(num);
  out.attempted = true;

  let resp;
  try {
    resp = await fetchWithTimeout(out.url, { headers: { "Accept": "application/json" } });
  } catch (e) {
    out.outcome = "check_not_performed";
    out.note = "VIES could not be reached (" + ((e && e.message) || "network error") + "). Not evidence either way.";
    return out;
  }

  if (!resp.ok) {
    out.outcome = "check_not_performed";
    out.note = "VIES returned HTTP " + resp.status + ". Not evidence either way.";
    return out;
  }

  let data;
  try { data = await resp.json(); } catch (e) {
    out.outcome = "check_not_performed";
    out.note = "VIES returned an unreadable response.";
    return out;
  }

  out.requestDate = data.requestDate || null;

  // Distinguish "the number is invalid" from "the member state system is down".
  const userError = (data.userError || "").toUpperCase();
  const downCodes = ["MS_UNAVAILABLE", "SERVICE_UNAVAILABLE", "TIMEOUT", "GLOBAL_MAX_CONCURRENT_REQ", "MS_MAX_CONCURRENT_REQ", "SERVER_BUSY"];

  if (data.isValid === true) {
    out.outcome = "valid";
    out.isValid = true;
    const nm = (data.name && data.name !== "---") ? data.name : null;
    const ad = (data.address && data.address !== "---") ? data.address : null;
    out.name = nm;
    out.address = ad;
    if (!nm) {
      out.note = "VIES confirms this VAT number is validly registered. This member state does not publish the " +
        "holder's name or address through VIES, so this confirms the NUMBER only and says nothing about who holds it.";
    }
    if (nm && companyName) out.nameComparison = nameOverlap(nm, companyName);
    return out;
  }

  if (downCodes.indexOf(userError) !== -1) {
    out.outcome = "check_not_performed";
    out.note = "The member state's VAT system was unavailable (" + userError + "). The check did not run. " +
      "This is NOT an invalid VAT number.";
    return out;
  }

  if (data.isValid === false) {
    out.outcome = "invalid";
    out.isValid = false;
    out.note = "VIES responded that this VAT number is not valid" + (userError ? " (" + userError + ")" : "") + ".";
    return out;
  }

  out.outcome = "check_not_performed";
  out.note = "VIES returned an unexpected response shape; the check did not produce a result.";
  return out;
}

function viesEvidenceText(v) {
  if (!v) return "VIES check did not run.";
  const lines = ["OUTCOME: " + v.outcome];
  if (v.url) lines.push("URL: " + v.url);
  if (v.countryCode) lines.push("VAT QUERIED: " + v.countryCode + v.vatNumber);
  if (v.name) lines.push("REGISTERED NAME AS PUBLISHED BY VIES: " + v.name);
  if (v.address) lines.push("REGISTERED ADDRESS AS PUBLISHED BY VIES: " + v.address);
  if (v.requestDate) lines.push("VIES REQUEST DATE: " + v.requestDate);
  if (v.nameComparison) {
    lines.push("NAME TOKEN OVERLAP with the company being researched: " + v.nameComparison.shared +
      " of " + v.nameComparison.of + " significant words. Mechanical comparison only.");
  }
  if (v.note) lines.push("NOTE: " + v.note);
  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* Source tiering                                                      */
/* ------------------------------------------------------------------ */

/*
 * EXCLUDED ENTIRELY. Not tiered, not shown, not summarised, not passed to the
 * model in any form - including adverse allegations. A Facebook post accusing
 * a company of fraud is not evidence, and in the first live run an allegation
 * of exactly that kind drove a HIGH RISK rating on an unverifiable basis.
 * If a real problem exists, it will appear in a court record, a regulator
 * notice, or the press.
 */
const SOCIAL_MEDIA_DOMAINS = [
  "linkedin.com", "facebook.com", "fb.com", "instagram.com", "tiktok.com", "youtube.com",
  "youtu.be", "twitter.com", "x.com", "threads.net", "t.me", "telegram.me", "wa.me",
  "vk.com", "weibo.com", "reddit.com", "pinterest.com", "snapchat.com", "tumblr.com",
  "quora.com", "xing.com", "mastodon.social", "bsky.app"
];

function isSocialMedia(url) {
  let host = "";
  try { host = new URL(url).hostname.toLowerCase(); } catch (e) { return false; }
  return SOCIAL_MEDIA_DOMAINS.some(function (d) { return host === d || host.endsWith("." + d); });
}

const SELF_PUBLISHED_DOMAINS = [
  // press-release wires (paid placement, looks like news)
  "prnewswire.com", "businesswire.com", "globenewswire.com", "einpresswire.com",
  "openpr.com", "accesswire.com", "pr.com", "prlog.org", "issuewire.com", "24-7pressrelease.com",
  // B2B supplier marketplaces (self-declared / paid badges)
  "alibaba.com", "made-in-china.com", "indiamart.com", "tradekey.com", "ec21.com",
  "exportersindia.com", "globalsources.com", "europages.co.uk", "europages.com",
  "kompass.com", "yellowpages.com", "tradeindia.com", "go4worldbusiness.com",
  // self-publishing platforms and profile aggregators
  "medium.com", "substack.com", "blogspot.com", "wordpress.com", "wixsite.com",
  "crunchbase.com", "zoominfo.com", "rocketreach.co", "apollo.io", "lead411.com"
];

function registrableHost(url) {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch (e) { return ""; }
}

function makeTierEstimator(companyWebsite) {
  const ownHost = companyWebsite ? registrableHost(
    /^https?:\/\//i.test(companyWebsite) ? companyWebsite : "https://" + companyWebsite
  ) : "";

  return function estimateSourceTier(url) {
    if (!url) return "Tier 4 (unknown/unverifiable source)";
    let host = "";
    try { host = new URL(url).hostname.toLowerCase(); } catch (e) { return "Tier 4 (unknown/unverifiable source)"; }

    if (ownHost && (host === ownHost || host.endsWith("." + ownHost))) {
      return "Tier 4 (the company's own website - claim only, ignore for scoring)";
    }

    if (isSocialMedia(url)) {
      // Should be unreachable - social results are dropped before tiering.
      return "Tier 4 (social media - EXCLUDED, must not be used or cited)";
    }

    if (SELF_PUBLISHED_DOMAINS.some(function (d) { return host === d || host.endsWith("." + d); })) {
      return "Tier 4 (self-published / company-controlled / pay-to-place - claim only, ignore for scoring)";
    }

    if (host.endsWith(".gov") || host.indexOf(".gov.") !== -1 || host.endsWith(".gouv.cd") ||
      host.indexOf("sec.gov") !== -1 || host.indexOf("un.org") !== -1 || host.indexOf("europa.eu") !== -1 ||
      host.indexOf("companieshouse") !== -1 || host.indexOf("company-information.service.gov.uk") !== -1 ||
      host.indexOf("cipc.co.za") !== -1 || host.indexOf("pacra.org.zm") !== -1 || host.indexOf("cac.gov.ng") !== -1 ||
      host.indexOf("kvk.nl") !== -1 || host.indexOf("handelsregister.de") !== -1 || host.indexOf("kbopub.economie.fgov.be") !== -1 ||
      host.indexOf("economie.fgov.be") !== -1 || host.indexOf("ejustice.just.fgov.be") !== -1 || host.indexOf("nbb.be") !== -1 ||
      host.indexOf("ner.economy.ae") !== -1 || host.indexOf("difc.com") !== -1 || host.indexOf("adgm.com") !== -1 ||
      host.indexOf("stat.gov.kz") !== -1 || host.indexOf("egov.kz") !== -1 || host.indexOf("mersis.gtb.gov.tr") !== -1 ||
      host.indexOf("ticaretsicil.gov.tr") !== -1 || host.indexOf("mca.gov.in") !== -1 || host.indexOf("rgd.gov.gh") !== -1 ||
      host.indexOf("cipa.co.bw") !== -1 || host.indexOf("bipa.na") !== -1 || host.indexOf("connectonline.asic.gov.au") !== -1 ||
      host.indexOf("asic.gov.au") !== -1 || host.indexOf("registrodeempresasysociedades.cl") !== -1 || host.indexOf("sii.cl") !== -1 ||
      host.indexOf("sunarp.gob.pe") !== -1 || host.indexOf("ahu.go.id") !== -1 || host.indexOf("sec.gov.ph") !== -1 ||
      host.indexOf("bnrs.dti.gov.ph") !== -1 || host.indexOf("sat.gob.mx") !== -1 || host.indexOf("rug.economia.gob.mx") !== -1 ||
      host.indexOf("ipa.gov.pg") !== -1 || host.indexOf("gleif.org") !== -1) {
      return "Tier 1 (government/official registry or regulator)";
    }

    const majorNews = ["reuters.com", "bloomberg.com", "ft.com", "wsj.com", "nytimes.com", "apnews.com",
      "bbc.com", "bbc.co.uk", "theguardian.com", "miningweekly.com", "engineeringnews.co.za", "africanminingmarket.com",
      "businessdayonline.com", "moneyweb.co.za"];
    if (majorNews.some(function (d) { return host.indexOf(d) !== -1; })) {
      return "Tier 2 (major news / industry publication)";
    }

    return "Tier 3 (general web source - weigh cautiously)";
  };
}

/* ------------------------------------------------------------------ */
/* JSON helpers                                                        */
/* ------------------------------------------------------------------ */

function extractJSONLoose(text) {
  if (!text) return null;
  const start = text.indexOf('{');
  if (start === -1) return null;
  let depth = 0, inString = false, escaped = false, end = -1;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) { escaped = false; }
      else if (ch === '\\') { escaped = true; }
      else if (ch === '"') { inString = false; }
      continue;
    }
    if (ch === '"') { inString = true; continue; }
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) { end = i; break; } }
  }
  if (end === -1) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch (e) { return null; }
}

function parseJSONMaybe(text) {
  try { return JSON.parse(text); } catch (e) { return extractJSONLoose(text); }
}

function cleanModelText(t) {
  let text = t || "";
  text = text.replace(/```json\s*/gi, "").replace(/```\s*/g, "").trim();
  text = text.replace(/^JSON\s*/i, "").trim();
  return text;
}

/*
 * AI call. Tries EXAONE (free, key in EXAONE_API_KEY) first. If EXAONE is
 * unreachable, refuses, or is rate-limited, falls back to Cloudflare Workers AI
 * (free daily allowance, needs the AI binding named "AI"). If MISTRAL_API_KEY is
 * still present it is tried last, so nothing is lost by leaving it in place.
 * Always returns a normal Response with an OpenAI-style body.
 */
const EXAONE_URL = "https://api.exaone.ai/v1/chat/completions";
const EXAONE_MODEL = "k-exaone";
// Backup model on Cloudflare: tests 13 Dec showed GLM follows the report format and does not overclaim; gemma did not.
const CF_MODEL = "@cf/zai-org/glm-4.7-flash";
const CF_MODEL_GLM = "@cf/zai-org/glm-4.7-flash";
const CF_MODEL_GEMMA = "@cf/google/gemma-4-26b-a4b-it";

function plainResponse(status, obj) {
  return new Response(JSON.stringify(obj), { status: status, headers: { "Content-Type": "application/json" } });
}

async function callOpenAICompatible(url, key, model, prompt, maxTokens, temperature, extra) {
  try {
    return await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + key },
      body: JSON.stringify(Object.assign({
        model: model,
        messages: [{ role: "user", content: prompt }],
        max_tokens: maxTokens,
        temperature: temperature
      }, extra || {}))
    });
  } catch (e) {
    return plainResponse(502, { error: "network", message: (e && e.message) || "network error" });
  }
}

async function callCloudflareAI(env, prompt, maxTokens, temperature) {
  try {
    const cfArgs = {
      messages: [{ role: "user", content: prompt }],
      max_tokens: maxTokens,
      temperature: temperature
    };
    if (env.CF_NO_THINK) cfArgs.chat_template_kwargs = { enable_thinking: false };
    const out = await env.AI.run(env.FORCE_ENGINE === "cf-gemma" ? CF_MODEL_GEMMA : CF_MODEL, cfArgs);
    let text = null, finish = "stop";
    if (out && out.choices && out.choices[0]) {
      text = out.choices[0].message && out.choices[0].message.content;
      finish = out.choices[0].finish_reason || "stop";
    } else if (out && Array.isArray(out.output)) {
      text = out.output.filter(function (o) { return o && o.type === "message"; })
        .map(function (o) { return (o.content || []).map(function (c) { return c.text || ""; }).join(""); }).join("");
      if (out.status && out.status !== "completed") finish = "length";
    } else if (out && typeof out.response === "string") {
      text = out.response;
    }
    if (typeof text !== "string") {
      let shape = ""; try { shape = JSON.stringify(out).slice(0, 500); } catch (e) {}
      return plainResponse(502, { error: "cloudflare_ai_unreadable", shape: shape });
    }
    return plainResponse(200, { choices: [{ message: { content: text }, finish_reason: finish }] });
  } catch (e) {
    return plainResponse(502, { error: "cloudflare_ai_failed", message: (e && e.message) || "failed" });
  }
}

// EXAONE can think for over 100 s on a full report; one long silent request is cut off
// (HTTP 524). Streaming keeps the connection alive, so we read the stream and rebuild a normal answer.
async function collectStream(resp) {
  if (!resp.ok || !resp.body) return resp;
  try {
    const reader = resp.body.getReader();
    const dec = new TextDecoder();
    let buf = "", text = "", finish = "stop", sawAny = false, nEv = 0, nSkipped = 0, sample = "";
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buf += dec.decode(chunk.value, { stream: true });
      let nl;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line.indexOf("data:") !== 0) continue;
        const data = line.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        nEv++;
        try {
          const d = JSON.parse(data);
          const c = d.choices && d.choices[0];
          if (c) {
            sawAny = true;
            if (c.delta && typeof c.delta.content === "string") text += c.delta.content;
            if (c.finish_reason) finish = c.finish_reason;
          }
        } catch (e) {}
      }
    }
    if (!sawAny) return plainResponse(502, { error: "exaone_empty_stream" });
    if (!text.trim()) return plainResponse(502, { error: "exaone_empty_answer", finish_reason: finish, note: "no answer text", events: nEv, skipped: nSkipped, sample: sample });
    return plainResponse(200, { choices: [{ message: { content: text }, finish_reason: finish }] });
  } catch (e) {
    return plainResponse(502, { error: "exaone_stream_failed", message: (e && e.message) || "stream failed" });
  }
}

// Second-opinion check of a report. Run by Cloudflare's AI (a different AI from the one that wrote the report,
// so the check is genuinely independent); EXAONE is only the fallback. The Cloudflare check is run twice at the
// same time and the findings are combined, because a single run misses things now and then.
async function auditOnce(resp) {
  const data = await resp.json();
  const choice = data.choices && data.choices[0];
  const obj = parseJSONMaybe(cleanModelText(choice && choice.message && choice.message.content));
  if (!(obj && Array.isArray(obj.unsupportedClaims))) return null;
  // Drop flags whose own explanation concedes the claim is right (checker noise).
  const concede = /correct (observation|reflection|statement)|is accurate|accurately (states|reflects|notes)|is a fair|is correctly (stated|noted)|correctly (states|notes|reflects|identifies)/i;
  return obj.unsupportedClaims.filter(function (c) {
    return c && typeof c === "object" && !concede.test(String(c.issue || "").slice(0, 400));
  });
}

async function runAuditCall(env, auditPrompt, preferCf, cfOnly) {
  auditPrompt += "\n\nIMPORTANT: list a claim ONLY if it is actually wrong, invented, or stated more strongly than the evidence allows. " +
    "A claim the evidence supports, or that honestly says 'not checked' or 'unverified', must NOT be listed. If your explanation would say " +
    "the claim is correct or accurate, leave it out. An empty list is a perfectly good answer.";
  try {
    let by = "", cfNote = "", lists = [];
    if (preferCf && env.AI) {
      const cfEnv = Object.assign({}, env, { FORCE_ENGINE: "cf-glm", CF_NO_THINK: true });
      const runs = await Promise.all([callMistral(cfEnv, auditPrompt, 6000, 0.1), callMistral(cfEnv, auditPrompt, 6000, 0.3)]);
      for (const r of runs) {
        if (r.ok) { try { const l = await auditOnce(r); if (l) lists.push(l); } catch (e) {} }
        else if (!cfNote) { try { cfNote = (await r.clone().text()).slice(0, 600); } catch (e) {} }
      }
      if (lists.length) by = "Cloudflare AI (GLM-4.7-Flash), " + lists.length + " pass" + (lists.length > 1 ? "es combined" : "");
      if (!lists.length && cfOnly) return { performed: false, note: "cloudflare only (test)", detail: cfNote };
    }
    if (!lists.length) {
      const resp = await callMistral(env, auditPrompt, 2000, 0.1);
      if (!resp.ok) {
        let why = ""; try { why = (await resp.clone().text()).slice(0, 700); } catch (e) {}
        return { performed: false, note: "Verification pass could not be completed (status " + resp.status + ").", detail: why, cloudflareDetail: cfNote };
      }
      const l = await auditOnce(resp);
      if (!l) return { performed: false, note: "Verification pass ran but returned an unreadable response." };
      lists.push(l); by = "EXAONE";
    }
    // combine, removing near-duplicates (same place and same opening words of the claim)
    const seen = new Set(), merged = [];
    lists.forEach(function (l) { l.forEach(function (c) {
      const key = String(c.location || "") + "|" + String(c.claim || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 50);
      if (!seen.has(key)) { seen.add(key); merged.push(c); }
    }); });
    return { performed: true, unsupportedClaims: merged, checkedBy: by, fallbackReason: cfNote || undefined };
  } catch (e) {
    return { performed: false, note: "Verification pass failed to run: " + ((e && e.message) || "unknown error") };
  }
}

async function callMistral(env, prompt, maxTokens, temperature) {
  const attempts = [];
  async function note(name, resp) {
    let body = "";
    try { body = (await resp.clone().text()).slice(0, 300); } catch (e) {}
    attempts.push(name + " -> " + resp.status + " " + body + " [prompt chars " + prompt.length + "]");
  }
  const force = env.FORCE_ENGINE || "";
  if (force.indexOf("cf") === 0) {
    if (!env.AI) return plainResponse(502, { error: "no_ai_binding" });
    const rf = await callCloudflareAI(env, prompt, maxTokens, temperature);
    if (!rf.ok) await note("CloudflareAI(" + force + ")", rf);
    return rf.ok ? rf : plainResponse(502, { error: "all_ai_services_failed", attempts: attempts });
  }
  if (env.EXAONE_API_KEY) {
    const r0 = await callOpenAICompatible(EXAONE_URL, env.EXAONE_API_KEY, EXAONE_MODEL, prompt, Math.max(maxTokens * 2, maxTokens + 12000), temperature, { reasoning_effort: "low", stream: true });
    const r = await collectStream(r0);
    if (r.ok) return r;
    await note("EXAONE", r);
  } else {
    attempts.push("EXAONE -> skipped (secret EXAONE_API_KEY not visible to the Worker)");
  }
  if (env.AI) {
    const r = await callCloudflareAI(env, prompt, maxTokens, temperature);
    if (r.ok) return r;
    await note("CloudflareAI", r);
  }
  if (env.MISTRAL_API_KEY) {
    const r = await callOpenAICompatible("https://api.mistral.ai/v1/chat/completions", env.MISTRAL_API_KEY, "mistral-large-latest", prompt, maxTokens, temperature);
    if (r.ok) return r;
    await note("Mistral", r);
  }
  return plainResponse(502, { error: "all_ai_services_failed", attempts: attempts });
}

/* ---------------------------------------------------------------------------------------
 * SANCTIONS NAME SCREENING against stored copies of the official lists (OFAC, UN, UK FCDO, EU).
 * The copies are built offline by scripts/build-sanctions-index.mjs and stored in KV as
 * "sanc:b0".."sanc:b255" and "sanc:meta". Matching logic is identical to scripts/sanctions-match.mjs.
 * Name matching only: it is a screening aid, never a clearance.
 * ------------------------------------------------------------------------------------- */
const SANC_BUCKETS = 256;
function sancNormalise(s) {
  return String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9Ѐ-ӿ؀-ۿ一-鿿]+/g, " ").trim();
}
function sancFnv(token) { let h = 0x811c9dc5; for (let i = 0; i < token.length; i++) { h ^= token.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h % SANC_BUCKETS; }
const SANC_LEGAL = new Set(["plc", "ltd", "limited", "llc", "inc", "incorporated", "corp", "corporation", "co", "company", "sa", "sarl", "gmbh", "ag", "bv", "nv", "spa", "srl", "the", "and", "of", "de", "la", "le", "llp", "lp", "pty", "oy", "ab", "as", "kg", "ooo", "jsc"]);
function sancCore(norm) { return norm.split(" ").filter(function (t) { return t && !SANC_LEGAL.has(t); }); }

async function sancScreenName(name, meta, getBucket) {
  const q = sancNormalise(name);
  const qCore = sancCore(q);
  if (!qCore.length) return { name: name, matches: [], note: "no usable name" };
  const freq = new Set(meta.frequent || []);
  let pick = qCore.filter(function (t) { return t.length >= 3 && !freq.has(t); });
  if (!pick.length) pick = qCore.filter(function (t) { return t.length >= 2; });
  pick = Array.from(new Set(pick)).slice(0, 6);
  const bks = Array.from(new Set(pick.map(sancFnv)));
  const qset = new Set(qCore), found = new Map();
  for (const b of bks) {
    const rows = (await getBucket(b)) || [];
    for (const row of rows) {
      const aCore = sancCore(row[0]);
      if (!aCore.length) continue;
      const aset = new Set(aCore);
      const aInQ = aCore.every(function (t) { return qset.has(t); });
      const qInA = qCore.every(function (t) { return aset.has(t); });
      if (!aInQ && !qInA) continue;
      const exact = aInQ && qInA;
      if (!exact && Math.min(aCore.length, qCore.length) < 2) continue;
      const key = row[1] + ":" + row[2];
      const kind = exact ? "exact" : aInQ ? "listed-name-inside-query" : "query-inside-listed-name";
      const prev = found.get(key);
      if (!prev || (kind === "exact" && prev.kind !== "exact")) found.set(key, { source: row[1], ref: row[2], type: row[3], listed_as: row[4], programme: row[5], matched_name: row[0], kind: kind });
    }
  }
  const matches = Array.from(found.values()).sort(function (x, y) { return (x.kind === "exact" ? 0 : 1) - (y.kind === "exact" ? 0 : 1); }).slice(0, 8);
  return { name: name, matches: matches };
}

async function runSanctionsScreen(env, names) {
  if (!env.DILIGENCE_CACHE) return { outcome: "not_available", note: "No storage is attached to this Worker, so the stored sanctions lists cannot be read." };
  try {
    const meta = await env.DILIGENCE_CACHE.get("sanc:meta", "json");
    if (!meta) return { outcome: "not_available", note: "The stored copies of the sanctions lists have not been loaded." };
    const memo = {};
    const getBucket = async function (i) {
      if (!(i in memo)) memo[i] = await env.DILIGENCE_CACHE.get("sanc:b" + i, "json");
      return memo[i];
    };
    const results = [];
    for (const n of names) {
      if (n && String(n).trim()) results.push(await sancScreenName(String(n).trim(), meta, getBucket));
    }
    const total = results.reduce(function (a, r) { return a + r.matches.length; }, 0);
    return { outcome: total ? "possible_match" : "no_name_match", built: meta.built, counts: meta.counts, results: results };
  } catch (e) {
    return { outcome: "not_available", note: "The sanctions screening failed to run: " + ((e && e.message) || "unknown error") };
  }
}

function sanctionsEvidenceText(r) {
  if (!r || r.outcome === "not_available") {
    return "OUTCOME: check_not_performed. " + ((r && r.note) || "Not run.") + " Say plainly that automatic sanctions screening could not be done and that the manual links must be used.";
  }
  const c = r.counts || {};
  const lists = "OFAC (" + (c.OFAC || 0) + " entries), UN (" + (c.UN || 0) + "), UK FCDO (" + (c.UK || 0) + "), EU (" + (c.EU || 0) + ")";
  let t = "Stored copies of the official lists, copy built " + (r.built || "unknown date") + ": " + lists + ".\n";
  r.results.forEach(function (x) {
    t += "Name checked: \"" + x.name + "\" -> ";
    if (!x.matches.length) { t += "no name match in these lists.\n"; return; }
    t += x.matches.length + " NAME SIMILARITY CANDIDATE(S) (not confirmed identities):\n";
    x.matches.forEach(function (m) {
      t += "  - list " + m.source + ", reference " + m.ref + ", listed as \"" + m.listed_as + "\" (" + ({ P: "individual", E: "entity", V: "vessel/aircraft" }[m.type] || "entry") + "), programme " + (m.programme || "n/a") + ", match type: " + m.kind + ".\n";
    });
  });
  t += "OUTCOME: " + r.outcome + ".";
  return t;
}

const SANCTIONS_SCREEN_RULES =
  "SANCTIONS NAME-SCREENING WORDING RULES - THESE ARE ABSOLUTE (this tool has previously produced a false sanctions " +
  "match against a real, clean company; do not repeat that):\n" +
  "- The screening above compared NAMES ONLY against stored copies of the official lists on the date shown. It cannot " +
  "see dates of birth, addresses or identity.\n" +
  "- no_name_match: say 'no name match was found in the stored copies of the OFAC, UN, UK and EU lists (copy dated X)'. " +
  "You are FORBIDDEN from writing cleared, not sanctioned, no sanctions, sanctions-free, passed, or anything that " +
  "implies a clearance. State that name screening can miss spelling variants and transliterations and that the " +
  "official links must still be used for a final human check.\n" +
  "- possible_match: report each candidate exactly as listed (list, reference, listed-as name, match type) and say " +
  "the identity of the counterparty is NOT established, because different people and companies share names. You may " +
  "NOT state or imply that the company or person IS sanctioned. Put it in the red flags as 'name similarity with a " +
  "sanctions-list entry - human verification required before any dealing', and tell the reader to compare registered " +
  "address, directors, dates of birth and the full list entry. A match type of 'exact' is stronger than a partial one, " +
  "but still not an identification.\n" +
  "- check_not_performed: say automatic sanctions screening could not be done. Never call it clear.\n" +
  "- Never invent a list entry, reference number or programme. Only report candidates that appear in the screening text.\n";

const SANCTIONS_LINKS_NOTE =
  "OFFICIAL FREE SANCTIONS LISTS (the automatic name screening further below is a first pass only - these are the correct " +
  "official sources for a human to do the final sanctions check directly): " +
  "OFAC Specially Designated Nationals list (US Treasury): https://sanctionslist.ofac.treas.gov | " +
  "EU Consolidated Sanctions List: https://webgate.ec.europa.eu/fsd/fsf | " +
  "UK Sanctions List: https://www.gov.uk/government/publications/the-uk-sanctions-list | " +
  "UN Security Council Consolidated List: https://www.un.org/securitycouncil/content/un-sc-consolidated-list | " +
  "ICIJ Offshore Leaks Database (Pandora/Paradise/Panama/Bahamas Papers - free, no signup, checks if the " +
  "company or person appears in any offshore leak): https://offshoreleaks.icij.org/search";

const REGISTRY_WORDING_RULES =
  "REGISTRY / VAT OUTCOME WORDING RULES - THESE ARE ABSOLUTE:\n" +
  "The OUTCOME values above were determined mechanically by the Worker, not by you. You must report the outcome " +
  "using only the meaning below. You may not convert one outcome into another, and you may not soften or harden it.\n" +
  "- record_found: an official registry record was fetched live at the URL shown. You MAY state that the company " +
  "is confirmed on the official register, citing the evidence ID and the fetch date. Only state field values that " +
  "actually appear above.\n" +
  "- no_record: the registry answered and holds no record under that number. State plainly 'not found in the " +
  "official registry'. Also state that this is a common and expected outcome for smaller entities and is not, on " +
  "its own, adverse.\n" +
  "- not_machine_readable: the check COULD NOT BE PERFORMED (block, CAPTCHA, layout change, error). You are " +
  "FORBIDDEN from describing this as the company not being found, not being registered, or anything similar. Say " +
  "the official registry could not be checked automatically and give the manual link.\n" +
  "- no_online_registry: this jurisdiction has no free online registry to check. Say so plainly as a limitation of " +
  "the check, never as a finding about the company.\n" +
  "- country_not_on_file: this tool has no registry entry for this country, so nothing was attempted. Say exactly " +
  "that, and do not assert anything about whether the country has a registry.\n" +
  "- not_attempted_no_identifier / not_attempted_no_vat: no registration/VAT number was available to look up. Say so.\n" +
  "CONFIDENCE VALUE RULE: for any field whose check could not be performed - registry unreachable, not machine-readable, " +
  "no free registry, no identifier, country not on file - the confidence value is \"not_checked\". It is NOT " +
  "\"not_found\". \"not_found\" means a check ran and came back empty. Getting this wrong states that a company is " +
  "absent from a register that was never actually consulted.\n" +
  "- identifier_unusable: the number taken from the document failed its format/checksum rule, so no lookup was made. " +
  "Report this as a document-quality issue, not as a company finding.\n" +
  "- VIES valid: the VAT number is validly registered. If no name was published, you must say the check confirms " +
  "the number only and not who holds it.\n" +
  "- VIES invalid: the VAT number is not valid. This IS a material finding and may be reported as such.\n" +
  "- VIES check_not_performed / not_applicable: say the check did not run. Never call it invalid.\n";

const SELF_PUBLISHED_RULE =
  "SELF-PUBLISHED SOURCE RULE (absolute): anything published by the company itself or under its control - its own " +
  "website, press releases on wire services, B2B marketplace supplier profiles, self-submitted directory entries - " +
  "is a CLAIM TO BE CHECKED and is NEVER verification of anything. It may not be used to support a 'verified' " +
  "status, may not raise the score, and may not be presented as corroboration. Sources tagged Tier 4 fall in this " +
  "category.\n" +
  "SOCIAL MEDIA IS EXCLUDED ENTIRELY. LinkedIn, Facebook, Instagram, X/Twitter, TikTok, YouTube, Telegram, Reddit " +
  "and similar platforms have been removed from the evidence before it reached you. You therefore have no social " +
  "media evidence, and you must not cite, quote, infer, reconstruct or refer to any. Do not report an absence of " +
  "social media presence as a finding either - it was not checked. If you have no independent source for something, " +
  "the answer is that it is unverified, never a social media profile.\n" +
  "INTERNAL MARKERS: strings such as OUTCOME:, EVIDENCE ID:, SHAPE CHECK:, HTTP STATUS:, IDENTIFIER USED: and the " +
  "Tier 1/2/3/4 labels are plumbing for you to read. They must NEVER appear in any text a human reads. Say what " +
  "they mean in plain English. Evidence IDs in square brackets such as [E3] ARE meant to appear.\n";

/* ------------------------------------------------------------------ */
/* Document review pass                                                */
/* ------------------------------------------------------------------ */

const DOC_PATTERN_ENUM = [
  "date_before_claimed_incorporation",
  "internal_date_contradiction",
  "name_spelling_variation",
  "number_contradiction",
  "missing_expected_element_for_claimed_type",
  "reference_to_absent_attachment",
  "expiry_date_passed",
  "jurisdiction_mismatch",
  "atypical_phrasing_for_claimed_type"
];

function buildDocumentPrompt(payload) {
  const docs = Array.isArray(payload.documents) ? payload.documents : [];
  const today = new Date().toISOString().slice(0, 10);

  let docBlock = "";
  const analysed = [];
  const notAnalysed = [];

  docs.forEach(function (d) {
    const lines = Array.isArray(d.lines) ? d.lines : [];
    if (!lines.length || d.extractionQuality === "failed") {
      notAnalysed.push(d);
      return;
    }
    analysed.push(d);
    docBlock += "\n----- DOCUMENT " + d.docId + " -----\n" +
      "FILE NAME: " + (d.name || "(unnamed)") + "\n" +
      "TYPE CLAIMED BY THE USER (a claim, not a verified fact): " + (d.claimedType || "unspecified") + "\n" +
      "TEXT EXTRACTION METHOD: " + (d.extractionMethod || "unknown") +
      " | QUALITY: " + (d.extractionQuality || "unknown") +
      (d.extractionConfidence != null ? " | OCR CONFIDENCE: " + d.extractionConfidence : "") + "\n" +
      (d.truncatedAt ? "NOTE: text was TRUNCATED at line " + d.truncatedAt + ". Say nothing about content beyond that line.\n" : "") +
      (d.extractionQuality === "poor"
        ? "WARNING: this text came from a poor-quality OCR pass. Passages that look garbled ARE garbled. " +
          "Treat unreadable passages as unreadable - never repair, guess or interpret them.\n"
        : "") +
      "TEXT (each line is numbered - cite as [" + d.docId + ":L<number>]):\n" +
      lines.map(function (l) { return "L" + l.n + ": " + l.text; }).join("\n") + "\n";
  });

  let failedBlock = "";
  if (notAnalysed.length) {
    failedBlock = "\nDOCUMENTS WHOSE TEXT COULD NOT BE EXTRACTED (you have NO text for these - you must return them " +
      "with notAnalysed=true and say nothing whatsoever about their contents):\n" +
      notAnalysed.map(function (d) {
        return "- " + d.docId + " (" + (d.name || "unnamed") + ", claimed type: " + (d.claimedType || "unspecified") + ")";
      }).join("\n") + "\n";
  }

  return (
    "You are reviewing documents supplied by a counterparty as part of a commodity-trading due diligence file. " +
    "Today's date is " + today + ".\n\n" +

    "WHAT YOU ARE AND ARE NOT DOING - READ THIS TWICE:\n" +
    "You CANNOT determine whether a document is genuine. You have no template, no seal database, no issuer contact, " +
    "and no image of the page - only text extracted from it. A competent forgery reads perfectly; a genuine document " +
    "often reads oddly because of translation or a non-native writer. You are therefore FORBIDDEN from using, in any " +
    "field, the words genuine, authentic, forged, fake, falsified, counterfeit, doctored, or any phrasing that asserts " +
    "or implies a document is or is not real. Your entire job is to surface specific, checkable things a human should " +
    "look at on the original paper.\n\n" +

    "AN UPLOADED DOCUMENT IS A CLAIM BY THE COUNTERPARTY. It has exactly the same evidential weight as their own " +
    "website: none, by itself. A KYC form stating an incorporation date is not evidence of that date. Its only uses " +
    "are (a) as a claim to test against independent evidence, and (b) as a source of identifiers to look up elsewhere.\n\n" +

    SELF_PUBLISHED_RULE + "\n" +

    "ANTI-FABRICATION RULE (this tool has previously produced a false sanctions match against a real, clean company - " +
    "do not repeat that): every single finding you output MUST quote the exact words from the extracted text that " +
    "support it, and MUST cite the line they came from. If you cannot quote it, you may not say it. Never infer a " +
    "value that is not written. Never complete a partially-readable field. If something is missing, the finding is " +
    "that it is missing - not what it probably said.\n\n" +

    "THE REPORT ALREADY PRODUCED FROM INDEPENDENT SOURCES (use this as the comparison baseline; where it says " +
    "not_found or unverified, the correct cross-check verdict is cannot_compare, NOT a conflict):\n" +
    JSON.stringify(payload.report || {}).slice(0, 20000) + "\n\n" +

    "OFFICIAL REGISTRY / VAT CHECK RESULT FOR THIS COMPANY:\n" +
    (payload.registryEvidence || "No registry check information was supplied.") + "\n\n" +

    "UPLOADED DOCUMENTS:\n" + docBlock + failedBlock + "\n" +

    "TASK 1 - CROSS-CHECKS. For each document, compare the identifying details it states (company name, registration " +
    "number, VAT number, incorporation date, address, directors/signatories, licence numbers and validity dates, " +
    "jurisdiction) against the report and the registry result above. Verdicts, and only these three:\n" +
    "  match           - the document agrees with independent evidence\n" +
    "  conflict        - the document contradicts independent evidence\n" +
    "  cannot_compare  - there is no independent evidence on this point (this is the DEFAULT and is a perfectly good answer)\n\n" +

    "TASK 2 - IRREGULARITIES. Only from this closed list of named patterns. Nothing else. No free-form suspicion:\n" +
    DOC_PATTERN_ENUM.map(function (p) { return "  " + p; }).join("\n") + "\n" +
    "Notes on two of them: 'atypical_phrasing_for_claimed_type' may ONLY be phrased as 'this phrasing is atypical for " +
    "a document of this claimed type and may warrant manual review' - it is never evidence of anything. " +
    "'missing_expected_element_for_claimed_type' means a structural element a document of that claimed type would " +
    "normally carry (issuing institution, signatory, date, reference number) is absent from the extracted text - and " +
    "you must acknowledge that text extraction can drop letterheads, stamps and signatures, so absence in the text is " +
    "not absence on the page.\n\n" +

    "OUTPUT - respond with ONLY valid JSON, no markdown, no preamble, exactly this structure:\n" +
    "{\n" +
    '  "documents": [\n' +
    '    { "docId": "D1",\n' +
    '      "notAnalysed": false,\n' +
    '      "crossChecks": [ { "field": "...", "documentSays": "...", "quote": "<exact words from the text, max 15 words>", ' +
    '"cite": "D1:L14", "reportSays": "...", "reportCite": "E3 or empty string", "verdict": "match|conflict|cannot_compare", ' +
    '"explanation": "<one sentence>" } ],\n' +
    '      "irregularities": [ { "pattern": "<one value from the list above>", "quote": "<exact words, max 15 words>", ' +
    '"cite": "D1:L22", "explanation": "<one sentence>", "action": "manual_review" } ]\n' +
    "    }\n" +
    "  ],\n" +
    '  "summary": "<max 100 words, plain description of what a human should check on the originals, no verdict language>"\n' +
    "}\n" +
    "Include an entry for EVERY document listed above, including the ones whose text could not be extracted " +
    "(those get notAnalysed=true and empty arrays). The 'quote' field must be a verbatim substring of the cited line - " +
    "it is checked mechanically after you answer, and any finding whose quote cannot be found in the text is shown to " +
    "the user as unverified. Do not paraphrase inside the quote field."
  );
}

/* ------------------------------------------------------------------ */
/* Worker entry point                                                  */
/* ------------------------------------------------------------------ */

export default {
  async fetch(request, env) {
    const corsHeaders = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    };

    const json = function (obj, status) {
      return new Response(JSON.stringify(obj), {
        status: status || 200,
        headers: Object.assign({ "Content-Type": "application/json" }, corsHeaders)
      });
    };

    if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
    if (request.method !== "POST") return json({ error: "Only POST requests are accepted" }, 405);

    let body;
    try {
      body = await request.json();
    } catch (e) {
      return json({ error: "Invalid request body" }, 400);
    }

    // Testing aid: body.engine = "exaone" | "cf-gemma" | "cf-glm" forces one AI service (no fallback).
    if (typeof body.engine === "string") env = Object.assign({}, env, { FORCE_ENGINE: body.engine });

    if (!env.EXAONE_API_KEY && !env.AI && !env.MISTRAL_API_KEY) {
      return json({ error: "Worker has no AI service set up - add EXAONE_API_KEY (Settings > Variables and Secrets) or an AI binding named AI" }, 500);
    }

    /* ---------------- MODE: audit (second-opinion check of a report already delivered) ---------------- */
    if (body.mode === "audit") {
      if (!env.DILIGENCE_CACHE || typeof body.auditId !== "string" || !/^[0-9a-f-]{36}$/.test(body.auditId)) {
        return json({ selfCheck: { performed: false, note: "The check request was not valid." } });
      }
      const stored = await env.DILIGENCE_CACHE.get("audit:" + body.auditId);
      if (!stored) return json({ selfCheck: { performed: false, note: "The check material has expired (it is kept for one hour). Run the search again." } });
      const t0 = Date.now();
      const sc = await runAuditCall(env, stored, true, body.cfOnly === true);
      console.log("TIMING audit " + (Date.now() - t0) + "ms performed=" + sc.performed);
      return json({ selfCheck: sc });
    }

    /* ---------------- MODE: documents ---------------- */
    if (body.mode === "documents") {
      const docs = Array.isArray(body.documents) ? body.documents : [];
      if (!docs.length) return json({ error: "No documents supplied" }, 400);

      const docPrompt = buildDocumentPrompt(body);

      let resp;
      try {
        resp = await callMistral(env, docPrompt, 4000, 0.1);
        if (resp.status === 429) {
          await new Promise(function (r) { setTimeout(r, 2000); });
          resp = await callMistral(env, docPrompt, 4000, 0.1);
        }
      } catch (e) {
        return json({ error: "document_pass_failed", message: (e && e.message) || "network error" }, 200);
      }

      if (resp.status === 429) {
        return json({ error: "rate_limited", message: "The AI service is rate-limited right now. The report above is unaffected - try the document review again in a minute." }, 200);
      }
      if (!resp.ok) {
        const errText = await resp.text().catch(function () { return ""; });
        return json({ error: "document_pass_failed", message: "AI service error " + resp.status + ": " + errText.slice(0, 900) }, 200);
      }

      let data;
      try { data = await resp.json(); } catch (e) {
        return json({ error: "document_pass_failed", message: "Unreadable response from the AI service." }, 200);
      }

      const choice = data.choices && data.choices[0];
      const text = cleanModelText(choice && choice.message && choice.message.content);

      if (choice && choice.finish_reason && choice.finish_reason !== "stop") {
        return json({
          error: "truncated",
          message: "The document review was cut off before it finished (finish_reason: " + choice.finish_reason +
            "). The main report is unaffected. Try fewer or shorter documents."
        }, 200);
      }

      const obj = parseJSONMaybe(text);
      if (!obj || !Array.isArray(obj.documents)) {
        return json({ error: "document_pass_failed", message: "The document review returned a response that could not be read as JSON." }, 200);
      }

      obj.workerVersion = WORKER_VERSION;
      obj.allowedPatterns = DOC_PATTERN_ENUM;
      return json({ content: [{ type: "text", text: JSON.stringify(obj) }] });
    }

    /* ---------------- MODE: full report (default) ---------------- */

    const prompt = body.prompt;
    const __t0 = Date.now(); const __tm = {};
    const companyName = body.companyName || "";
    const companyCountry = body.companyCountry || "";
    const companyWebsite = body.companyWebsite || "";
    const keyPerson = body.keyPerson || "";
    const docIdentifiers = Array.isArray(body.docIdentifiers) ? body.docIdentifiers : [];

    if (!prompt || typeof prompt !== "string") {
      return json({ error: "Missing or invalid prompt field" }, 400);
    }

    const estimateSourceTier = makeTierEstimator(companyWebsite);
    const countryEntry = resolveCountry(companyCountry);

    // Pick the identifier to look up: prefer a registration number that passed
    // its checksum, then any registration number, then a VAT number.
    let primaryId = null;
    let vatId = null;
    for (const d of docIdentifiers) {
      if (!d || !d.raw) continue;
      if (d.type === "vat" && !vatId) vatId = d;
      if (d.type === "reg_no") {
        if (!primaryId || (d.validation === "checksum_ok" && primaryId.validation !== "checksum_ok")) primaryId = d;
      }
    }
    if (!primaryId && vatId) primaryId = vatId;
    if (!vatId && primaryId && countryEntry && countryEntry.id === "belgium") vatId = primaryId;

    let cachedEvidence = null;
    let cacheKey = "";
    if (env.DILIGENCE_CACHE && companyName) {
      cacheKey = CACHE_PREFIX + encodeURIComponent(companyName.toLowerCase().trim()) +
        ":" + encodeURIComponent((companyCountry || "").toLowerCase().trim()) +
        ":" + encodeURIComponent(primaryId && primaryId.raw ? String(primaryId.raw) : "noid");
      try {
        const cachedRaw = await env.DILIGENCE_CACHE.get(cacheKey);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw);
          if (parsed && parsed.timestamp && (Date.now() - parsed.timestamp < 86400000)) cachedEvidence = parsed;
        }
      } catch (e) {}
    }

    /* --- registry + VIES (live, not cached separately from the rest) --- */
    let registryResult, viesResult;
    if (cachedEvidence && cachedEvidence.registryResult) {
      registryResult = cachedEvidence.registryResult;
      viesResult = cachedEvidence.viesResult;
    } else {
      try {
        registryResult = await runRegistryCheck(countryEntry, primaryId, companyName);
      } catch (e) {
        registryResult = { outcome: "not_machine_readable", note: "Registry check threw an error: " + ((e && e.message) || "unknown") };
      }
      try {
        viesResult = await runViesCheck(companyCountry, vatId ? vatId.raw : null, companyName);
      } catch (e) {
        viesResult = { outcome: "check_not_performed", note: "VIES check threw an error: " + ((e && e.message) || "unknown") };
      }
    }

    const registryUnavailable = !registryResult ||
      ["record_found", "no_record"].indexOf(registryResult.outcome) === -1;

    /* --- manual reference links --- */
    let manualLinkNote = SANCTIONS_LINKS_NOTE + "\n\n";
    if (countryEntry) {
      manualLinkNote += "OFFICIAL REGISTRY FOR " + (companyCountry || countryEntry.id).toUpperCase() + ": " + countryEntry.link;
    } else {
      manualLinkNote += "OFFICIAL REGISTRY FOR " + (companyCountry || "this country").toUpperCase() +
        ": No specific free registry link is on file for this country in this Worker. Search for the " +
        "official government company registrar for " + (companyCountry || "the relevant country") +
        " and note in the report that this requires manual verification.";
    }

    /* --- web search --- */
    let searchResultLinks = [];
    let socialExcludedCount = 0;
    let searchSummaryText = "Web search was not performed (no SERPER_API_KEY configured on this Worker).";

    if (!cachedEvidence) {
      if (env.SERPER_API_KEY) {
        try {
          const queries = [
            companyName + " company registration " + companyCountry,
            companyName + " news",
            companyName + " fraud OR lawsuit OR scandal OR investigation",
            companyName + " sanctions OR corruption OR blacklist",
            companyName + " owner OR ownership OR director OR shareholder"
          ];
          if (keyPerson) {
            queries.push(keyPerson + " " + companyName + " sanctions OR fraud OR court OR PEP");
          }
          // Fallback ladder: when the official registry could not be read or does
          // not exist for free, look harder for independent traces instead of
          // treating the gap as a dead end.
          if (registryUnavailable) {
            if (primaryId && primaryId.raw) {
              queries.push('"' + primaryId.raw + '"');
              queries.push('"' + primaryId.raw + '" ' + companyName);
            }
            queries.push(companyName + " " + companyCountry +
              ' "official gazette" OR "journal officiel" OR "trade register" OR RCCM OR gazette');
          }

          const allResults = [];
          for (const q of queries) {
            try {
              const resp = await fetch("https://google.serper.dev/search", {
                method: "POST",
                headers: { "X-API-KEY": env.SERPER_API_KEY, "Content-Type": "application/json" },
                body: JSON.stringify({ q: q, num: 6 })
              });
              if (resp.ok) {
                const data = await resp.json();
                const organic = data.organic || [];
                organic.forEach(function (r) {
                  allResults.push({
                    query: q,
                    title: r.title || "",
                    link: r.link || "",
                    snippet: r.snippet || "",
                    tier: estimateSourceTier(r.link)
                  });
                });
              }
            } catch (eq) {}
          }

          const seen = new Set();
          let socialDropped = 0;
          searchResultLinks = allResults.filter(function (r) {
            if (!r.link || seen.has(r.link)) return false;
            seen.add(r.link);
            // De-duplicate BEFORE counting, otherwise the same LinkedIn page
            // found by six different queries is reported as six exclusions.
            if (isSocialMedia(r.link)) { socialDropped++; return false; }
            return true;
          });
          socialExcludedCount = socialDropped;
        } catch (e) {
          searchSummaryText = "Web search step failed to run: " + (e && e.message ? e.message : "unknown error");
        }
      }
    } else {
      searchResultLinks = (cachedEvidence.searchLinks || []).filter(function (r) {
        return r && r.link && !isSocialMedia(r.link);
      });
      searchSummaryText = cachedEvidence.search || searchSummaryText;
    }

    /* --- evidence IDs: registry/VIES first, then search results --- */
    const evidenceIndexMap = {};
    let eCounter = 0;
    const nextEid = function () { eCounter++; return "E" + eCounter; };

    let registryEid = null, viesEid = null;
    if (registryResult && registryResult.outcome === "record_found" && registryResult.url) {
      registryEid = nextEid();
      evidenceIndexMap[registryEid] = {
        url: registryResult.url,
        title: (countryEntry && ADAPTERS[countryEntry.adapter] ? ADAPTERS[countryEntry.adapter].label : "Official registry") +
          " record for " + (registryResult.fields && registryResult.fields.name ? registryResult.fields.name : registryResult.identifierUsed),
        tier: "Tier 1 (official registry record, fetched live " + registryResult.fetchedAt + ")"
      };
    }
    if (viesResult && (viesResult.outcome === "valid" || viesResult.outcome === "invalid") && viesResult.url) {
      viesEid = nextEid();
      evidenceIndexMap[viesEid] = {
        url: viesResult.url,
        title: "EU VIES VAT check for " + viesResult.countryCode + viesResult.vatNumber,
        tier: "Tier 1 (European Commission VIES, fetched live)"
      };
    }

    searchResultLinks.forEach(function (r) { r.eid = nextEid(); });
    // Register every web source in the evidence list the page reads, so source links and the source count are real.
    searchResultLinks.forEach(function (r) {
      evidenceIndexMap[r.eid] = { url: r.link, title: r.title || r.link, tier: r.tier || "" };
    });

    if (searchResultLinks.length) {
      searchSummaryText = searchResultLinks.map(function (r) {
        return "[" + r.eid + "][" + r.tier + "] \"" + r.title + "\" - " + r.link + "\n  Snippet: " + r.snippet + "\n  (from query: " + r.query + ")";
      }).join("\n\n");
    } else if (!cachedEvidence && env.SERPER_API_KEY) {
      searchSummaryText = "Web search ran but returned no results for this company/country combination.";
    }

    /* --- article full text --- */
    let articleText = cachedEvidence ? (cachedEvidence.articles || "No cached article text.") : "";
    if (!cachedEvidence) {
      const toFetch = searchResultLinks
        .filter(function (r) { return r.tier.indexOf("Tier 4") === -1; })
        .sort(function (a, b) {
          const rank = function (t) { return t.indexOf("Tier 1") !== -1 ? 0 : t.indexOf("Tier 2") !== -1 ? 1 : 2; };
          return rank(a.tier) - rank(b.tier);
        })
        .slice(0, 5);

      const fetchedBodies = [];
      const seenSnippets = new Set();

      for (const item of toFetch) {
        try {
          const jinaResp = await fetch("https://r.jina.ai/" + item.link, { method: "GET" });
          if (jinaResp.ok) {
            let text = await jinaResp.text();
            text = text.slice(0, 4000);
            const fingerprint = text.slice(0, 300).replace(/\s+/g, " ").trim();

            let dupNote = "";
            if (seenSnippets.has(fingerprint)) {
              dupNote = " [NOTE: opening content matches another fetched article - likely syndicated/duplicate coverage, weight accordingly]";
            } else {
              seenSnippets.add(fingerprint);
            }

            fetchedBodies.push(
              "SOURCE: [" + item.eid + "] " + item.link + " (" + item.tier + ")\n" +
              "FETCHED: " + new Date().toISOString().slice(0, 10) + dupNote + "\n" +
              "FULL TEXT:\n" + text
            );
          }
        } catch (ef) {}
      }

      articleText = fetchedBodies.length ? fetchedBodies.join("\n\n---\n\n") : "No full article text could be fetched.";
    }

    /* --- GLEIF --- */
    let gleifText = cachedEvidence ? (cachedEvidence.gleif || "No cached GLEIF data.") : "GLEIF lookup was not performed.";
    if (!cachedEvidence && companyName) {
      try {
        const gleifUrl = "https://api.gleif.org/api/v1/lei-records?filter[entity.legalName]=" +
          encodeURIComponent(companyName) + "&page[size]=5";
        const gleifResp = await fetch(gleifUrl, { headers: { "Accept": "application/vnd.api+json" } });
        if (gleifResp.ok) {
          const gleifData = await gleifResp.json();
          const records = gleifData.data || [];
          if (records.length) {
            gleifText = records.map(function (r) {
              const a = r.attributes || {};
              const e = a.entity || {};
              return "LEI: " + a.lei + " | Legal name: " + (e.legalName && e.legalName.name) +
                " | Jurisdiction: " + e.jurisdiction + " | Status: " + (e.status || "unknown") +
                " | Registration status: " + (a.registration && a.registration.status);
            }).join("\n");
          } else {
            gleifText = "No GLEIF Legal Entity Identifier record found for this company name. Note: many private " +
              "trading companies never register for an LEI (it's mainly used for entities in financial market " +
              "transactions) - absence here is NOT itself a red flag, just means this check found nothing either way.";
          }
        } else {
          gleifText = "GLEIF lookup failed (status " + gleifResp.status + ") - not evidence of anything, the check simply didn't run.";
        }
      } catch (eg) {
        gleifText = "GLEIF lookup failed to run: " + (eg && eg.message ? eg.message : "unknown error");
      }
    }

    /* --- cache --- */
    if (env.DILIGENCE_CACHE && cacheKey && !cachedEvidence) {
      try {
        await env.DILIGENCE_CACHE.put(cacheKey, JSON.stringify({
          timestamp: Date.now(),
          search: searchSummaryText,
          searchLinks: searchResultLinks,
          articles: articleText,
          gleif: gleifText,
          registryResult: registryResult,
          viesResult: viesResult
        }));
      } catch (ec) {}
    }

    /* --- identifiers taken from the uploaded documents --- */
    // These are stated for EVERY country, whether or not a registry lookup was
    // possible. In v13 they were only visible when a lookup ran, so for
    // countries without a machine-readable registry the model fell back to
    // whatever number it found on the open web - which is how a LinkedIn
    // profile's registration number ended up as a report's primary number.
    let identifierBlock;
    if (!docIdentifiers.length) {
      identifierBlock = "No registration or VAT number was extracted from uploaded documents " +
        "(either none were attached, or none appeared on a labelled line).";
    } else {
      identifierBlock =
        "The following identifiers were read out of the counterparty's OWN uploaded documents. " +
        "They are CLAIMS BY THE COUNTERPARTY, not verified facts - treat them exactly as you would treat a " +
        "statement on the company's own website. Their value is as the specific thing to be checked.\n" +
        "IMPORTANT: where the report needs to state 'the company's registration number', use the number below, " +
        "attributed to the document it came from. Do NOT substitute a registration number found elsewhere on the " +
        "web in preference to this one. If a number found elsewhere DIFFERS from the number below, that " +
        "discrepancy is itself a material finding and must be reported as a conflict, naming both numbers.\n" +
        docIdentifiers.map(function (d) {
          return "  - " + (d.type === "vat" ? "VAT number" : "Registration number") + ": " + d.raw +
            (d.normalized && d.normalized !== d.raw ? " (normalised: " + d.normalized + ")" : "") +
            " | source: document " + (d.docId || "?") + " line " + (d.line || "?") +
            " | validation: " + (d.validation || "none") +
            (d.ocrCorrected ? " | NOTE: OCR correction was applied to this number, so the digits are less reliable than usual" : "");
        }).join("\n");
    }

    /* --- evidence block --- */
    let sanctionsScreen;
    try { sanctionsScreen = await runSanctionsScreen(env, [companyName, keyPerson]); }
    catch (eS) { sanctionsScreen = { outcome: "not_available", note: "Sanctions screening threw an error." }; }

    // Early look for the page: sources, sanctions and registry result in about 20 s, before the AI writes anything.
    if (body.evidenceOnly === true) {
      __tm.evidenceMs = Date.now() - __t0; console.log("TIMING " + JSON.stringify(__tm));
      return json({
        evidencePreview: {
          sources: Object.keys(evidenceIndexMap).map(function (k) { var v = evidenceIndexMap[k]; return { id: k, url: v.url || "", title: v.title || "", tier: v.tier || "" }; }),
          sanctions: { outcome: sanctionsScreen && sanctionsScreen.outcome || "not_available",
            checked: (sanctionsScreen && sanctionsScreen.results || []).length,
            candidates: (sanctionsScreen && sanctionsScreen.results || []).reduce(function (n, x) { return n + (x.matches ? x.matches.length : 0); }, 0) },
          registry: { outcome: registryResult ? registryResult.outcome : "not_attempted_no_identifier" }
        }
      });
    }

    const registryBlock =
      "OFFICIAL COMPANY REGISTRY CHECK (performed live by this Worker, or explicitly not performed - read the OUTCOME):\n" +
      (registryEid ? "EVIDENCE ID: [" + registryEid + "]\n" : "") +
      registryEvidenceText(registryResult, countryEntry) + "\n\n" +
      "EU VAT (VIES) CHECK - official European Commission service:\n" +
      (viesEid ? "EVIDENCE ID: [" + viesEid + "]\n" : "") +
      viesEvidenceText(viesResult);

    const evidenceBlock =
      "IDENTIFIERS CLAIMED IN THE COUNTERPARTY'S OWN UPLOADED DOCUMENTS:\n" + identifierBlock + "\n\n" +
      "SANCTIONS & REGISTRY REFERENCE LINKS:\n" + manualLinkNote + "\n\n" +
      "AUTOMATIC SANCTIONS NAME SCREENING (performed by this Worker against stored copies of the official lists):\n" + sanctionsEvidenceText(sanctionsScreen) + "\n\n" +
      registryBlock + "\n\n" +
      "GLEIF LEGAL ENTITY IDENTIFIER CHECK (free, live, automated - api.gleif.org):\n" + gleifText + "\n\n" +
      "WEB SEARCH RESULTS (Serper.dev, tagged by estimated source confidence tier and by an evidence ID like [E3]):\n" + searchSummaryText + "\n\n" +
      "FULL ARTICLE TEXT (fetched via Jina Reader for the highest-confidence results above, tagged with the same evidence IDs):\n" + articleText;

    const fullPrompt = prompt +
      "\n\n=====================================\nPRE-GATHERED EVIDENCE (this is all the evidence available - " +
      "base your findings only on what appears below, per the verification rules above):\n" +
      evidenceBlock +
      "\n=====================================\n\n" +
      REGISTRY_WORDING_RULES + "\n" + SANCTIONS_SCREEN_RULES + "\n" +
      SELF_PUBLISHED_RULE + "\n" +
      "EVIDENCE CITATION RULE: each source above is tagged with an ID like [E1], [E2], etc. Whenever a specific " +
      "finding, red flag, conflict, or note is grounded in one of these sources, include its ID directly in your " +
      "text (e.g. 'Registered address does not match company filings [E3].'). Only cite IDs that actually appear " +
      "above - never invent one. If a statement is general reasoning rather than something a specific source " +
      "supports (e.g. noting that missing information is itself worth flagging), do not attach an ID to it. " +
      "A finding may only be described as verified/confirmed if it cites a Tier 1 or Tier 2 source.\n\n" +
      "YOU MUST RESPOND WITH ONLY CLEAN VALID JSON. NO EXTRA TEXT BEFORE OR AFTER. NO MARKDOWN CODE FENCES. " +
      "NO REPETITION OF THIS PROMPT IN YOUR ANSWER. Follow exactly the JSON structure specified above. " +
      "KEEP THE RESPONSE SIZE PREDICTABLE: executiveSummary max 200 words. Limit redFlags to the 8 most " +
      "important. Limit each person's evidence trail / notes to 2 sentences. Do not repeat the same " +
      "information in multiple fields. It is far better to be concise and complete than to run out of " +
      "space partway through - never leave the JSON object unfinished.";

    try {
      __tm.evidenceMs = Date.now() - __t0; __tm.promptChars = fullPrompt.length;
      const response = await callMistral(env, fullPrompt, 8000, 0.2);
      __tm.mainAiMs = Date.now() - __t0 - __tm.evidenceMs;

      if (!response.ok) {
        const errText = await response.text().catch(function () { return ""; });
        return json({ error: "AI service error", status: response.status, detail: errText.slice(0, 900) }, response.status);
      }

      let data = await response.json();
      let choice = data.choices && data.choices[0];
      if (choice && choice.finish_reason && choice.finish_reason !== "stop" && (Date.now() - __t0) < 120000) {
        // cut off early enough that a second try fits in the time budget: try once more
        const retry = await callMistral(env, fullPrompt, 8000, 0.2);
        if (retry.ok) {
          const d2 = await retry.json();
          if (d2.choices && d2.choices[0]) { data = d2; choice = d2.choices[0]; }
        }
      }
      let text = cleanModelText(choice && choice.message && choice.message.content);

      if (choice && choice.finish_reason && choice.finish_reason !== "stop") {
        return json({
          error: "truncated",
          message: "The AI's response was cut off before it finished (finish_reason: " + choice.finish_reason +
            "). This usually means there was too much evidence/detail for it to fit in one response. Try again, " +
            "or narrow the request (fewer sectors selected, shorter additional notes).",
          partialText: text.slice(0, 500)
        }, 200);
      }

      let reportObj = parseJSONMaybe(text);

      if (reportObj && typeof reportObj === "object") {
        reportObj.evidenceIndex = evidenceIndexMap;
        reportObj.workerVersion = WORKER_VERSION;
        reportObj.registryCheck = {
          country: companyCountry,
          resolvedCountry: countryEntry ? countryEntry.id : null,
          capability: countryEntry ? countryEntry.capability : "unknown",
          outcome: registryResult ? registryResult.outcome : "not_attempted_no_identifier",
          url: registryResult ? registryResult.url : null,
          identifierUsed: registryResult ? registryResult.identifierUsed : null,
          fields: registryResult ? registryResult.fields : null,
          note: registryResult ? registryResult.note : null,
          manualLink: countryEntry ? countryEntry.link : null,
          evidenceId: registryEid
        };
        reportObj.sourceExclusions = {
          socialMediaResultsExcluded: socialExcludedCount,
          note: "Social media results are removed before analysis and are never used as evidence."
        };
        reportObj.documentIdentifiers = docIdentifiers.map(function (d) {
          return { type: d.type, raw: d.raw, normalized: d.normalized, docId: d.docId, line: d.line, validation: d.validation };
        });
        reportObj.sanctionsScreening = {
          outcome: sanctionsScreen ? sanctionsScreen.outcome : "not_available",
          listsCopyBuilt: sanctionsScreen ? sanctionsScreen.built : null,
          results: sanctionsScreen && sanctionsScreen.results ? sanctionsScreen.results : [],
          note: sanctionsScreen ? sanctionsScreen.note : null,
          caveat: "Name screening only. Not a clearance. Final check must use the official lists."
        };
        reportObj.vatCheck = {
          outcome: viesResult ? viesResult.outcome : "not_attempted",
          vat: viesResult && viesResult.countryCode ? (viesResult.countryCode + viesResult.vatNumber) : null,
          name: viesResult ? viesResult.name : null,
          note: viesResult ? viesResult.note : null,
          evidenceId: viesEid
        };

        try {
          const auditPrompt =
            "You are an independent auditor. Below is (1) a due-diligence report and (2) the evidence it was " +
            "supposed to be based on. Your ONLY job is to check whether each specific factual claim in the report " +
            "is actually supported by the evidence. Do not add new findings, do not re-score, do not repeat the " +
            "report. List ONLY claims that are NOT supported by the evidence, or that overstate what the evidence " +
            "actually shows (e.g. the report says 'verified' but the evidence only contains an unconfirmed claim). " +
            "If a claim already correctly says 'not_found' or 'unverified', that is NOT an error - do not flag " +
            "honest uncertainty as a problem, only flag overconfident or fabricated claims. Pay particular " +
            "attention to whether the report has turned 'the registry could not be checked' into 'the company was " +
            "not found', or has treated the company's own website/social media/press releases as verification.\n\n" +
            "EVIDENCE PROVIDED:\n" + evidenceBlock + "\n\n" +
            "REPORT TO AUDIT:\n" + JSON.stringify(reportObj) + "\n\n" +
            "Respond ONLY with valid JSON, no markdown, no preamble, in exactly this structure:\n" +
            "{ \"unsupportedClaims\": [ { \"location\": \"<e.g. redFlags[1], company.registrationStatus, people[0].notes>\", " +
            "\"claim\": \"<short quote or paraphrase of the specific claim>\", \"issue\": \"<why this is not supported by the evidence>\" } ] }\n" +
            "If you find no issues, return { \"unsupportedClaims\": [] }.";

          const __ta = Date.now();
          if (body.deferAudit === true && env.DILIGENCE_CACHE) {
            // Report goes out now; the page asks for the check separately (mode "audit").
            const auditId = crypto.randomUUID();
            await env.DILIGENCE_CACHE.put("audit:" + auditId, auditPrompt, { expirationTtl: 3600 });
            reportObj.selfCheck = { performed: false, pending: true, auditId: auditId };
          } else {
            reportObj.selfCheck = await runAuditCall(env, auditPrompt, false);
          }
          __tm.auditAiMs = Date.now() - __ta;
        } catch (auditErr) {
          reportObj.selfCheck = { performed: false, note: "Verification pass failed to run: " + (auditErr && auditErr.message ? auditErr.message : "unknown error") };
        }

        text = JSON.stringify(reportObj);
      }

      __tm.totalMs = Date.now() - __t0; console.log("TIMING " + JSON.stringify(__tm));
      return json({ content: [{ type: "text", text: text }] });
    } catch (err) {
      return json({ error: "Request failed", message: err.message }, 502);
    }
  }
};
