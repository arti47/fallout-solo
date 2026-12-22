# Changelog

## 2026-12-22 — the map shows your Dweller, not a placeholder

- **The Map tab was showing fixed text to every character who ever played.** The grid's centre
  square read "VAULT 13", the detail panel read "HOME: Vault 13", and selecting the Blocker square
  read "! ACTIVE QUEST: Clear out the Radroaches". Square 13 is right — it is the middle of the
  5x5 grid, where every Dweller's Vault sits — but the number on the door is rolled during
  creation, so a Dweller out of Vault 39 was told they lived in Vault 13. All three now come from
  the Dweller, and the Blocker line carries its description.
- **Character creation could leave you with nothing to tap.** On a landscape phone, Stage 4 is
  read-only — three vital cards — so Previous / Next Step is the only thing on it, and that row
  sat below the fold. It had been made sticky, but `position: sticky` anchors to the nearest
  scrolling ancestor and the creation wrapper was `min-h-screen` with `overflow-y-auto`: a
  min-height box grows to its content, so it never scrolled (the body did) and the pinned row had
  nowhere to pin. The card itself is now the thing that scrolls. Checked on all seven stages at
  four screen sizes: the way on is visible every time, without scrolling.
- **The floating tools covered that panel.** The Map pins its detail strip to the bottom of the
  page, exactly where the three buttons hover, and its text cannot be scrolled clear because they
  sit on top of the panel itself. On the Map they now dock into the strip above the tab bar, the
  same one small phones and large text use.

## 2026-12-21 — play bots v1.7.0, every check on

Upgraded the play bots from v1.3.1 to v1.7.0 and turned on everything it has: the book's own
maths, a picture of every screen, the learning curve, keyboard and voice players, interruptions,
and the rulebook's vocabulary. Details and measurements in
[`CLAUDE.MD`](CLAUDE.MD#play-bots-v170--every-check-turned-on--done).

### Fixed

- **The 3D dice crashed the physics engine on roughly one roll in four.** `IcosahedronGeometry`
  is not indexed, so `geo.index?.array || []` was always empty and every die's collision hull was
  built with 60 points and **no faces**; cannon-es then threw out of `clipAgainstHull` as soon as
  two dice touched, sometimes leaving the Skill Test panel with neither a form nor a result. The
  hull is now the 12 corners and 20 faces the shape actually has. 20 rolls in a row: 20 finished,
  0 errors, was 7 errors in 20.
- **Skill Test, the Oracle and the Muse disappeared on a small phone and at a large text
  setting**, and nothing else in the app opened them. They now dock into a strip inside the tab
  bar instead of hiding.
- **A keyboard player needed 35 Tab presses to dismiss the first dialog in the game.** Dialogs
  take focus, keep it while they are open, and hand it back on close. There is also a skip link
  to the tab bar.
- **Screen readers**: every modal now says it is one, and heading levels no longer skip a step.
- **Character creation's Previous / Next Step row sticks to the bottom of the screen.** On a
  landscape phone a stage could show nothing tappable until you scrolled.
- **"Sell" was a 26px-tall button** in an app where everything else is 44px.
- **The Skill Test panel read as three equal choices** — Initiate, Lower, Raise. Initiate is now
  plainly the one it is asking for.
- **The floating buttons covered the last lines of content** on Round, Gear and Journal; the page
  reserves their height, so anything can be scrolled clear of them.

### Added

- `rulebook.js`: a dice-fairness check, six worked examples from Chapter 4, a random legal
  Dweller covering seven rules, and a data-table check read out of the built bundle.
- `ui.js`: 12 screens × dark/light × phone/desktop = 48 approved pictures, plus odd screens and
  longer words. All 48 were looked at before they were approved.
- `ux.terms`: fourteen of the book's words with the words it never uses for them, each checked as
  a whole word across all seven chapters.
- All 41 rules now cite a page of the rulebook.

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
