# Jericho website — state file

Working notes for this branch (`claude/festive-hypatia-qfubv6`). Saved so the
work survives a memory squeeze. Last saved 7 Dec 2026 at ~163k used tokens.

## Rules Rafael gave me (absolute)

- **No Incoterms** anywhere on the site.
- **No technical detail on any material** — no grades, no specifications.
- **No assay references, no purity percentages**, shown or mentioned.
- **The network is never exposed.** Routes, nodes, sources and ports shown must
  be the ordinary publicly-known industry ones. Regions and continents only;
  never a port, never a counterparty.
- **No invented Jericho statistics.** No tonnes, shipments, suppliers, buyers,
  countries served, years of experience, transaction value. None exist verified.
- **Dubai is the only location the site may name.** I once invented "Antwerp"
  from his email domain and put it on a public page. Never again.
- **Jericho does not provide services or logistics.** Removed 5 Oct.
- **A blank beats a guess.** No fact supplied → show nothing or a placeholder.
- **Talk to him in plain language.** Short questions with multiple-choice
  answers. He is not a developer. Long technical questions do not work.
- **Do not append unrequested advice.** He asked me to stop doing that.
- **Memory rule (7 Dec, replaces the earlier one):** never ask him to type /compact; at 200,000 used tokens save notes into this file, commit and push; automatic squeeze should happen at 250,000 (set via `.claude/settings.json`, do not ask him about it).
  200k used tokens; report in toddler language, one short line.

## What the site is

One file, `site/film.html`. No build step, matching the three internal apps.
Cinematic, scroll-driven, built from **his own AI-generated video and photos**
— not 3D animation, not code-drawn graphics. All-white backgrounds. Opens with
his Jericho brand film, scrubbed by scroll. English now, Spanish later.

Audience: trading houses and brokers who already know Jericho and are checking
it is a real firm. Peers, not prospects. The site removes doubt; it is not lead
generation.

## Decisions made

- All white, everywhere. He reversed an earlier "white pages, black film" choice.
- Four commodity groups: energy, ferrous, non-ferrous, critical materials.
- His opening video goes first, scroll-scrubbed.
- Nine verified world-trade figures, small and unobtrusive, never about Jericho.
- Video must be re-encoded all-keyframe (`-g 1`) for smooth scrubbing.
- Text sits in solid white panels over the footage, never as a wash over it,
  and never white text on a bright image.
- `PRODUCT.md` is the website's only source of facts. Platform and CRM
  handovers describe *software*, never Jericho's offering.

## Why things went wrong before (root cause, found 5 Oct)

"Services & Logistics" reached the public site from the CRM's own commodity
picker at `index.html:1210`, which is a **tagging list for finding people** —
its code comment says "so a freight forwarder is findable the same way". The
handover copied the list but not the comment, and I read the handover as a list
of what Jericho sells.

The deeper cause: **sessions with several repos attached at once.** One session
had five of his repos loaded. One session, one repo, from now on.

## Repos (checked 5 Oct)

| Repo | Visibility | What |
|---|---|---|
| `Jerichotrack` | **public** | CRM + Companion + Diligence + this website |
| `Platform` | public | Separate product. Supabase. Newer and far more complete. |
| `Video` | public | His vids/pix |
| `Emailclient`, `JLINK`, `Jarvis` | private | Unrelated |

- `Platform` was never mixed into Jerichotrack. An old `platform/` folder did
  exist here; **he deleted it himself** on 24 Aug (`34a11e0`). Nothing to
  recover, nothing to merge.
- Archived the "Jericho Platform development" session; it wrote nothing.

## To do

1. **The design.** Six attempts rejected. Agreed remedy: show him **six real
   brand looks** (Apple, Stripe, BMW …) applied to his own content, so he can
   point at one instead of answering questions he cannot picture. The
   `awesome-design-md` skill does this. **This is the next build and it
   unblocks everything.**
2. **Separate the website into its own repo** — the thing he was annoyed I
   hadn't done yet. See blockers below.
3. Delete `site/index.html` (the first version he called garbage) and
   `site/directions.html` (scratch board).
4. Remove the temporary `#fitBtn` video shape toggle once he picks fill vs whole.
5. Spanish version.
6. Real contact email, phone, address — all placeholders now.

## Waiting on him

- **Create an empty public repo `jericho-site`** at github.com/new, no README.
  I cannot create it: GitHub returned `403 Resource not accessible by
  integration`. Repo creation is not a permission the Claude GitHub App holds.
- **Fill or whole?** Does the opening video fill the screen (edges cropped) or
  show the whole frame (white bars)?
- Whether to make `Jerichotrack` **private**. It is public right now, so the
  CRM's source is world-readable. The data is in Firestore, not the file.
- Whether to archive the five-repo "Install skills" session.

## Blocked

- Creating a GitHub repo — needs him (above).
- Splitting `site/` out locally — this session's auto-mode check refused it,
  flagged "Create Public Surface". Clears with allow rules in
  `.claude/settings.json`, or his approval at the prompt.

## Parked

- The ship video (aerial / below-waterline / bow-through-foam). He tabled it.
  It would sit between *What we handle* and the globe.
- `site/directions.html` — six rendered visual directions, kept as reference.

## Not live

The website is on `claude/festive-hypatia-qfubv6`, **15 commits ahead of
`main`**. GitHub Pages serves `main`, so merging to `main` is the deploy.
Nothing is published yet, deliberately.

## Facts

`GLOBAL-TRADE-FACTS-RESEARCH.md` — verified world-trade figures with sources,
reference years and status marks. These describe the **world market, never
Jericho**. Two figures from a search summary and one growth rate from DeepSeek
were wrong and were corrected at source.
