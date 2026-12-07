# JerichoTrack — STATE

The notes file. Saved at 200,000 used tokens, and whenever something below changes.
Companion to `WHERE-WE-STAND.md` (what the app is) and `CLAUDE.md` (how we work).

## Memory rules Rafael gave (7 Dec 2026)

The earlier 5-point version of this rule is cancelled. Only these three count.

1. Never ask him to type `/compact`. Squeezing memory is automatic.
2. At 200,000 used tokens: save notes into this file, commit, push to the working branch.
   Notes = his rules, decisions, the to-do list, things put aside, things waiting for him.
3. The automatic squeeze should happen at 250,000. Set it; do not ask him about it.
   **Done:** `.claude/settings.json` sets `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=25.5`
   (25.5% of the 980,000 window = ~249,900). It applies from the next session start in
   this repo; the environment-level variable is refused by the server, the settings file
   is the way that works. Was 901,600 by default. Check with `get_session` →
   `autocompact_state.threshold`.

## Standing rules from him

- Never act autonomously, never start things he did not ask for, never lie, always the truth.
- No theoretical advice. Only provable, workable things.
- One password if a password is ever needed — his decision, not mine. **Never override his
  choices about access or privacy without asking.**
- Only JerichoTrack conversations. Do not reach into other projects.
- Toddler explanations. Babysteps. One question at a time, or none.

## Decisions already made

- Commissions are **out** of this app, data wiped. Comm agreement (broker docs) stays.
- Financials are off the first page.
- Landscape only on iPad/iPhone. Portrait clipping is known and deliberately not fixed.
- GitHub Pages serves `main` → merging to main **is** the deploy.
- Live URL: https://rafops71.github.io/Jerichotrack/

## Waiting on Rafael

- Orchestration: full five-layer copy, or the two-habit version? (unanswered)
- Create an empty public GitHub repo named `jericho-site`, then say go.
- Desktop checklist item 47: type a wrong password, confirm nothing is readable. Needs a person.

## Waiting on me

- Re-check four niggles from 12/10: leads not showing on phone, dictation in Brave,
  database rules unchecked, robot unsure of contact names.

## Danger

- Branch `claude/festive-hypatia-qfubv6` merged as-is would delete ~1500 lines:
  12 test files, `tests/helpers/desktop.js`, `CLAUDE.md`, `firebase.emulator.json`.
  **Merge `main` into it first.**
