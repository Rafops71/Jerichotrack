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
