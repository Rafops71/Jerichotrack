# JerichoTrack — STATE

The notes file. Saved at 200,000 used tokens, and whenever something below changes.
Companion to `WHERE-WE-STAND.md` (what the app is) and `CLAUDE.md` (how we work).

## Memory rules Rafael gave (7 Dec 2026)

1. Never ask him to type `/compact`. Squeezing memory is automatic.
2. At 200,000 used tokens: save notes into this file, commit, push to the working branch.
3. Automatic squeeze: checked with `get_session`. It fires at **901,600** tokens of a
   980,000 window. `source: model-default`, `enforced: true` — it is set by the model,
   not per project, so 250,000 cannot be set here.
4. If an hourly check exists, it reads used tokens and does step 2 when needed.
   (None exists right now. Not created — he did not ask for one.)
5. Report in toddler language, one short line.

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
