# JERICHO COMPANION — SESSION STATE

Working notes for the Claude session. Rolling file: overwrite, keep it current.
The long-form project handover is `HANDOVER.md`. This file is the short
operational memory — rules, decisions, to-do, parked, waiting.

**Branch:** `claude/zen-hamilton-k8czrq` · **Last saved:** 7 December 2026

> This repository is **public**. No keys, passwords or tokens in this file —
> name where a secret lives, never its value.

---

## Rules Rafael has given

**Memory rules (7 Dec 2026, same as his Platform project)**
1. Never ask him to type `/compact`. Squeezing memory is automatic.
2. At 200,000 used tokens: save notes into this file, commit, push to the
   working branch. Notes = his rules, decisions, the to-do list, things parked,
   things waiting on him.
3. He believed the automatic squeeze happens at 250,000. It does not — see
   "Autocompact" below.
4. If an hourly check exists, it reads used tokens and does step 2 when needed.
5. Report in toddler language, one short line.

**Standing rules (from HANDOVER.md, still live)**
- He is not a developer. Plain words, no jargon. Correct him when he is wrong —
  he asked for this explicitly.
- Deliver complete files only. He cannot apply partial diffs.
- Version in both the filename and an internal comment.
- Cloudflare Worker code: paste as plain text in chat, never as a link.
- Propose the approach and get sign-off before writing production code.
- Never claim "verified/tested/confirmed" without naming the exact check run.
- No self-critique AI layer in Companion until base extraction is proven.
- Preferred look: bright blue / white / pastel.

---

## Autocompact — the real numbers

Checked 7 December 2026 with `get_session` and the container environment.

| | |
|---|---|
| Threshold where the squeeze fires | **901,600 tokens** |
| Window it measures against | 980,000 |
| Set by | `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=92` (92% of the window) |
| Source reported | `model-default`, `enforced: true` |
| Used at time of writing | 166,984 |

**It cannot be set per project.** The only lever is a session-wide environment
variable, and this session runs on the **Default** environment, which applies to
*all* of Rafael's projects, not this one. Changing it there would change every
project he has, and would only take effect in a new session. Not done — he asked
for a per-project setting, and that does not exist.

Consequence: the 200,000 save point arrives long before any squeeze, which is
the safe order. No hourly trigger was created — the token count only grows while
the session is working, so an idle wake-up would read the same number and cost
money for nothing. The count is checked during work instead.

---

## Where the project stands

**Intake works end to end.** This was the one thing blocking the feature and it
is finished and proven on real text, in the real app, through the real worker.

- Cloudflare worker `jericho-ai-inbox` — **v3-groq** live, model
  `openai/gpt-oss-120b` (held in the `AI_MODEL` variable, not in code).
- Variables on it: `AI_MODEL`, `GROQ_API_KEY`, `INGEST_AUTH_KEY`.
  `MISTRAL_API_KEY` was deleted on 24 September once Groq was proven.
- Worker address: `https://jericho-ai-inbox.rafael-e.workers.dev`
- The Intake password is the `INGEST_AUTH_KEY` secret on that worker. Its value
  is not recorded here or anywhere in this repository; Cloudflare will not
  reveal it either. If it is lost, set a new one and re-enter it in the app.
- App live at **v23**, everything merged to `main`.
- Rollback point for the worker: `worker/intake-worker-v1-deployed-backup.js`
  (the Mistral code that ran before Groq; Cloudflare keeps no copy of an
  overwritten worker). Rolling back to it also means restoring a Mistral key.

**Four bugs found by running it, all fixed:** dead Done/Delete buttons on
AI-created items; a CIF destination filed as the origin; facts carried between
paragraphs; blank due dates because the model was never told today's date.

**The finding that matters most:** the model is not repeatable. Same text, same
minute, about one run in ten differs. The review-and-edit screen is therefore
load-bearing. **The Confirm gate must never be weakened or bypassed.**

---

## To do — open items

- **Leads have nowhere to live in Companion.** You can add one; no screen lists
  it. Invisible on the phone until the desktop is opened. Agreed that Search is
  probably where leads become visible; still undecided whether they get a screen
  of their own.
- **Dictation fails silently in Brave.** Brave disables the Web Speech API's
  results, so the app believes dictation is available and nothing comes back.
  Rafael uses Brave on his laptop. The app should detect this and name Safari or
  Chrome.
- **Firestore security rules never verified.** Unknown whether the "must be
  signed in" rule was ever applied to `jericho-operation`. The public Firebase
  config is normal and not a leak; the rules are what actually protect the data.
- **Name matching not built.** Sending existing lead and company names with the
  text would let the worker resolve a mangled name to someone he has met.
- **UTC vs Belgium.** The worker takes "today" in UTC. Between about 01:00 and
  02:00 local, "tomorrow" would land a day early. Harmless for named dates.
- **Manual add for broker quotes and comms log.** Today only Intake can create
  them; there is no button to record one by hand.
- **Dictation last-chunk bug not fixed.** Could not be reproduced from the code;
  only the give-up timer was lengthened. Need from Rafael: what exactly is lost.

## Parked — agreed, not started

- **Search** across leads, follow-ups, deals and notes, grouped by kind.
- **Dictation language picker** (he works in English, Spanish and French). The
  likelier win is extending `DICTATION_DICTIONARY` with his real mis-hearings.
- **Look and feel** — settings screen with colour sliders and three layouts.
  Largest item on the list; amounts to a redesign. Show mock-ups and get
  sign-off before any code.

## Waiting on Rafael

- Which of the open items to take next.
- Examples of dictation mis-hearings: what he said versus what appeared.
- Whether leads get their own screen or live inside Search.
- `empty-truth-3fb0` — the other Cloudflare worker. Contents still unknown.

---

## Gotchas

- Groq retires model names at short notice. `AI_MODEL` is a variable for that
  reason. Check the provider's live model list, never a remembered name.
- Groq free tier rate-limits after roughly six calls in quick succession. The
  worker handles it with a readable message and one retry.
- The robot test system drives Chromium, not Safari. Safari-only bugs will not
  appear.
- Network access for a cloud session is fixed at session start and lives in the
  environment settings, not in Settings → Capabilities.
- Driving the live app writes to the real Firestore **only** if Confirm & Save
  is pressed. Never press it in a test run.
