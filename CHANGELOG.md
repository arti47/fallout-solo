# Changelog

## 2026-12-10 — first-user sweep

A newcomer's pass over the whole app on a phone, finding controls only by their visible words.
Full report with screenshots: [`docs/sweep-2026-12-10.md`](docs/sweep-2026-12-10.md).

### Fixed

- **About a third of one-tap characters started with no quest.** The Goal was looked up with the
  die rolled *inside* a `find()` predicate, so it re-rolled for every row and a match was a
  coincidence; players saw "Your quest: Unknown Goal". The same mistake hit the Vault experiment
  twice. All three now use one `rollOn()` helper. Measured: 0 placeholders in 100 starts, was ~36.
- **"Build your own Dweller" could not be finished.** Stage 3 asks you to "select exactly 2 Tag
  Skills", and the control was a 16×16 button with no label and nothing drawn in it until it was
  already on. It now says what it does, at a fingertip size, and tapping a third tag explains the
  limit instead of doing nothing.
- **Pressing Back could cost you your character.** It landed on Vault-Tec Registration, which
  offered "Play now — roll everything for me" with a save already present. `/creation` now sends
  you back to your game; starting over is Data → Save & Settings → Hard Reset.
- **Creation was unusable at 200% text** — the stage's controls ended up below the fold with no way
  to scroll to them. The page scrolls now instead of an inner pane.
- **A tutorial tip floated over the page and swallowed taps** on whatever sat beneath it; Hard
  Reset was unreachable until the tip was dismissed. It now sits in the page flow.
- **Escape now closes dialogs**, which are marked `aria-modal`.
- Accessible names and 44px targets for the Tag toggles, both sets of creation steppers, the
  Skill Test's Difficulty steppers, Stage 6's four dice-reroll buttons and both toast dismissals.
- Both `<select>`s in the Skill Test had visible labels that were not associated with them, so a
  screen reader announced only "combo box".
- Fingertip-sized targets on the Data generators, the Journal filters, the save/reset row and the
  combat log and weapon rows; the Data toggle row no longer clips off the right edge.
- Heading order on the Round tab (`h2` → `h4` jump).
- "Try Your Luck" was two copies of one control with two different descriptions; now one component.
- Wording: the intro dialog is headed "Your story begins" rather than "SYSTEM ALERT"; "Inv" → "Gear";
  "SYS.MGMT (SAVE DATA)" → "Save & Settings"; both map grids explain their "X" squares; the story
  block points at the Director instead of giving a competing first move; "Previous" is absent on
  Stage 1 rather than greyed out; "Next Step" now says what is missing instead of refusing in a
  pop-up.

### Tests

- New UX tasks `build-your-own` and `keep-my-dweller`; `create.quest` moved from `manual` to
  `checked` with a referee check against the book's Goal and Blocker tables, plus a mutant.
- Rules coverage: **35 of 41 checked, 0 unexercised, 0 gaps**. Mutants: 14.

### Known, not fixed

13 of the 190 runs in the 21-persona UX suite end "stuck" — the two personas that reload mid-task,
stranded by play-bots' static server answering a deep SPA path with a literal 404 instead of the
app's own fallback. Pre-existing, raises no finding, and does not happen in the real deployment.

### Open questions

Two spellings/wordings in the Main Quest Goal table need the owner's call — see the report.
