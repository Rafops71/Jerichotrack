# JerichoTrack — state notes

Saved notes so nothing is lost when the chat memory is squeezed.
Update this file when used tokens reach 200,000, then commit and push it.

## Memory rule (7 Dec 2026) — replaces the earlier "5 points + hourly check" rule
1. Never ask Rafael to type /compact. Squeezing memory is automatic.
2. At 200,000 used tokens: save notes here (his rules, decisions, to-do list,
   things put aside for later, things waiting for him), commit and push.
3. The automatic squeeze should happen at 250,000. DONE 7 Dec: `autoCompactWindow: 250000` set in ~/.claude/settings.json (this container only; a fresh container needs it set again).

## His rules
- Plain "toddler talk", short, no jargon. One question at the end, or none.
- He decides: what the app does, how it looks (real choices), anything live,
  risky, expensive, or touching his data/password/customers.
- I decide and just report: code, tests, tooling, flakes, CI, cleanups.
- Merge when tests pass means merge, without asking again.
- Stuck or about to do a "bad idea" (e.g. rewrite a failing test): tell him and
  write a stand-alone second-opinion prompt (problem, my view, options, ask).
- Never claim "works" without running `node scripts/run-robot.js`.
- Never put his email in outside requests.

## Done
- Three home styles (Classic / Bento / Glass), colour sliders, status colours,
  14 changeable emoji. Merged to main (PRs #3, #4).
- Robot suite repaired: 46 of 50 passing (4 dictation items need a real mic).
- Design skills installed in all five repos.
- CLAUDE.md records the decision split.

## Waiting for him
- Pull `main` at home, tap the gear, try the three styles; report in plain words.

## Put aside
- Item 01 flakiness (apis.google.com block wording). Do NOT fix by stubbing:
  it breaks sign-in.
- Copy CLAUDE.md to the other three repos (offered, not taken up).

## To-do
- None assigned.
