# Diligence session notes (12 Dec 2026)

Written so a fresh session can carry on with no memory of the conversation.
Rafael is not a developer: plain words, one question at a time, lettered options
with an explanation and an example for each (his standing preference).

## Where Diligence stands

- File: `Diligence.html` in this repo (v33). Live at
  https://rafops71.github.io/Jerichotrack/Diligence.html. Everything below is
  merged to `main` and live.
- ChatGPT's review (11 findings) is fully handled: all AI text is escaped on
  screen and in the PDF, evidence links are http/https only, score clamped,
  grey "INSUFFICIENT EVIDENCE" label when fewer than 3 sources, honest 3-step
  progress, per-document "pages read" warning, "Clear all history" button,
  `check_failed` status, stricter validation, plainer wording.
- The code-review council (6 specialists) found more; the clear-cut bugs are
  fixed (person sanctions hit shown as a flag, "inactive" no longer green, IBAN
  with SWIFT on the same line, missing score, honest error text, safe history
  load/save, https-only Worker address, noopener links, no overlapping runs,
  old saved reports with empty entries no longer crash).
- Robot: Diligence now has its own checklist `tests/diligence-checklist.js` and
  `tests/diligence-core.spec.js` (8 checks, all pass). Run with
  `node scripts/run-robot.js diligence`. Full run: companion 46/50, desktop
  55/57 (DeskItem04 fails only because this container blocks goldpricez.com),
  Diligence 8/8.

## Decisions Rafael made today

- Text from attached documents going to the AI: **leave the screen as it is** (no notice).
- Outside scripts (pdf.js, OCR) without integrity check: **leave as is**.
- Counterparty-document risks (wrong registry number, planted instructions):
  **write a Worker change note** -> `DILIGENCE-WORKER-CHANGE-REQUEST.md`.
- Merged everything to `main` (his approval each time).

## The live test and the current blocker

- The Diligence Worker is `https://empty-truth-3fb0.rafael-e.workers.dev`
  (confirmed: Rafael saved it in the page and it reached the AI provider).
- A real search failed: Worker returned 403 from **Mistral**:
  `tier_not_allowed - This model is not available in your subscription tier`.
  So the Worker asks Mistral for a model his free account may not use.
- The Worker's code is NOT in this repo and I could not read it (Cloudflare API
  from this container returned an auth-format error). The fix needs the Worker's
  model name changed, or a different provider.
- Small page fix still to do (not yet made): the error ending "Check that your
  Worker URL is correct and the Worker is deployed" is shown for every failure,
  including this one where the address was right. It should only appear for real
  address/network problems. Wording only, `Diligence.html` near the "Request failed:" text.

## Provider research (checked 12 Dec 2026)

- **Groq free cut:** Rafael received an email from Groq confirming the cut
  (blog says about 10 requests/min and 100/day from 14 Dec 2026). Treat as real.
  Official Groq pages show 30 RPM, 1K RPD, 8K tokens/min, 200K tokens/day for
  openai/gpt-oss-120b and no notice. The 8K tokens/min cap likely already blocks
  Diligence's big prompts (my estimate, unverified). Companion's Intake runs on
  Groq (`openai/gpt-oss-120b`), 100 requests/day is probably fine for it.
- **Mistral:** official docs say Free mode has NO API usage (402 error); no
  per-model free list. His 403 suggests an older plan. Free API looks to be ending.
- **Google Gemini:** free Flash models, but free-tier prompts are used to improve
  Google's products (concern: customer documents); EU/Belgium availability not stated.
- **Cloudflare Workers AI:** 10,000 neurons/day free, same account as his
  Workers, lists @cf/openai/gpt-oss-120b. Cost per Diligence run in neurons is
  unknown; probably only a few runs a day.
- Cerebras: reportedly no permanent free tier since 16 Jul 2026. OpenRouter
  free models: 50 requests/day.
- His rule (HANDOVER.md): free tier everywhere, do not propose the Claude API.
  Spending money is his call.

## Pending question for Rafael (he is mid-way through it)

How to fix Diligence's AI provider:
A. Cloudflare Workers AI (free, same account, no new key; small daily limit; I
   would write the new Worker code, he pastes it in Cloudflare).
B. Pay Mistral a small prepaid amount (reliable, costs money).
C. Google Gemini free (roomy, but document text used to improve Google products).
D. Pause Diligence.
My pick: A, with B as fallback.

He asked for the **Decision Council** plugin (now installed) to weigh these.
Next step: run it (`decision-council:convene`) on the four options above with the
research in this file, then report the verdict in plain words. I earlier skipped
his request for "the council" and used my own research instead; he noticed. Do
not skip it again.

## Other open items

- Not done: the 2 robot checks that only simulate Worker answers; tidy-ups from
  the architecture review (one history-save helper exists now; status vocabulary
  and country tables are still duplicated).
- Phone layout of Diligence: page scrolls sideways at 390px wide, 61 pieces of
  text under 11px, some small tap targets, results appear below the long form.
  Proposed (not approved): jump to results when done, summary shows red-flag
  count and sources found, and a "not checked: sanctions" line, PDF
  "what this report did not check" box. Rafael has not chosen.
- CLAUDE.md still says "46 of 50"; Diligence adds a third checklist (8 items).

---

## UPDATE 12 Dec 2026 (late) - provider switch, where things stand

**Blocker found:** Mistral free accounts have NO API use any more (403 tier_not_allowed / 402 code 2314 / 429 with limit 0). Not a bug in Diligence. Paying Mistral was NOT chosen (Rafael: free, no credit card only).

**Councils:** Decision Council ran twice. Lesson: I first gave it my own options instead of asking for ITS ideas, and invented "Europe" and "no training on prompts" requirements Rafael never had. Rafael does NOT care about data retention (his own tool for checking potential clients, no secrets). Do not raise privacy/retention again, do not warn him about pasting keys, show keys in full.
ChatGPT/DeepSeek/Grok were also consulted; none found a fully verified free option. Verified from official pages: Cloudflare Workers AI 10,000 free neurons/day (about 3-5 Diligence searches/day with gpt-oss-120b); Gemini free (limits only visible in his Google account, "not guaranteed"); EXAONE (LG) free API.

**Chosen path:** Worker tries EXAONE first, then Cloudflare Workers AI (binding named `AI`), then Mistral (only if key present).
- File: `diligence-worker-v14-exaone.js` (full Worker, on branch `claude/vigilant-hypatia-zwdjd0`, NOT merged). Only `callMistral(env, ...)` changed plus request checks and "AI service error" wording. Syntax-checked; tested with fake services only.
- EXAONE facts (docs.exaone.ai, checked): endpoint `https://api.exaone.ai/v1/chat/completions`, model `k-exaone`, OpenAI-compatible, 1,048,576 token context, ALWAYS reasons: default `reasoning_effort` is max and burned all 8000 tokens with empty answer in 162 s on a 9.6K-token test; with `reasoning_effort: "low"` it answered correctly in 8.6 s. Worker now sends `reasoning_effort:"low"` to EXAONE. Real limits seen in response headers: 1 request/second, 60/min, 86,400/day. Token limits not published. Terms: non-commercial use only; LG may train on inputs by default; LG can end the model any time ("technical validation model"). Rafael accepts all this.
- Rafael created a free EXAONE key (he pasted it in chat; NOT stored in the repo). He deployed the new Worker code (pasted from the copy-button artifact https://claude.ai/artifact/Td5sKfr2d7WjuevBGGysKW, built from the saved file) and added secret `EXAONE_API_KEY` (first typo `EXAONE_API_KE`, he fixed it). He was about to run his first real search.
- NOT yet done: optional AI binding named `AI` (Cloudflare fallback) - not confirmed added.

**Next steps:**
1. Wait for his search result (screenshot of banner or error text). Expected checks: report appears; grey "Insufficient evidence" when few sources; "Check Failed"/"Not Checked" labels; no empty-answer / "cut off" errors (EXAONE reasoning may eat max_tokens: if "truncated" appears, lower reasoning or raise max_tokens).
2. If EXAONE misbehaves or limits bite, add the Cloudflare `AI` binding (Settings > Bindings) or try Gemini free.
3. Page change on the branch (not merged): `Diligence.html` now says "no permission or credit" for 402/403 and only says "check Worker URL" when the Worker is unreachable (robot diligence 8/8). Needs his approval to merge to main.
4. Not yet approved/offered: phone-layout/summary improvements, 2 more robot checks, updating CLAUDE.md/ROBOT.md for Diligence checklist, merging this notes file to main.
5. Worker code still is not in the repo's main; the copy on the branch is the source of truth.

## UPDATE 13 Dec 2026 - automatic sanctions screening (built, live on the Worker, branch only)

What it is: the Worker now compares the company name (and the key person's name, if given) with stored copies of the
four official lists (OFAC SDN+ALT, UN consolidated, UK FCDO, EU full list). Names only. It never says "cleared".
- Source files (all verified keyless twice, 13 Dec): OFAC `sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.CSV` and `ALT.CSV`;
  UN `scsanctions.un.org/resources/xml/en/consolidated.xml`; UK `sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.xml`
  (the old OFSI list closed 28 Jan 2026); EU `webgate.ec.europa.eu/fsd/fsf/public/files/xmlFullSanctionsList_1_1/content?token=dG9rZW4tMjAxNw`
  (the token is a fixed value, not an official guarantee - it could change).
- Why stored copies: Worker is on the Cloudflare FREE plan (10 ms CPU per request), so the 56 MB of XML cannot be read per search.
- Build: `scripts/build-sanctions-index.mjs <downloads> <out>` (33,561 entries -> 256 buckets, 27 MB, largest piece 292 KB);
  upload: `scripts/upload-sanctions-index.mjs <out> <accountId> <kvNamespaceId>` (KV keys `sanc:b0..b255`, `sanc:meta`);
  matcher: `scripts/sanctions-match.mjs` (same logic copied into the Worker).
- THE COPY GOES STALE. Built 13 Dec 2026. Not refreshed automatically yet. The report states the copy date.
- Live tests (13 Dec): Rosneft -> possible_match (OFAC 17022, UK RUS3064) worded as name similarity; Marks & Spencer -> no_name_match,
  worded "not a clearance"; Tesco + person "Vladimir Putin" -> company clean, person flagged separately. No forbidden phrases.
- Known limits: exact word match only (misspellings / transliterations can be missed); common-name people produce noise; searches still take 2-5 min.

## Council findings 13 Dec (3 engineers, debated, then tested)
- Cloudflare Workers AI: tested live. gemma-4 overclaimed ("verified" on web evidence) and ignored the report format -> rejected.
  GLM-4.7-Flash followed the format, no overclaiming -> now the Cloudflare backup. EXAONE stays primary.
- Cloudflare free plan = 10 ms CPU: explains intermittent "exceeded CPU" failures; occasional overruns tolerated, repeated ones killed.
- Other verified items not yet built: RDAP domain age (rdap.org), crt.sh first-certificate date, UK Gazette insolvency feed
  (thegazette.co.uk/all-notices/notice/data.json), ICIJ Offshore Leaks reconcile API (POST form `queries`), Norway Brreg, Czech ARES (GET/POST works).
- Not trusted: any fixed "20 reports a day" number, Gemini free limits (only visible in his AI Studio account), NVIDIA free tier.
